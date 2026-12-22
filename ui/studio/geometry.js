import {tr} from './i18n.js';
import {check, number, text, unique} from './library.js';

export const add = ([x,y],[a,b]) => [x+a,y+b];
export const sub = ([x,y],[a,b]) => [x-a,y-b];
export const mul = ([x,y],s) => [x*s,y*s];
export const distance = (a,b) => Math.hypot(...sub(a,b));
const cross = ([x,y],[a,b]) => x*b-y*a;
const midpoint = (a,b) => mul(add(a,b),0.5);
export const endKey = c => c.type === 'C' ? 'p3' : c.type === 'Q' ? 'p2' : 'p1';
export const end = c => c[endKey(c)];
export const command = (type, p1=[0,0], p2=[0,0], p3=[0,0]) => ({type,p1,p2,p3,node:'corner'});

export function point(p) {
  if(!(Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&
    Math.abs(p[0])<1e6&&Math.abs(p[1])<1e6))throw new Error(tr('Invalid or out-of-range coordinates'));
  return p;
}

export function piece(id, name, commands, seam=15, hem=seam, bottom=0) {
  const seams = commands.slice(1).map((_,i)=>({millimeters:i+1===bottom?hem:seam,corner:'miter'}));
  return {id, name, layer:'fabric', role:'pattern', position:[0,0], commands, seams,
    notches:[], grain_start:[0,0], grain_end:[0,0], stroke:'#1E293B', fill:'none',
    stroke_width:1.8, cut_instruction:tr('Cut 1x')};
}

// Split at quadrant-sized intervals; each circular segment becomes a cubic.
export function arc(start, center, degrees) {
  const radius = distance(start,center);
  check(radius>0 && Number.isFinite(degrees) && degrees!==0 && Math.abs(degrees)<=360,
    tr('Invalid arc radius or angle'));
  const parts = Math.ceil(Math.abs(degrees)/45), angle = degrees*Math.PI/180/parts;
  const k = 4/3*Math.tan(angle/4);
  const at = a => add(center,[radius*Math.cos(a),radius*Math.sin(a)]);
  const tangent = a => [-radius*Math.sin(a)*k,radius*Math.cos(a)*k];
  const initial = Math.atan2(start[1]-center[1],start[0]-center[0]);
  return Array.from({length:parts},(_,i)=>{
    const a=initial+i*angle, b=a+angle;
    return command('C',add(at(a),tangent(a)),sub(at(b),tangent(b)),at(b));
  });
}

export function ellipse(cx,cy,rx,ry) {
  point([cx,cy]);number(rx,tr('X radius'),.01,1e5);number(ry,tr('Y radius'),.01,1e5);
  const commands=arc([1,0],[0,0],360);
  for(const c of commands)for(const k of ['p1','p2','p3'])c[k]=[cx+c[k][0]*rx,cy+c[k][1]*ry];
  const start=[cx+rx,cy];
  commands.at(-1).p3=[...start];
  return [command('M',start),...commands,command('Z')];
}

// Reduce pointer samples by their distance from the chord, not by elapsed time.
// A slow stroke and a fast stroke should produce the same editable outline.
export function pencilOutline(samples,tolerance) {
  number(tolerance,tr('Pencil tolerance'),.00001);
  const pts=samples.map(point);
  if(pts.length>2&&distance(pts[0],pts.at(-1))<=tolerance*2)pts.pop();
  check(pts.length>=3&&pts.length<=8192,tr('Draw a longer outline with the pencil.'));
  const keep=new Set([0,pts.length-1]),stack=[[0,pts.length-1]];
  while(stack.length) {
    const [i,j]=stack.pop(),a=pts[i],v=sub(pts[j],a),squared=v[0]**2+v[1]**2;
    let farthest=-1,limit=tolerance;
    for(let k=i+1;k<j;k++) {
      const q=sub(pts[k],a);
      const t=squared?Math.max(0,Math.min(1,(q[0]*v[0]+q[1]*v[1])/squared)):0;
      const gap=distance(q,mul(v,t));
      if(gap>limit){farthest=k;limit=gap;}
    }
    if(farthest===-1)continue;
    keep.add(farthest);
    check(keep.size<=512,tr('Stroke too complex. Draw a simpler outline.'));
    stack.push([i,farthest],[farthest,j]);
  }
  const nodes=pts.filter((_,i)=>keep.has(i));
  check(nodes.length>=3,tr('Draw a longer outline with the pencil.'));
  const commands=[command('M',nodes[0])];
  // Limit each tangent to one third of the shorter neighboring edge to avoid overshoot.
  const tangents=nodes.map((q,i)=>{
    const prev=nodes[i-1]??q,next=nodes[i+1]??q,span=distance(prev,next);
    if(i===0||i===nodes.length-1)return mul(sub(next,prev),1/3);
    const length=Math.min(distance(prev,q),distance(q,next))/3;
    return span>0?mul(sub(next,prev),length/span):[0,0];
  });
  for(let i=1;i<nodes.length;i++)commands.push(command('C',
    add(nodes[i-1],tangents[i-1]),sub(nodes[i],tangents[i]),nodes[i]));
  return [...commands,command('Z')];
}

