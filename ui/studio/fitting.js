import {tr} from './i18n.js';
import * as T from 'three';
import {skeleton,bodyContact} from './mannequin.js';
import {check,number} from './library.js';
import {validateFabric} from './cutting.js';
import {distance,sub,seamReport} from './geometry.js';
import {assemble} from './assembly.js';
import {placePanel} from './placement.js';
import {provide} from './providers.js';
import {addTrims} from './surface.js';

function sew(assembly,body,settings) {
  const particles=[];
  for(const panel of assembly.panels) {
    const {source}=panel;
    const place=placePanel(panel,assembly,body,settings);
    const support=source.id==='hood'?source.box.y+source.box.h:source.box.y;
    for(const q of source.pts)particles.push({v:place(q),weight:Math.abs(q[1]-support)<12?.09:.002});
  }
  // Share particles at sewn samples, including all edges meeting at a corner.
  // UV coordinates stay separate, and no manufacturing points are moved.
  const parent=particles.map((_,i)=>i);
  const root=i=>{
    while(i!==parent[i]) {parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  };
  for(const [i,j] of assembly.stitches)parent[root(i)]=root(j);
  const nodes=new Map();
  const points=particles.map(({v,weight},i)=>{
    const key=root(i);
    if(!nodes.has(key))nodes.set(key,{v:new T.Vector3(),count:0,weight:0,strain:0,tension:0,
      correction:new T.Vector3(),links:0,surfaceNeighbors:new Set(),selfContact:false});
    const node=nodes.get(key);
    node.v.add(v);node.count++;node.weight=Math.max(weight,node.weight);
    return node;
  });
  for(const node of nodes.values())node.start=node.v.divideScalar(node.count).clone();
  return {nodes:[...nodes.values()],points};
}

function constraints(panels,points,fabric) {
  const springs=[],faces=[];
  for(const {source,offset} of panels) {
    const {pts,tris,piece}=source;
    const [gx,gy]=sub(piece.grain_end,piece.grain_start),grain=Math.hypot(gx,gy);
    const seen=new Map();
    for(const [i,j,k] of tris) {
      const [x,y]=sub(pts[j],pts[i]),[u,v]=sub(pts[k],pts[i]);
      faces.push({a:points[offset+i],b:points[offset+j],c:points[offset+k],area2:Math.abs(x*v-y*u)});
    }
    for(const tri of tris)for(let k=0;k<3;k++) {
      const i=tri[k],j=tri[(k+1)%3],opposite=tri[(k+2)%3];
      const key=Math.min(i,j)*pts.length+Math.max(i,j);
      if(seen.has(key)) {
        // The other diagonal resists folding but is not a yarn strain sample.
        const other=seen.get(key);
        if(fabric.bending) {
          const a=points[offset+other],b=points[offset+opposite],stiffness=fabric.bending*.18;
          a.links+=stiffness;b.links+=stiffness;
          springs.push({a,b,length:distance(pts[other],pts[opposite]),stiffness});
        }
        continue;
      }
      seen.set(key,opposite);
      const [x,y]=sub(pts[i],pts[j]),length=Math.hypot(x,y);
      if(length<1e-7)continue;
      const warp=(grain?(x*gx+y*gy)/(length*grain):y/length)**2;
      const stretch=T.MathUtils.lerp(fabric.stretchWeft,fabric.stretchWarp,warp)/100;
      const bias=4*warp*(1-warp);
      const stiffness=.94*(1-.6*bias*(1-fabric.shear))/(1+stretch);
      const a=points[offset+i],b=points[offset+j];
      a.links++;b.links++;
      a.surfaceNeighbors.add(b);b.surfaceNeighbors.add(a);
      springs.push({a,b,length,stiffness,stretch});
    }
  }
  return {springs,faces};
}

// Project a severely compressed triangle back toward its rest area using
// the area gradient. Bending a sheet is allowed; collapsing it to a line is not.
function preserveArea(faces) {
  const ab=new T.Vector3(),ac=new T.Vector3(),normal=new T.Vector3(),ga=new T.Vector3();
  for(const {a,b,c,area2} of faces) {
    ab.subVectors(b.v,a.v);ac.subVectors(c.v,a.v);
    normal.crossVectors(ab,ac);
    const min=area2*.45;
    if(normal.lengthSq()>=min*min)continue;
    const size=normal.length();
    if(size<1e-9)continue;
    normal.divideScalar(size);
    const gb=ac.cross(normal),gc=ab.cross(normal).negate();
    ga.addVectors(gb,gc).negate();
    const amount=.6*(min-size)/(ga.lengthSq()+gb.lengthSq()+gc.lengthSq());
    a.v.addScaledVector(ga,amount);b.v.addScaledVector(gb,amount);c.v.addScaledVector(gc,amount);
  }
}

function selfCollisionPass(nodes,separation,resolve=true) {
  const cellSize=separation,minimum=separation*separation,cells=new Map(),delta=new T.Vector3();
  for(const node of nodes)node.selfContact=false;
  const surfaceAdjacent=(a,b)=>{
    if(a.surfaceNeighbors.has(b))return true;
    for(const neighbor of a.surfaceNeighbors)if(neighbor.surfaceNeighbors.has(b))return true;
    return false;
  };
  let contacts=0;
  for(const node of nodes) {
    const x=Math.floor(node.v.x/cellSize),y=Math.floor(node.v.y/cellSize),z=Math.floor(node.v.z/cellSize);
    for(let dx=-1;dx<=1;dx++) {
      const plane=cells.get(x+dx);
      if(!plane)continue;
      for(let dy=-1;dy<=1;dy++) {
        const row=plane.get(y+dy);
        if(!row)continue;
        for(let dz=-1;dz<=1;dz++) {
          const bucket=row.get(z+dz);
          if(!bucket)continue;
          for(const other of bucket) {
            delta.subVectors(node.v,other.v);
            const distanceSq=delta.lengthSq();
            if(distanceSq>=minimum||surfaceAdjacent(node,other))continue;
            contacts++;
            node.selfContact=other.selfContact=true;
            if(!resolve)continue;
            let length=Math.sqrt(distanceSq);
            if(length<1e-8) {
              delta.subVectors(node.start,other.start);
              length=delta.length();
              if(length<1e-8)delta.set(1,0,0);
              else delta.divideScalar(length);
            } else delta.divideScalar(length);
            const correction=(separation-length)*.5;
            node.v.addScaledVector(delta,correction);
            other.v.addScaledVector(delta,-correction);
          }
        }
      }
    }
    if(!cells.has(x))cells.set(x,new Map());
    const plane=cells.get(x);
    if(!plane.has(y))plane.set(y,new Map());
    const row=plane.get(y);
    if(!row.has(z))row.set(z,[]);
    row.get(z).push(node);
  }
  return contacts;
}

// Quasi-static position-based estimate. These weights describe relative
// material response, not calibrated textile or pressure measurements.
function settle(nodes,{springs,faces},body,fabric,settings) {
  const delta=new T.Vector3(),clearance=fabric.thickness*.5+1.8;
  const selfSeparation=Math.max(.5,fabric.thickness);
  const drop=settings.gravity*fabric.gsm/150*(.1+fabric.drape)*18/settings.steps;
  for(let step=0;step<settings.steps;step++) {
    for(const node of nodes) {
      node.v.y-=drop*(node.contact?1-fabric.friction:1);
      node.v.lerp(node.start,node.weight);
    }
    // Accumulate displacements before applying them so that seam order and
    // triangle winding do not pull one side of a mirrored panel harder.
    for(let pass=0;pass<6;pass++) {
      for(const {a,b,length,stiffness,stretch} of springs) {
        delta.subVectors(b.v,a.v);
        const len=delta.length();
        if(len<1e-8)continue;
        const strength=stretch!==undefined&&len>length*(1+stretch)?1:stiffness;
        delta.multiplyScalar((len-length)/len*strength);
        a.correction.add(delta);b.correction.sub(delta);
      }
      for(const node of nodes) {
        node.v.addScaledVector(node.correction,.9/Math.max(1,node.links));
        node.correction.set(0,0,0);
      }
    }
    preserveArea(faces);
    selfCollisionPass(nodes,selfSeparation);
    for(const node of nodes)node.contact=bodyContact(body,node.v,clearance)>0;
  }
  // Two outside endpoints can still span the shoulder or hip through the body.
  const mid=new T.Vector3();
  for(const {a,b,stretch} of springs)if(stretch!==undefined) {
    mid.lerpVectors(a.v,b.v,.5);
    delta.copy(mid);
    if(bodyContact(body,delta,clearance)) {
      delta.sub(mid);
      a.v.add(delta);b.v.add(delta);
    }
  }
  preserveArea(faces);
  for(let pass=0;pass<3;pass++) {
    selfCollisionPass(nodes,selfSeparation);
    for(const node of nodes)bodyContact(body,node.v,clearance);
    preserveArea(faces);
  }
  for(const node of nodes) {
    bodyContact(body,node.v,clearance);
    check(node.v.toArray().every(Number.isFinite),tr('Invalid 3D position'));
    node.contact=bodyContact(body,delta.copy(node.v),clearance+.5)>0;
    node.overlap=node.contact&&bodyContact(body,delta.copy(node.v),0)>.01;
  }
  const selfContacts=selfCollisionPass(nodes,selfSeparation,false);
  for(const {a,b,length,stretch} of springs)if(stretch!==undefined) {
    if(bodyContact(body,mid.lerpVectors(a.v,b.v,.5),0)>.01)a.overlap=b.overlap=true;
    const strain=a.v.distanceTo(b.v)/length-1;
    for(const pt of [a,b]) {
      pt.strain=Math.max(pt.strain,strain);
      pt.tension=Math.max(pt.tension,strain/(stretch+.02));
    }
  }
  // A face can cross the body even when all three vertices are clear.
  for(const {a,b,c} of faces) {
    mid.copy(a.v).add(b.v).add(c.v).divideScalar(3);
    if(bodyContact(body,mid,0)>.01)a.overlap=b.overlap=c.overlap=true;
  }
  return selfContacts;
}

function metrics(points) {
  return {vertices:points.length,contacts:points.filter(p=>p.contact).length,
    intersections:points.filter(p=>p.overlap).length,
    restrictive:points.filter(p=>p.tension>1).length,peak:Math.max(...points.map(p=>p.strain))};
}

export const mapColors=['#1666b7','#2dd4bf','#ffca54','#dc2626'];
const palette=mapColors.map(color=>new T.Color(color));
const maps=['fabric','strain','tension','contact'];
function mapColor(map,pt) {
  if(map==='contact')return palette[pt.overlap||pt.selfContact?3:pt.contact?2:0];
  const value=map==='strain'?pt.strain/.2:pt.tension;
  const level=T.MathUtils.clamp(value,0,1)*3,i=Math.min(Math.floor(level),2);
  return palette[i].clone().lerp(palette[i+1],level-i);
}

export function fit(model,pieces,seams,fabric,settings) {
  check(settings&&typeof settings==='object'&&!Array.isArray(settings),tr('Invalid fitting settings'));
  if(settings.solver==='provider') {
    validateFabric(fabric);
    const {client,...body}=model;
    const result=provide('cloth',structuredClone({model:body,pieces,seams,fabric,settings}));
    check(result?.group?.isObject3D&&typeof result.source==='string'&&result.source.length&&
      [result.contacts,result.restrictive,result.peak].every(x=>Number.isFinite(x)&&x>=0),
      tr('Invalid solver result: scene, source and metrics required'));
    return result;
  }
  return renderFit(solveFit(model,pieces,seams,fabric,settings),fabric,settings);
}

export function solveFit(model,pieces,seams,fabric,settings) {
  validateFabric(fabric);
  validateFitSettings(settings);
  check(!model.mesh,tr('The imported mesh is static and has no associated parametric mannequin.'));
  const body=skeleton(model);
  const mismatches=seamReport(pieces,seams).filter(row=>!row.valid).length;
  const assembly=assemble(pieces,seams,settings);
  const {nodes,points}=sew(assembly,body,settings);
  const selfContacts=settle(nodes,constraints(assembly.panels,points,fabric),body,fabric,settings);
  const panels=assembly.panels.map(({source,offset,index,mirrored,stitchEdges})=>{
    const local=points.slice(offset,offset+source.pts.length);
    const {id,pts,tris,fold,perimeter}=source;
    return {id,pts,tris,fold,perimeter,index,mirrored,stitchEdges:[...(stitchEdges??[])],metrics:metrics(local),
      position:Float32Array.from(local.flatMap(p=>p.v.toArray())),
      samples:local.map(({strain,tension,overlap,contact,selfContact})=>({strain,tension,overlap,contact,selfContact}))};
  });
  return {panels,summary:{mismatches,selfContacts,...metrics(nodes),stitched:points.length-nodes.length}};
}

export function validateFitSettings(settings) {
  check(settings&&typeof settings==='object'&&!Array.isArray(settings),tr('Invalid fitting settings'));
  check(!settings.solver||settings.solver==='local',tr('Unknown solver'));
  const placement=settings.placement??{};
  check(typeof placement==='object'&&!Array.isArray(placement)&&Object.values(placement).every(v=>
    Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<1e6)),tr('Invalid 3D position'));
  number(settings.steps,tr('Iterations'),1,100); number(settings.gravity,tr('Gravity'),0,3);
  check(Number.isInteger(settings.steps),tr('Use a whole number of iterations'));
  number(settings.closure??.5,tr('Closure'),0,1);
  check(maps.includes(settings.map??'fabric'),tr('Unknown fit map'));
}

