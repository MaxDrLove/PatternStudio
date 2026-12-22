import {tr,localized} from './i18n.js';
import * as T from 'three';
import {check,number,unique} from './library.js';
import {distance} from './geometry.js';
import {button,select,input,guard,status,choices,el,note} from './controls.js';

export const details=localized(()=>({style:tr('Style line'),stitch:tr('Topstitching'),button:tr('Button'),buttonhole:tr('Buttonhole'),
  piping:tr('Piping'),zip:tr('Zipper'),ribbon:tr('Knot / ribbon'),paint:tr('Edge paint'),skive:tr('Visual skiving')}));

export function validateVariants(s,fabrics) {
  if(!s.variants)return;
  unique(s.variants,'id');unique(s.variants,'name');
  for(const v of s.variants) {
    if(v.fabricId)check(fabrics.some(f=>f.id===v.fabricId),tr('Colorway fabric not found'));
    for(const key of ['color','trim'])if(v[key])check(/^#[a-f0-9]{6}$/i.test(v[key]),tr('Invalid colorway'));
    number(v.wash??0,tr('Wash'),0,1);
  }
}

export function appearance(s) {
  const variant=s.variants?.find(v=>v.id===s.variantId);
  const base=s.fabrics.find(f=>f.id===(variant?.fabricId||s.fabricId));
  check(base,tr('Missing colorway fabric'));
  return {...base,imageColor:base.image?base.imageColor??base.color:undefined,
    color:variant?.color||base.color,trim:variant?.trim||base.trim||'#334155',wash:variant?.wash??0};
}

export function colorways(s,change,parent) {
  const list=s.variants??[],v=list.find(item=>item.id===s.variantId);
  const f=appearance(s);
  select(tr('Colorway'),{'':'Original',...choices(list)},v?.id??'',id=>change(state=>{state.variantId=id;}),parent);
  const name=input(tr('Colorway name'),v?.name??'','text',parent);
  const material=select(tr('Colorway fabric'),{'':tr('Linked to selected fabric'),...choices(s.fabrics)},v?.fabricId??'',null,parent);
  const linked=input(tr('Color linked to fabric'),!v?.color,'checkbox',parent);
  const color=input(tr('Garment color'),f.color,'color',parent);
  const trimLinked=input(tr('Linked trims'),!v?.trim,'checkbox',parent);
  const trim=input(tr('Trim color'),f.trim,'color',parent);
  const wash=input(tr('Denim wash (0–1)'),f.wash,'number',parent);
  const update=()=>{color.disabled=linked.checked;trim.disabled=trimLinked.checked;};
  linked.onchange=trimLinked.onchange=update;update();
  // Choosing a swatch on a linked field means the user wants an explicit colorway color.
  color.unlock=()=>{linked.checked=false;update();};
  trim.unlock=()=>{trimLinked.checked=false;update();};
  const save=copy=>change(state=>{
    state.variants??=[];
    const entry={id:copy?crypto.randomUUID():v.id,name:name.value.trim(),fabricId:material.value,
      color:linked.checked?'':color.value,trim:trimLinked.checked?'':trim.value,wash:wash.valueAsNumber};
    if(copy)state.variants.push(entry);
    else state.variants[state.variants.findIndex(item=>item.id===v.id)]=entry;
    state.variantId=entry.id;
  });
  button(tr('New colorway'),()=>save(true),parent);
  if(v)button(tr('Update colorway'),()=>save(false),parent);
  note(tr('Colorways apply to fitting. For cutting, select the material explicitly in Fabrics.'),false,parent);
}

export function patternPoint(hit) {
  const [rx,ry]=hit.object.userData.repeat;
  return [hit.uv.x*rx,-hit.uv.y*ry];
}

const surfaceSamplers=new WeakMap();
function surfaceSampler(mesh) {
  if(surfaceSamplers.has(mesh))return surfaceSamplers.get(mesh);
  const {index,attributes:{position,uv,normal}}=mesh.geometry;
  const [rx,ry]=mesh.userData.repeat;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),target=new T.Vector3(),weights=new T.Vector3();
  const read=(vec,index)=>vec.set(uv.getX(index),uv.getY(index),0);
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(let i=0;i<uv.count;i++) {
    const x=uv.getX(i),y=uv.getY(i);
    minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
  }
  const size=Math.max(1,Math.min(32,Math.ceil(Math.sqrt(index.count/8))));
  const cell=(value,min,max)=>Math.max(0,Math.min(size-1,Math.floor(size*(value-min)/(max-min||1))));
  const column=x=>cell(x,minX,maxX),row=y=>cell(y,minY,maxY);
  const buckets=Array.from({length:size*size},()=>[]);
  for(let i=0;i<index.count;i+=3) {
    const vertices=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    const xs=vertices.map(v=>uv.getX(v)),ys=vertices.map(v=>uv.getY(v));
    for(let y=row(Math.min(...ys));y<=row(Math.max(...ys));y++)
      for(let x=column(Math.min(...xs));x<=column(Math.max(...xs));x++)buckets[y*size+x].push(vertices);
  }
  // Use the same triangle and barycentric coordinates in the flat and draped meshes.
  const sample=([x,y],direction)=>{
    target.set(x/rx,-y/ry,0);
    const blend=(attribute,u,v,w)=>a.fromBufferAttribute(attribute,u).multiplyScalar(weights.x)
      .addScaledVector(b.fromBufferAttribute(attribute,v),weights.y).addScaledVector(c.fromBufferAttribute(attribute,w),weights.z);
    for(const [u,v,w] of buckets[row(target.y)*size+column(target.x)]) {
      if(!T.Triangle.getBarycoord(target,read(a,u),read(b,v),read(c,w),weights)||
        Math.min(weights.x,weights.y,weights.z)<-1e-5)continue;
      const p=blend(position,u,v,w).clone();
      if(direction)direction.copy(blend(normal,u,v,w)).normalize();
      return p;
    }
    return null;
  };
  surfaceSamplers.set(mesh,sample);
  return sample;
}