export function shapeLine(commands,index,mid) {
  const line=commands[index];
  check(index>0&&line?.type==='L',tr('Choose a straight segment.'));
  const chord=midpoint(end(commands[index-1]),line.p1);
  // At t=1/2 a quadratic is halfway between its control and the chord midpoint.
  commands[index]={...line,type:'Q',p1:sub(mul(point(mid),2),chord),p2:line.p1};
}

function flatten(points, result, tolerance, depth=0) {
  const chord = distance(points[0],points.at(-1));
  const length = points.slice(1).reduce((s,p,i)=>s+distance(points[i],p),0);
  const span = sub(points.at(-1),points[0]);
  if (length-chord <= tolerance && points.slice(1,-1).every(p =>
    Math.abs(cross(span,sub(p,points[0]))) <= tolerance*chord)) {
    result.push(points.at(-1));
    return;
  }
  check(depth<18 && result.length<8192,tr('Curve too complex'));
  const left=[],right=[];
  while(points.length) {
    left.push(points[0]); right.unshift(points.at(-1));
    points=points.slice(1).map((v,i)=>midpoint(points[i],v));
  }
  flatten(left,result,tolerance,depth+1);
  flatten(right,result,tolerance,depth+1);
}

export function edges(p,tolerance=0.05) {
  const c=p.commands;
  check(Array.isArray(c) && c.length>=3 && c[0].type==='M' && c.at(-1).type==='Z',
    tr('{0}: a simple closed outline is required',p.name));
  let current=point(c[0].p1);
  return c.slice(1).map((cmd,i)=>{
    check(['L','Q','C'].includes(cmd.type) || (cmd.type==='Z' && i===c.length-2),
      tr('Unsupported command: {0}',cmd.type));
    const pts=[current];
    if(cmd.type==='Z') pts.push(c[0].p1);
    else if(cmd.type==='L') pts.push(point(cmd.p1));
    else flatten([current,...(cmd.type==='C'?[cmd.p1,cmd.p2,cmd.p3]:[cmd.p1,cmd.p2]).map(point)],pts,tolerance);
    current=pts.at(-1);
    return pts;
  });
}

export function contour(p,tolerance) {
  return edges(p,tolerance).flatMap(e=>e.slice(0,-1)).filter((pt,i,all)=>
    distance(pt,all[(i+1)%all.length])>1e-7);
}
export const edgeLength = e => e.slice(1).reduce((s,v,i)=>s+distance(v,e[i]),0);
export function curveLength(points,tolerance=.005) {
  const path=[points[0]];
  flatten(points,path,tolerance);
  return edgeLength(path);
}
export const area = pts => pts.reduce((s,v,i)=>s+cross(v,pts[(i+1)%pts.length]),0)/2;
export function bounds(pts) {
  check(pts.length,tr('Empty outline'));
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys);
  return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
}

export function intersects(a,b,c,d) {
  const side=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const contains=(p,q,r)=>r.every((x,i)=>x>=Math.min(p[i],q[i])-1e-8 && x<=Math.max(p[i],q[i])+1e-8);
  const u=side(a,b,c),v=side(a,b,d),w=side(c,d,a),z=side(c,d,b);
  return (u*v<0 && w*z<0) || (Math.abs(u)<1e-8 && contains(a,b,c)) ||
    (Math.abs(v)<1e-8 && contains(a,b,d)) || (Math.abs(w)<1e-8 && contains(c,d,a)) ||
    (Math.abs(z)<1e-8 && contains(c,d,b));
}

