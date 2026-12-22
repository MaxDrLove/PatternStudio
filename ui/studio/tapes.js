import {Vector3} from 'three';
import {sectionPoints,skeleton} from './mannequin.js';
import {fields,units} from './library.js';
import {tr} from './i18n.js';
import {svgElement} from './exchange.js';

export function tapeOptions() {
  const keys=['height','neck','shoulder','chest','bust','underbust','waist','hip','back_length','outseam',
    'arm_length','upper_arm','wrist','inseam','thigh','knee','calf','ankle','rise','front_length','hip_depth',
    'front_shoulder','back_shoulder'];
  return {'':tr('Hidden'),core:tr('Key measurements'),head:tr('Head circumference'),
    ...Object.fromEntries(keys.map(key=>[key,fields[key]]))};
}

// Use the renderer's actual polygonal cross sections, including posed, asymmetric limbs.
export function tapes(model,mode) {
  if(!mode)return [];
  const {rings,arms,legs,m,shoulder,waist}=skeleton(model);
  const result=[];
  function add(key,points,loop=false,limb) {
    if(loop)points.push(points[0].clone());
    const length=points.slice(1).reduce((sum,p,i)=>sum+p.distanceTo(points[i]),0);
    let name=key==='head'?tr('Head circumference'):fields[key];
    if(key==='head'&&m.head===undefined)name+=` · ${tr('ESTIMATE')}`;
    if(limb)name+=` · ${limb.side<0?tr('Left'):tr('Right')}`;
    result.push({key,points,length,loop,name,limb});
  }
  for(const key of mode==='core'?['height','bust','waist','hip']:[mode]) {
    if(Object.hasOwn(rings,key))add(key,sectionPoints(rings[key]),true);
    else if(key==='head')add(key,sectionPoints(rings.head),true);
    else if(key==='height'||key==='outseam')add(key,[new Vector3(),new Vector3(0,m[key],0)]);
    else if(key==='rise')add(key,[new Vector3(0,waist-m.rise,0),new Vector3(0,waist,0)]);
    else if(key==='hip_depth')add(key,[new Vector3(0,waist,0),new Vector3(0,waist-m.hip_depth,0)]);
    else if(key==='front_length')add(key,[new Vector3(0,waist,0),new Vector3(0,waist+m.front_length,0)]);
    else if(key==='front_shoulder'||key==='back_shoulder') {
      const depth=rings.chest[2]*.57*(key==='back_shoulder'?-1:1);
      add(key,[new Vector3(-m[key]/2,shoulder,depth),new Vector3(m[key]/2,shoulder,depth)]);
    }
    else if(key==='shoulder')add(key,[new Vector3(-m.shoulder/2,shoulder,0),new Vector3(m.shoulder/2,shoulder,0)]);
    else if(key==='back_length')add(key,[new Vector3(0,waist,0),new Vector3(0,shoulder,0)]);
    else {
      const arm=['wrist','upper_arm','arm_length'].includes(key);
      for(const limb of arm?arms:legs) {
        if(key==='arm_length'||key==='inseam')add(key,[new Vector3(),new Vector3(0,-limb.length,0)],false,limb);
        else {
          const fraction={upper_arm:.23,wrist:1,thigh:.06,knee:.47,calf:.7,ankle:.9}[key];
          const row=limb.rows.find(([y])=>Math.abs(y+limb.length*fraction)<1e-6);
          add(key,sectionPoints(row),true,limb);
        }
      }
    }
  }
  return result;
}

// Screen-only annotations follow the camera without adding mesh data to exports.
export function drawTapes(view,model,mode,unit) {
  const host=view.canvas.parentElement;
  host.querySelector('.tapes')?.remove();
  if(!mode){view.overlay(null);return;}
  const svg=svgElement('svg',{class:'tapes','aria-label':tr('Body measurements')});
  host.append(svg);
  const guides=tapes(model,mode).map((t,i)=>{
    const g=svgElement('g',{'data-guide':t.key});
    const color=['#15797c','#2270bc','#b24a22','#6f52b8'][i];
    const path=svgElement('path',{fill:'none',stroke:color,'stroke-width':2});
    const leader=svgElement('path',{fill:'none',stroke:color,'stroke-width':1.3});
    const dot=svgElement('circle',{fill:color,r:3});
    const rect=svgElement('rect',{rx:6,height:24,fill:color});
    const label=`${t.name}  ${+(t.length/(10*units[unit])).toFixed(3)} ${tr(unit)}`;
    const text=svgElement('text',{'text-anchor':'middle',fill:'#fff'},label);
    g.append(path,leader,dot,rect,text);svg.append(g);
    return {...t,path,leader,dot,rect,text,g,width:Math.ceil(text.getComputedTextLength())+18};
  });
  view.overlay((camera,object)=>{
    const w=host.clientWidth,h=host.clientHeight;
    let last=-30;
    for(const {key,points,limb,path,leader,dot,rect,text,g,width} of guides) {
      const matrix=limb?object.getObjectByName(limb.id).matrixWorld:object.matrixWorld;
      const line=points.map(p=>{
        const v=p.clone().applyMatrix4(matrix).project(camera);
        return [(1+v.x)*w/2,(1-v.y)*h/2];
      });
      const vertical=['height','outseam','back_length'].includes(key);
      const left=vertical||limb?.side<0;
      let [x,y]=line.reduce((a,b)=>(left?b[0]<a[0]:b[0]>a[0])?b:a);
      if(vertical) {
        x=Math.max(20,Math.min(...line.map(q=>q[0]))-Math.min(w*.31,h*.29));
        y=(line[0][1]+line[1][1])/2;
        path.setAttribute('d',line.map(([,v])=>`M${x-6} ${v}h12`).join('')+`M${x} ${line[0][1]}V${line[1][1]}`);
      } else path.setAttribute('d','M'+line.join('L'));
      const visible=y>=0&&y<=h&&x>=0&&x<=w;
      g.style.display=visible?'':'none';
      if(!visible)continue;
      const center=Math.max(width/2+5,Math.min(w-width/2-5,x+(left?-1:1)*(width/2+36)));
      const top=Math.min(h-28,Math.max(4,y-12,left?0:last+28));
      if(!left)last=top;
      leader.setAttribute('d',`M${x} ${y}L${center} ${top+12}`);
      dot.setAttribute('cx',x);dot.setAttribute('cy',y);
      rect.setAttribute('width',width);rect.setAttribute('x',center-width/2);rect.setAttribute('y',top);
      text.setAttribute('x',center);text.setAttribute('y',top+16);
    }
  });
}