export function surfacePoint(mesh,point) {
  return surfaceSampler(mesh)(point);
}

export function drapeEmbroidery(mesh,{segments,center},anchor,scale,angle) {
  const sample=surfaceSampler(mesh),rotation=angle*Math.PI/180;
  const cos=Math.cos(rotation)*scale/100,sin=Math.sin(rotation)*scale/100;
  const transform=([x,y])=>[anchor[0]+(x-center[0])*cos-(y-center[1])*sin,
    anchor[1]+(x-center[0])*sin+(y-center[1])*cos];
  const positions=[],colors=[],mapped=new Map(),normal=new T.Vector3(),ink=new T.Color();
  const drape=point=>{
    if(!mapped.has(point)) {
      const position=sample(transform(point),normal);
      mapped.set(point,position?[position.clone().addScaledVector(normal,.65),position.addScaledVector(normal,-.65)]:null);
    }
    return mapped.get(point);
  };
  for(const {a,b,color} of segments) {
    const start=drape(a),end=drape(b);
    if(!start||!end)return null;
    // Sample the middle too, so stitches don't bridge gaps between concave edges.
    if(!sample(transform([(a[0]+b[0])/2,(a[1]+b[1])/2])))return null;
    ink.set(color);
    for(let side=0;side<2;side++) {
      positions.push(...start[side].toArray(),...end[side].toArray());
      colors.push(ink.r,ink.g,ink.b,ink.r,ink.g,ink.b);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const stitch=new T.LineSegments(geometry,new T.LineBasicMaterial({vertexColors:true,toneMapped:false,depthWrite:false}));
  stitch.name='embroidery-stitches';stitch.renderOrder=2;
  return stitch;
}

export function addTrims(mesh,marks,fabric,closure=.5,threadColor) {
  let trim,thread;
  const add=(geometry,p,color)=>{
    const material=color?(thread??=new T.MeshStandardMaterial({color,roughness:.65})):
      (trim??=new T.MeshStandardMaterial({color:fabric.trim??'#334155',roughness:.65}));
    const item=new T.Mesh(geometry,material);item.position.copy(p);mesh.add(item);return item;
  };
  const line=(a,b,r=2,color)=>{
    const length=a.distanceTo(b);
    if(length<.05)return;
    const tube=add(new T.CylinderGeometry(r,r,length,8),a.clone().lerp(b,.5),color);
    tube.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize());
  };
  let missing=0;
  for(const m of marks.filter(m=>m.piece===(mesh.userData.pieceId??mesh.name)&&Object.hasOwn(details,m.kind))) {
    const points=m.points.map(q=>surfacePoint(mesh,q));
    if(points.some(p=>!p)){missing++;continue;}
    const start=points[0],end=points.at(-1);
    if(m.kind==='button') {
      add(new T.SphereGeometry(8,16,8),start).scale.z=.55;
    } else if(m.kind==='ribbon') {
      for(const sign of [-1,1]) {
        const loop=add(new T.TorusGeometry(11,2,6,20),start.clone().add(new T.Vector3(12*sign,0,0)));
        loop.scale.y=.6;line(start,start.clone().add(new T.Vector3(14*sign,-25,0)),2.5);
      }
    } else if(m.kind==='zip') {
      const mid=start.clone().lerp(end,closure);
      const side=new T.Vector3().subVectors(end,start).cross(new T.Vector3(0,0,1)).normalize();
      for(const sign of [-1,1]) {
        const offset=(q,d)=>q.clone().addScaledVector(side,sign*d);
        line(offset(start,2),offset(mid,2));line(offset(mid,2),offset(end,18));
      }
      add(new T.BoxGeometry(12,18,7),mid);
    } else if(m.kind==='buttonhole') {
      const side=new T.Vector3().subVectors(end,start).cross(new T.Vector3(0,0,1)).normalize().multiplyScalar(2);
      for(const sign of [-1,1])line(start.clone().addScaledVector(side,sign),end.clone().addScaledVector(side,sign),1,threadColor);
      line(start.clone().add(side),start.clone().sub(side),1,threadColor);
      line(end.clone().add(side),end.clone().sub(side),1,threadColor);
    } else for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i];
      if(m.kind==='stitch') {
        const n=Math.min(150,Math.max(1,Math.ceil(a.distanceTo(b)/7)));
        for(let j=0;j<n;j++)line(a.clone().lerp(b,j/n),a.clone().lerp(b,(j+.68)/n),.8,threadColor);
      } else line(a,b,{style:1.2,paint:2,skive:.45,piping:3}[m.kind]);
    }
  }
  return missing;
}