function validateContour(pts,name) {
  check(pts.length<=6000 && Math.abs(area(pts))>1e-5,tr('{0}: zero area or outline too complex',name));
  for(let i=0;i<pts.length;i++) for(let j=i+2;j<pts.length;j++) {
    if(i===0 && j===pts.length-1) continue;
    check(!intersects(pts[i],pts[i+1],pts[j],pts[(j+1)%pts.length]),tr('{0}: self-intersection',name));
  }
}

export function validateOutline(pts,name) {
  const clean=pts.filter((pt,i)=>i===0||distance(pt,pts[i-1])>1e-8);
  if(clean.length>1&&distance(clean[0],clean.at(-1))<1e-8)clean.pop();
  validateContour(clean,name);
  return clean;
}

export function validateMarkings(pieces,markings) {
  const ids=new Set(pieces.map(p=>p.id)),boundaries=new Set();
  check(Array.isArray(markings),tr('Expected a list of markings'));
  for(const m of markings) {
    check(ids.has(m.piece)&&Array.isArray(m.points)&&m.points.length>=2,tr('Orphaned or incomplete marking'));
    text(m.kind,tr('Mark type'));
    m.points.forEach(point);
    if(m.kind==='label') {
      text(m.text,tr('Label'));
      check(m.points.length===2&&distance(...m.points)>0,tr('Invalid label height'));
    }
    if(m.boundary) {
      check(m.kind==='cut'&&m.points.length>=4&&!boundaries.has(m.piece)&&
        distance(m.points[0],m.points.at(-1))===0,tr('Open or duplicate cutting outline'));
      const cut=m.points.slice(0,-1).filter((pt,i)=>distance(pt,m.points[i+1])>1e-7);
      validateContour(cut,tr('Cutting line for {0}',m.piece));
      boundaries.add(m.piece);
    }
  }
}