function recolorSwatch(image,source,target) {
  const luminance=(r,g,b)=>.2126*r+.7152*g+.0722*b;
  const rgb=color=>[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const light=luminance(...rgb(source)),[r,g,b]=rgb(target);
  const canvas=document.createElement('canvas'),scale=Math.min(1,1024/Math.max(image.width,image.height));
  canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),{data}=pixels;
  for(let i=0;i<data.length;i+=4) {
    const shade=luminance(data[i],data[i+1],data[i+2])-light;
    data[i]=r+shade;data[i+1]=g+shade;data[i+2]=b+shade;
  }
  ctx.putImageData(pixels,0,0);
  return canvas;
}

export function renderFit({panels,summary},fabric,settings) {
  const group=new T.Group(),rx=fabric.repeatX||200,ry=fabric.repeatY||200;
  const seamPreviews=[];
  let missing=0;
  for(const {id,pts,tris,fold,perimeter,index,mirrored,position,metrics,stitchEdges} of panels) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(position,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(pts.flatMap(([x,y])=>[x/rx,-y/ry]),2));
    g.setAttribute('color',new T.Float32BufferAttribute(pts.length*3,3));
    g.setIndex(tris.flat());g.computeVertexNormals();
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.86}));
    mesh.name=id;
    mesh.userData={pieceId:id,instance:index,mirrored,fold:fold>=0,repeat:[rx,ry],perimeter,metrics};
    missing+=addTrims(mesh,settings.markings??[],fabric,settings.closure,settings.threadColor);
    if(settings.threadColor&&stitchEdges?.length) {
      const dashes=[],a=new T.Vector3(),b=new T.Vector3(),point=new T.Vector3();
      for(const [start,count] of stitchEdges)for(let i=0;i<count;i++) {
        a.fromBufferAttribute(g.attributes.position,(start+i)%perimeter);
        b.fromBufferAttribute(g.attributes.position,(start+i+1)%perimeter);
        const n=Math.max(1,Math.ceil(a.distanceTo(b)/9));
        for(let j=0;j<n;j++)for(const t of [j+.12,j+.8])
          dashes.push(...point.copy(a).lerp(b,t/n).toArray());
      }
      const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(dashes,3));
      const stitches=new T.LineSegments(geometry,new T.LineBasicMaterial({color:settings.threadColor,toneMapped:false,depthWrite:false}));
      stitches.name='seam-thread-preview';
      stitches.renderOrder=1;
      mesh.add(stitches);seamPreviews.push(stitches);
    }
    group.add(mesh);
  }
  // Map changes recolor the same solved vertices and keep the camera and UVs.
  let texture,textureReady=false;
  const coloredSwatch=!!fabric.imageColor&&!fabric.wash;
  function showMap(mode) {
    check(maps.includes(mode),tr('Unknown fit map'));
    for(const seam of seamPreviews)seam.visible=mode==='fabric';
    if(mode==='fabric'&&fabric.image&&!texture) {
      const request=new T.TextureLoader().load(fabric.image,loaded=>{
        if(loaded!==texture)return;
        if(coloredSwatch&&fabric.imageColor.toLowerCase()!==fabric.color.toLowerCase()) {
          loaded.image=recolorSwatch(loaded.image,fabric.imageColor,fabric.color);
          loaded.needsUpdate=true;
        }
        textureReady=true;
        showMap('fabric');
        group.dispatchEvent({type:'texture-ready'});
      },undefined,()=>{
        if(texture===request)group.dispatchEvent({type:'texture-error'});
      });
      texture=request;
      texture.colorSpace=T.SRGBColorSpace;
      texture.wrapS=texture.wrapT=T.RepeatWrapping;
    } else if(mode!=='fabric'&&texture) {
      texture.dispose();texture=null;textureReady=false;
    }
    // A swatch already carries its color; multiplying it again can black out dark hues.
    const base=new T.Color(textureReady&&coloredSwatch?'white':fabric.color),white=new T.Color('white');
    for(const [i,{pts,samples}] of panels.entries()) {
      const mesh=group.children[i],colors=mesh.geometry.attributes.color;
      for(const [j,[x,y]] of pts.entries()) {
        const fade=(.5+.25*Math.cos(x/60)+.25*Math.sin((y+x*.25)/30))*(fabric.wash??0);
        const c=mode==='fabric'?base.clone().lerp(white,fade):mapColor(mode,samples[j]);
        colors.setXYZ(j,c.r,c.g,c.b);
      }
      colors.needsUpdate=true;
      mesh.material.map=textureReady?texture:null;mesh.material.needsUpdate=true;
    }
  }
  showMap(settings.map??'fabric');
  return {group,missing,source:tr('Local springs · estimate'),...summary,showMap};
}