export function surfaceControls(view,group,choose,save,parent,placeEmbroidery) {
  const modes={'':tr('Navigation'),...details};
  if(placeEmbroidery)modes.embroidery=tr('Place embroidery');
  const mode=save?select(tr('Draw on garment'),modes,'',null,parent):null;
  const canvas=view.canvas;
  let points=[],panel,down;
  const message=save?el('p',null,parent):null;
  if(mode)mode.onchange=()=>{view.orbit(!mode.value);points=[];};
  const hit=e=>view.pick(e,group.children);
  canvas.onpointerdown=guard(e=>{
    if(!e.isPrimary||e.button!==0)return;
    if(!mode?.value){down=[e.clientX,e.clientY];return;}
    const h=hit(e);
    check(h?.uv,tr('Start on a garment panel'));
    points=[patternPoint(h)];panel=h.object;
    down=[e.clientX,e.clientY];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.onpointermove=guard(e=>{
    if(!points.length||mode?.value==='embroidery'||!canvas.hasPointerCapture(e.pointerId)||points.length>=250)return;
    const h=hit(e);
    if(h?.object!==panel)return;
    const q=patternPoint(h);
    if(distance(q,points.at(-1))>3)points.push(q);
    message.textContent=tr('{0} · {1} points',panel.userData.pieceId,points.length);
  });
  canvas.onpointercancel=()=>{points=[];down=null;};
  canvas.onpointerup=guard(e=>{
    if(!e.isPrimary||e.button!==0)return;
    if(!mode?.value) {
      const click=down&&distance(down,[e.clientX,e.clientY])<=4;
      down=null;
      const picked=click&&hit(e);
      if(picked)choose(picked.object.userData.pieceId);
      return;
    }
    if(!points.length||!canvas.hasPointerCapture(e.pointerId))return;
    const path=points,piece=panel.userData.pieceId;points=[];
    if(mode.value==='embroidery') {
      check(distance(down,[e.clientX,e.clientY])<=4,tr('Click a garment panel to place embroidery.'));
      placeEmbroidery(panel,path[0]);
      return;
    }
    if(['button','ribbon'].includes(mode.value))path.splice(1,path.length,[path[0][0]+.01,path[0][1]]);
    check(path.length>1,tr('Drag to draw a line'));
    save({piece,kind:mode.value,points:path});
    status(tr('3D mark added to 2D piece: {0}',piece));
  });
  return mode;
}