export function validatePieces(pieces) {
  unique(pieces,'id');
  check(pieces.length>0,tr('No pieces'));
  for(const p of pieces) {
    for(const c of p.commands)c.nodeId??=crypto.randomUUID();
    unique(p.commands,'nodeId');
    text(p.name,tr('Piece name')); point(p.position); point(p.grain_start); point(p.grain_end);
    check(/^#[0-9a-f]{6}$/i.test(p.stroke),tr('Invalid color'));
    number(p.stroke_width,tr('Thickness'),0.01,100);
    for(const n of p.notches) {
      point(n.position);
      check(['t','double','v'].includes(n.type)&&typeof n.label==='string',tr('Invalid notch'));
    }

    check(!p.seams.length || p.seams.length===p.commands.length-1,tr('{0}: inconsistent allowances',p.name));
    check([1,2,4].includes(p.grain_ways??2),tr('Invalid grain direction'));
    for(const s of p.seams) {
      number(s.millimeters,tr('Allowance (mm)'),0,1000);
      check(['miter','bevel','square','prong','mirror'].includes(s.corner),tr('Unknown allowance corner'));
    }
    validateContour(contour(p),p.name);
  }
}

export function removePiece(pieces,id) {
  check(Array.isArray(pieces)&&pieces.length>1,tr('A pattern must contain at least one piece'));
  check(pieces.some(item=>item.id===id),tr('Piece not found'));
  return pieces.filter(item=>item.id!==id);
}

export function transform(p,fn,markings=[]) {
  for(const c of p.commands) {
    if(c.type==='Z') continue;
    c.p1=fn(c.p1);
    if(c.type==='Q'||c.type==='C') c.p2=fn(c.p2);
    if(c.type==='C') c.p3=fn(c.p3);
  }
  p.grain_start=fn(p.grain_start); p.grain_end=fn(p.grain_end);
  for(const n of p.notches) n.position=fn(n.position);
  for(const m of markings) if(m.piece===p.id) m.points=m.points.map(fn);
}

export function constrain(p, constraints) {
  const rules=new Map(),done=new Set(),path=new Set();
  for(const rule of constraints) {
    check(Number.isInteger(rule.from)&&Number.isInteger(rule.to)&&!rules.has(rule.to),tr('Conflicting constraint'));
    rules.set(rule.to,rule);
  }
  function solve(to) {
    if(done.has(to)||!rules.has(to))return;
    check(!path.has(to)&&path.size<512,tr('Circular or excessively deep constraint'));
    path.add(to);
    const {from,kind,value}=rules.get(to);
    solve(from);
    const a=p.commands[from],b=p.commands[to];
    check(a && b && a.type!=='Z' && b.type!=='Z' && a!==b,tr('Invalid constraint points'));
    const [x,y]=end(a),[u,v]=end(b);
    let q;
    if(kind==='horizontal') q=[u,y];
    else if(kind==='vertical') q=[x,v];
    else if(kind==='angle') {
      const angle=number(value,'Angle',-360,360)*Math.PI/180;
      q=add(end(a),mul([Math.cos(angle),Math.sin(angle)],distance(end(a),end(b))));
    }
    else {
      check(kind==='distance' && distance(end(a),end(b))>0,tr('Invalid constraint'));
      q=add(end(a),mul(sub(end(b),end(a)),number(value,'Distance',0.001)/distance(end(a),end(b))));
    }
    b[endKey(b)]=point(q);
    path.delete(to);done.add(to);
  }
  for(const to of rules.keys())solve(to);
}

export function envelope(p) {
  if(!p.seams.length) return contour(p);
  const winding=Math.sign(area(contour(p)));
  const lines=[];
  for(const [i,edge] of edges(p).entries()) {
    for(let j=1;j<edge.length;j++) {
      const a=edge[j-1],b=edge[j],length=distance(a,b);
      if(length<1e-8) continue;
      const dir=mul(sub(b,a),1/length), allowance=p.seams[i].millimeters;
      const delta=mul([dir[1],-dir[0]],winding*allowance);
      lines.push({a:add(a,delta),b:add(b,delta),vertex:a,dir,allowance,edge:i,corner:j===1?p.seams[i].corner:'miter'});
    }
  }
  // At an inside corner the offset may consume several short curve samples.
  // Drop only those samples, never the last segment of an authored edge.
  for(let i=0;i<lines.length;i++) {
    const j=(i+lines.length-1)%lines.length,prev=lines[j],next=lines[i];
    if(prev.edge===next.edge||next.corner==='bevel')continue;
    const d=cross(prev.dir,next.dir);
    if(winding*d>=-1e-9)continue;
    const gap=sub(next.a,prev.b),u=cross(gap,next.dir)/d,v=cross(gap,prev.dir)/d;
    if(Math.abs(v)>3*Math.max(prev.allowance,next.allowance))continue;
    if(u < -distance(prev.a,prev.b)&&lines[j-1]?.edge===prev.edge) {
      lines.splice(j,1);
      i=i?i-2:-1;
    } else if(v>distance(next.a,next.b)&&lines[i+1]?.edge===next.edge) {
      lines[i+1].corner=next.corner;
      lines.splice(i--,1);
    }
  }
  const outline=lines.flatMap((line,i)=>{
    const prev=lines[(i+lines.length-1)%lines.length],d=cross(prev.dir,line.dir);
    const turn=winding*d,limit=Math.min(prev.allowance,line.allowance);
    if(turn>1e-9 && limit>0) {
      if(line.corner==='square') {
        const dot=prev.dir[0]*line.dir[0]+prev.dir[1]*line.dir[1];
        const reach=limit*Math.tan(Math.atan2(turn,dot)/4);
        return [add(prev.b,mul(prev.dir,reach)),sub(line.a,mul(line.dir,reach))];
      }
      if(line.corner==='prong') {
        const [x,y]=add(prev.dir,line.dir);
        const tip=add(line.vertex,mul([y,-x],2*winding*limit/Math.hypot(x,y)));
        return [prev.b,tip,line.a];
      }
      if(line.corner==='mirror'&&turn>.1) {
        const fold=add(line.vertex,mul(prev.dir,cross(sub(line.a,line.vertex),line.dir)/d));
        return [add(add(fold,mul(line.dir,prev.allowance/turn)),mul(sub(prev.b,line.vertex),2)),fold];
      }
    }
    if(Math.abs(d)>1e-9 && line.corner!=='bevel') {
      const pt=add(prev.b,mul(prev.dir,cross(sub(line.a,prev.b),line.dir)/d));
      if(distance(pt,line.a)<=3*Math.max(line.allowance,prev.allowance)) return [pt];
    }
    return [prev.b,line.a];
  });
  return validateOutline(outline,tr('Cutting outline for {0}',p.name));
}

export function notchPath({position,type}) {
  const points=type==='double'?[[-4,0],[-2,3],[0,0],[2,3],[4,0]]:
    type==='t'?[[0,3],[0,0],[-2,0],[2,0]]:[[-2,0],[0,3],[2,0]];
  return points.map(pt=>add(pt,position));
}

export function grainMarks(p) {
  const a=p.grain_start,b=p.grain_end,len=distance(a,b);
  if(len<1e-7)return [];
  const lines=[],ways=p.grain_ways??2;
  function axis(start,stop) {
    const unit=mul(sub(stop,start),Math.min(8,len*.16)/distance(start,stop));
    const perp=mul([-unit[1],unit[0]],.45);
    const arrow=(tip,pt)=>lines.push([add(pt,perp),tip,sub(pt,perp)]);
    lines.push([start,stop]);
    arrow(stop,sub(stop,unit));
    if(ways>1)arrow(start,add(start,unit));
  }
  axis(a,b);
  if(ways===4) {
    const [x,y]=mul(sub(b,a),.35),mid=midpoint(a,b);
    axis(add(mid,[-y,x]),add(mid,[y,-x]));
  }
  return lines.map(points=>({piece:p.id,kind:'grain',points}));
}

export function atLength(edge,offset) {
  for(let i=1;i<edge.length;i++) {
    const a=edge[i-1],b=edge[i],size=distance(a,b);
    if(size>0 && offset<=size+1e-8) {
      const axis=mul(sub(b,a),1/size);
      return [add(a,mul(axis,offset)),axis];
    }
    offset-=size;
  }
  throw new Error(tr('Segment has no measurable length'));
}

export function seamReport(pieces,seams) {
  const paths=new Map(pieces.map(p=>[p.id,edges(p,0.005)]));
  const splitBack=pieces.some(p=>p.id==='upper-back'&&p.seams[5]?.millimeters>0);
  check(Array.isArray(seams),tr('Expected a list: {0}',tr('Seams')));
  const used=new Set();
  return seams.map(pair=>{
    const {a,b,ease=0,tolerance=2,reverse=true}=pair??{};
    check([a,b].every(e=>Array.isArray(e)&&e.length===2&&typeof e[0]==='string'&&Number.isInteger(e[1])),
      tr('Select a piece and segment for both edges.'));
    const left=paths.get(a[0])?.[a[1]],right=paths.get(b[0])?.[b[1]];
    const x=left&&edgeLength(left),y=right&&edgeLength(right);
    check(x>0 && y>0,tr('Seam {0} / {1}: missing or zero-length edge. Fix the seam in Validation.',a.join(':'),b.join(':')));
    const ids=[JSON.stringify(a),JSON.stringify(b)].sort();
    check(ids[0]!==ids[1],tr('Choose two different edges.'));
    const key=JSON.stringify(ids);
    check(!used.has(key),tr('These edges are already linked.'));
    used.add(key);
    check(Number.isFinite(ease),tr('Invalid seam ease'));
    check(typeof reverse==='boolean',tr('Invalid seam orientation'));
    number(tolerance,tr('Tolerance'));
    const difference=x-y-ease;
    const [u,v]=sub(left.at(-1),left[0]),[r,s]=sub(right.at(-1),right[0]);
    const blocks=['front','back'];
    const body=blocks.includes(a[0])?a:b,band=body===a?b:a;
    const sameSide=blocks.includes(body[0])&&blocks.includes(band[0])&&a[1]===b[1];
    const mirrored=!sameSide&&a[0].includes('back')!==b[0].includes('back');
    const dot=(mirrored?-u:u)*r+v*s;
    const necklineOrWaist=blocks.includes(body[0])&&body[1]===0&&['hood','waistband'].includes(band[0]);
    // The generated bodice and trouser waist edges both start at the side seam.
    const joinedWaist=splitBack&&[a,b].some(([id,i])=>/^upper-(front|back)$/.test(id)&&i===4)&&
      [a,b].some(([id,i])=>/^lower-(front|back)$/.test(id)&&i===0);
    const suggested=joinedWaist?false:necklineOrWaist?body[0]==='front':dot<0;
    return {a,b,difference,valid:Math.abs(difference)<=tolerance,suggested,
      flipped:Math.abs(dot)>x*y*.5&&suggested!==reverse};
  });
}

function edgeNotches(piece,index,paths) {
  const offsets=[];
  for(const {position,type} of piece.notches) {
    let best=.75,match;
    for(const [i,path] of paths.entries()) {
      let offset=0;
      for(let j=1;j<path.length;j++) {
        const v=sub(path[j],path[j-1]),size=Math.hypot(...v);
        if(!size)continue;
        const q=sub(position,path[j-1]);
        const t=Math.max(0,Math.min(1,(q[0]*v[0]+q[1]*v[1])/size**2));
        const gap=distance(q,mul(v,t));
        if(gap<best) {best=gap;match={i,offset:offset+t*size,type};}
        offset+=size;
      }
    }
    if(match?.i===index&&match.offset>.75&&match.offset<edgeLength(paths[index])-.75)offsets.push(match);
  }
  return offsets;
}

export function notchReport(pieces,seams,{requireWaist=false}={}) {
  const byId=new Map(pieces.map(p=>[p.id,p])),paths=new Map();
  const links=requireWaist?['front','back'].map(side=>{
    const a=[`upper-${side}`,4],b=[`lower-${side}`,0],same=(x,y)=>x[0]===y[0]&&x[1]===y[1];
    return {a,b,link:seams.find(s=>same(s.a,a)&&same(s.b,b)||same(s.a,b)&&same(s.b,a))};
  }):seams.map(link=>({...link,link}));
  return links.flatMap(({a,b,link})=>{
    if(!link)return [{a,b,status:'unlinked'}];
    const marks=([id,i],reverse=false)=>{
      const p=byId.get(id);
      if(!p)return [];
      if(!paths.has(id))paths.set(id,edges(p,.005));
      const lines=paths.get(id);
      if(!lines[i])return [];
      const length=edgeLength(lines[i]);
      return edgeNotches(p,i,lines).map(n=>({...n,offset:reverse?length-n.offset:n.offset}))
        .sort((x,y)=>x.offset-y.offset);
    };
    const left=marks(link.a),right=marks(link.b,link.reverse??true);
    if(!left.length&&!right.length&&!requireWaist)return [];
    if(!left.length||left.length!==right.length)return [{a,b,link,status:'missing'}];
    if(left.some((n,i)=>n.type!==right[i].type))return [{a,b,link,status:'type'}];
    if(link.ease)return [{a,b,link,status:'ease'}];
    const deviation=Math.max(...left.map((n,i)=>Math.abs(n.offset-right[i].offset)));
    return [{a,b,link,status:deviation<=(link.tolerance??2)?'matched':'offset',deviation}];
  });
}

export function autoSew(pieces,existing,markings,tolerance=2) {
  number(tolerance,tr('Tolerance'),0,100);
  const used=new Set(existing.flatMap(s=>[s.a,s.b]).map(key=>JSON.stringify(key)));
  const candidates=[];
  for(const p of pieces) {
    const folds=markings.filter(m=>m.piece===p.id&&m.kind==='fold');
    edges(p,.005).forEach((path,i)=>{
      const id=[p.id,i],length=edgeLength(path);
      if(used.has(JSON.stringify(id))||length<1||p.seams[i]?.millimeters===0)return;
      if(folds.some(m=>[path[0],path.at(-1)].every(q=>m.points.some(v=>distance(q,v)<.01))))return;
      candidates.push({id,length});
    });
  }
  check(candidates.length<=1500,tr('Too many edges for automatic matching'));
  const choices=candidates.map(a=>{
    const list=candidates.filter(b=>b.id[0]!==a.id[0]&&Math.abs(a.length-b.length)<=tolerance)
      .sort((b,c)=>Math.abs(b.length-a.length)-Math.abs(c.length-a.length));
    if(list.length>1&&Math.abs(Math.abs(a.length-list[0].length)-Math.abs(a.length-list[1].length))<.001)return null;
    return list[0];
  });
  const seams=[];
  choices.forEach((b,i)=>{
    if(!b)return;
    const j=candidates.indexOf(b);
    if(j>i && choices[j]===candidates[i])seams.push({a:candidates[i].id,b:b.id,ease:0,tolerance});
  });
  const report=seamReport(pieces,seams);
  return seams.map((s,i)=>({...s,reverse:report[i].suggested}));
}
