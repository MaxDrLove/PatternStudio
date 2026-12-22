import {tr} from './i18n.js';
import {check,number} from './library.js';
import {add,sub,mul,area,contour,edges,atLength,edgeLength} from './geometry.js';

const operations={min:Math.min,max:Math.max,abs:Math.abs,sqrt:Math.sqrt,round:Math.round};
const precedence={'+':1,'-':1,'*':2,'/':2};

// Expressions are arithmetic only. No property access, dynamic code or host globals.
export function evaluate(expression,variables={}) {
  if(typeof expression==='number')return number(expression,tr('Value'),-1e9,1e9);
  check(typeof expression==='string'&&expression.length<=512,tr('Formula missing or too long'));
  const tokens=expression.match(/[a-zA-Z_]\w*|(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?|[^\s]/g)??[];
  let at=0;
  function term() {
    const t=tokens[at++];
    check(t!==undefined,tr('Incomplete formula'));
    if(t==='+'||t==='-')return (t==='-'?-1:1)*term();
    if(t==='(') {
      const value=parse(1);
      check(tokens[at++]===')',tr('Missing parenthesis'));
      return value;
    }
    if(/^[.\d]/.test(t))return Number(t);
    if(tokens[at]==='(') {
      check(Object.hasOwn(operations,t),tr('Unknown function: {0}',t));
      at++;
      const args=[parse(1)];
      while(tokens[at]===','){at++;args.push(parse(1));}
      check(tokens[at++]===')' && (['min','max'].includes(t)||args.length===1),tr('Invalid arguments'));
      return operations[t](...args);
    }
    check(Object.hasOwn(variables,t)&&Number.isFinite(variables[t]),tr('Unknown variable: {0}',t));
    return variables[t];
  }
  function parse(level) {
    let left=term();
    while(Object.hasOwn(precedence,tokens[at])&&precedence[tokens[at]]>=level) {
      const op=tokens[at++],right=parse(precedence[op]+1);
      check(op!=='/'||right!==0,tr('Division by zero'));
      left=op==='+'?left+right:op==='-'?left-right:op==='*'?left*right:left/right;
    }
    return number(left,tr('Formula result'),-1e9,1e9);
  }
  const value=parse(1);
  check(at===tokens.length,tr('Invalid formula: {0}',expression));
  return value;
}

export function variablesFor(model,script={}) {
  const vars=Object.fromEntries(Object.entries(model.measurements).map(([k,v])=>[k,v*10]));
  const visiting=new Set(),expressions={};
  for(const group of [script.variables,script.increments,script.aliases]) {
    if(group===undefined)continue;
    check(group&&typeof group==='object'&&!Array.isArray(group),tr('Invalid variable table'));
    for(const [k,v] of Object.entries(group)) {
      check(/^[a-zA-Z]\w*$/.test(k)&&!Object.hasOwn(vars,k)&&!Object.hasOwn(expressions,k),
        tr('Reserved or duplicate name: {0}',k));
      expressions[k]=v;
    }
  }
  function resolve(k) {
    if(Object.hasOwn(vars,k))return;
    check(!visiting.has(k)&&visiting.size<100,tr('Circular reference: {0}',k));
    visiting.add(k);
    const expression=expressions[k];
    for(const name of String(expression).match(/[a-zA-Z_]\w*/g)??[])
      if(Object.hasOwn(expressions,name))resolve(name);
    vars[k]=evaluate(expression,vars);
    visiting.delete(k);
  }
  Object.keys(expressions).forEach(resolve);
  return vars;
}

export function notchPoints(p,spec,vars) {
  const path=edges(p,.005)[spec.edge];
  check(path&&Number.isInteger(spec.edge),tr('Missing notch edge'));
  const length=edgeLength(path);
  const env={...vars,edge:length,seam:p.seams[spec.edge]?.millimeters??0};
  const width=number(evaluate(spec.width,env),tr('Notch width'),.01,length);
  const depth=number(evaluate(spec.depth,env),tr('Notch depth'),.01,1000);
  const angle=number(evaluate(spec.angle,env),tr('Notch angle'),-89,89)*Math.PI/180;
  const position=number(evaluate(spec.offset,env),tr('Notch position'),0,length);
  const [base,t]=atLength(path,position),n=mul([-t[1],t[0]],Math.sign(area(contour(p))));
  const delta=mul(add(mul(n,Math.cos(angle)),mul(t,Math.sin(angle))),depth);
  const a=sub(base,mul(t,width/2)),b=add(base,mul(t,width/2));
  const shapes={slit:[base,add(base,delta)],v:[a,add(base,delta),b],
    flat:[a,add(a,delta),add(b,delta),b],check:[a,add(a,delta),b]};
  check(Object.hasOwn(shapes,spec.shape),tr('Unknown notch type'));
  return shapes[spec.shape];
}

export function refreshNotches(pieces,markings,model,script) {
  const vars=variablesFor(model,script);
  for(const mark of markings)if(mark.kind==='notch'&&mark.spec) {
    const p=pieces.find(item=>item.id===mark.piece);
    check(p,tr('Missing notch piece'));
    mark.points=notchPoints(p,mark.spec,vars);
  }
}
