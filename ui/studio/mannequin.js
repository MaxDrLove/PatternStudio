import {tr} from './i18n.js';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OBJExporter} from 'three/addons/exporters/OBJExporter.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {USDZExporter} from 'three/addons/exporters/USDZExporter.js';
import {validateModel,check,number} from './library.js';
import {available,provide} from './providers.js';

const sides=32;
const unitRing=Array.from({length:sides},(_,i)=>[Math.cos(i*2*Math.PI/sides),Math.sin(i*2*Math.PI/sides)]);

// Scale the discrete polygon, rather than an idealized circle, to the requested perimeter.
export function ringRadii(circumference,depth) {
  const perimeter=unitRing.reduce((sum,[x,z],i)=>{
    const [u,v]=unitRing[(i+1)%sides];
    return sum+Math.hypot(x-u,(z-v)*depth);
  },0);
  return [circumference/perimeter,circumference*depth/perimeter];
}

export function sectionPoints([y,rx,rz]) {
  return unitRing.map(([x,z])=>new T.Vector3(x*rx,y,z*rz));
}

export function skeleton(model) {
  validateModel(model);
  const m=Object.fromEntries(Object.entries(model.measurements).map(([k,v])=>[k,v*10]));
  const waist=m.outseam, shoulder=waist+m.back_length, hip=waist-(waist-m.inseam)*.65;
  check(shoulder<m.height*.96 && m.inseam>m.height*.18,tr('Check height, back length and inseam'));
  const space=m.height-shoulder;
  const preset=model.preset?.source==='PatternStudio';
  const baby=preset&&model.preset.form==='baby';
  const circumference=m.head??m.height/3;
  // Keep the crown at the measured stature and leave room for the neck below the chin.
  const headHeight=preset
    ?T.MathUtils.clamp(circumference*(baby?.42:.4),space*.58,space*(baby?.94:.9))
    :space*.8;
  const neckTop=preset?Math.max(shoulder+space*.11,m.height-headHeight)+space*.075:shoulder+space*.31;
  const section=(y,key)=>[y,...ringRadii(m[key],model.depth)];
  const rings={hip:section(hip,'hip'),waist:section(waist,'waist'),
    underbust:section(waist+.35*m.back_length,'underbust'),bust:section(waist+.56*m.back_length,'bust'),
    chest:section(waist+.76*m.back_length,'chest'),neck:section(shoulder+space*.11,'neck')};
  const torso=[[m.inseam,rings.hip[1]*.66,rings.hip[2]*.28],rings.hip,rings.waist,
    rings.underbust,rings.bust,rings.chest,[shoulder,m.shoulder/2,rings.chest[2]*.57],
    rings.neck];
  const [rx,rz]=ringRadii(circumference,baby?1.02:1.08);
  const head={center:m.height-headHeight/2,rx,ry:headHeight/2,rz};
  const profile=[[-1,.21,.36],[-.92,.46,.56],[-.76,.66,.74],[-.48,.84,.88],[-.23,.96,.97],
    [0,1,1],[.25,.98,.98],[.48,.9,.92],[.68,.76,.79],[.84,.56,.59],[.94,.35,.37],[.99,.15,.16],[1,.01,.01]];
  if(baby) {
    profile[3]=[-.48,.88,.89];
    profile[6]=[.25,.99,.99];
    profile[7]=[.48,.94,.95];
    profile[8]=[.68,.83,.85];
  }
  head.rows=profile.map(([y,w,d])=>[head.center+y*head.ry,w*rx,d*rz]);
  const neckRadii=rings.neck.slice(1);
  const chin=preset?sectionAt(head.rows,neckTop):null;
  torso.push([neckTop,...(chin?chin.map((radius,i)=>Math.min(radius*.95,neckRadii[i])):neckRadii)]);
  rings.head=head.rows[5];
  const arms=[],legs=[];
  // The renderer and the cloth solver use the same sections, joint origins and pose.
  const limb=(side,x,y,angle,rows,length)=>{
    const frame=new T.Matrix4().makeRotationZ(angle).setPosition(side*x,y,0);
    return {side,rows,length,frame,inverse:frame.clone().invert()};
  };
  for(const side of [1,-1]) {
    const get=k=>m[k+(side<0?'_left':'_right')]??m[k];
    const arm=get('arm_length'),upper=get('upper_arm'),wrist=get('wrist');
    const radius=ringRadii(upper,.94)[0];
    const angle=model.pose*Math.PI/180;
    // A relaxed arm rests beside the bust. Keep its cap connected to the
    // shoulder without trapping the sleeve between overlapping body sections.
    const clearance=Math.max(rings.bust[1],rings.chest[1])+radius+6-arm*.23*Math.sin(angle);
    const joint=T.MathUtils.clamp(clearance,m.shoulder*.46,m.shoulder/2+radius*.76);
    arms.push(limb(side,joint,shoulder-radius*.57,side*angle,[
      [-arm*1.26,3,4],[-arm*1.24,...ringRadii(wrist*.65,1.9)],
      [-arm*1.14,...ringRadii(wrist*1.08,1.95)],[-arm*1.06,...ringRadii(wrist*1.06,1.6)],
      [-arm,...ringRadii(wrist,.9)],
      [-arm*.7,...ringRadii(upper*.77,.93)],[-arm*.53,...ringRadii(upper*.78,.9)],
      [-arm*.23,...ringRadii(upper,.94)],[0,...ringRadii(upper*.98,.94)],
      [radius*.48,...ringRadii(upper*.83,.95)],[radius*.74,...ringRadii(upper*.48,.96)],
      [radius*.84,2,2]
    ],arm));
    const leg=get('inseam'),thigh=get('thigh'),ankle=get('ankle');
    const thighRadius=ringRadii(thigh,1.13);
    const lower=limb(side,Math.max(rings.hip[1]*.51,thighRadius[0]+3.5),leg,0,[
      [-leg*.95,...ringRadii(ankle*.94,1.16)],[-leg*.9,...ringRadii(ankle,1.1)],
      [-leg*.7,...ringRadii(get('calf'),1.1)],[-leg*.53,...ringRadii(get('knee')*.96,1.08)],
      [-leg*.47,...ringRadii(get('knee'),1.04)],[-leg*.22,...ringRadii(thigh*.88,1.09)],
      [-leg*.06,...thighRadius],[leg*.055,...ringRadii(thigh*.94,1.12)],
      [leg*.105,...ringRadii(thigh*.78,1.08)]
    ],leg);
    lower.foot={center:m.height*.024-leg,z:m.height*.038,rx:m.height*.03,ry:m.height*.024,rz:m.height*.073};
    legs.push(lower);
  }
  for(const limb of [...arms,...legs])limb.id=`${limb.foot?'leg':'arm'}-${limb.side<0?'left':'right'}`;
  return {m,depth:model.depth,torso,rings,shoulder,hip,waist,head,arms,legs};
}

export function sectionAt(rows,y) {
  const i=rows.findIndex(r=>r[0]>=y);
  if(i<0||y<rows[0][0])return null;
  if(!i)return rows[0].slice(1);
  const a=rows[i-1],b=rows[i],t=(y-a[0])/(b[0]-a[0]);
  return [T.MathUtils.lerp(a[1],b[1],t),T.MathUtils.lerp(a[2],b[2],t)];
}

// Find the closest point along a vertical section. A horizontal-only push at
// the shoulders or crotch would stretch the cloth across an entire body ring.
function projectSection(rows,v,clearance) {
  const low=rows[0],high=rows.at(-1);
  if(v.y<low[0]-clearance||v.y>high[0]+clearance)return 0;
  const section=sectionAt(rows,v.y);
  const ratio=section?(v.x/section[0])**2+(v.z/section[1])**2:Infinity;
  if(section&&ratio>(1+6*clearance/Math.min(...section))**2)return 0;
  const r=Math.hypot(v.x,v.z),u=r?v.x/r:0,w=r?v.z/r:1;
  const radius=(a,b)=>1/Math.sqrt((u/a)**2+(w/b)**2);
  const inside=ratio<=1;
  let best=inside?Infinity:clearance**2,dr=0,dy=0,nr=1,ny=0;
  const test=(x,y,nx,nh)=>{
    const d=(x-r)**2+(y-v.y)**2;
    if(d<best) {best=d;dr=x-r;dy=y-v.y;nr=nx;ny=nh;}
  };
  let a=radius(low[1],low[2]);
  test(Math.min(a,r),low[0],0,-1);
  for(let i=1;i<rows.length;i++) {
    const start=rows[i-1],end=rows[i],b=radius(end[1],end[2]);
    const x=b-a,y=end[0]-start[0];
    const dy=v.y-start[0];
    if(Math.max(-dy,dy-y,0)**2<best) {
      let t=T.MathUtils.clamp(((r-a)*x+dy*y)/(x*x+y*y),0,1);
      const dw=end[1]-start[1],dd=end[2]-start[2];
      // The radius between two ellipses is not linear when their aspect
      // ratios differ. Refine the closest point on the actual shoulder slope.
      for(let j=0;j<4;j++) {
        const width=start[1]+dw*t,depth=start[2]+dd*t,at=radius(width,depth);
        const slope=at**3*(u*u*dw/width**3+w*w*dd/depth**3);
        test(at,start[0]+t*y,y,-slope);
        const next=T.MathUtils.clamp(t+((r-at)*slope+(dy-t*y)*y)/(slope*slope+y*y),0,1);
        if(Math.abs(next-t)<1e-6)break;
        t=next;
      }
    }
    a=b;
  }
  test(Math.min(a,r),high[0],0,1);
  const d=Math.sqrt(best),push=inside?d+clearance:clearance-d;
  if(push<=1e-8)return 0;
  if(d<1e-8){dr=nr;dy=ny;}
  else if(!inside){dr=-dr;dy=-dy;}
  const scale=push/Math.hypot(dr,dy);
  v.x+=u*dr*scale;v.z+=w*dr*scale;v.y+=dy*scale;
  return push;
}

function projectOval({center,z=0,rx,ry,rz},v,clearance) {
  const x=v.x,y=v.y-center,depth=v.z-z;
  if(Math.abs(y)>=ry+clearance)return 0;
  const a=(rx+clearance)**2,b=(ry+clearance)**2,c=(rz+clearance)**2;
  const nx=x/a,ny=y/b,nz=depth/c,gap=1-x*nx-y*ny-depth*nz;
  if(gap<=0)return 0;
  // Exit along the local normal, not the long axis of the foot.
  const n2=nx*nx+ny*ny+nz*nz;
  if(n2<1e-20){v.y=center+ry+clearance;return ry+clearance-y;}
  const t=gap/(n2+Math.sqrt(n2*n2+gap*(nx*nx/a+ny*ny/b+nz*nz/c)));
  v.x+=nx*t;v.y+=ny*t;v.z+=nz*t;
  return t*Math.sqrt(n2);
}

export function bodyContact({torso,head,arms,legs},v,clearance) {
  let correction=0;
  function projectLimb(limb) {
    v.applyMatrix4(limb.inverse);
    correction=Math.max(correction,projectSection(limb.rows,v,clearance));
    if(limb.foot)correction=Math.max(correction,projectOval(limb.foot,v,clearance));
    v.applyMatrix4(limb.frame);
  }
  for(const limb of arms)projectLimb(limb);
  for(const limb of legs)projectLimb(limb);
  correction=Math.max(correction,projectSection(torso,v,clearance));
  return Math.max(correction,projectSection(head.rows,v,clearance));
}

function tube(rows,material) {
  const xyz=[],indices=[];
  for(const [i,[y,w,d]] of rows.entries()) for(const [j,[x,z]] of unitRing.entries()) {
    xyz.push(w*x,y,d*z);
    if(!i) continue;
    const a=(i-1)*sides+j,b=(i-1)*sides+(j+1)%sides;
    indices.push(a,a+sides,b,b,a+sides,b+sides);
  }
  const last=(rows.length-1)*sides,base=xyz.length/3;
  xyz.push(0,rows[0][0],0,0,rows.at(-1)[0],0);
  for(let i=0;i<sides;i++) {
    const j=(i+1)%sides;
    indices.push(base,i,j,base+1,last+j,last+i);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return new T.Mesh(geometry,material);
}

export function mannequinMesh(model) {
  if(available('mannequin')) {
    const {client,...body}=validateModel(model);
    const mesh=provide('mannequin',structuredClone(body));
    check(mesh?.isObject3D,tr('The mannequin provider must return a Three.js object in mm'));
    return mesh;
  }
  const {torso,head,arms,legs}=skeleton(model);
  const group=new T.Group();
  const material=new T.MeshStandardMaterial({color:model.finish??'#9baec1',side:T.DoubleSide,roughness:.62});
  const oval=({center,z=0,rx,ry,rz})=>{
    const mesh=new T.Mesh(new T.SphereGeometry(1,sides,24),material);
    mesh.scale.set(rx,ry,rz);mesh.position.set(0,center,z);
    return mesh;
  };
  group.add(tube(torso,material),tube(head.rows,material));
  for(const limb of [...arms,...legs]) {
    const mesh=tube(limb.rows,material);
    mesh.name=limb.id;
    mesh.applyMatrix4(limb.frame);
    mesh.userData.swing=limb.foot?limb.side:-limb.side;
    if(limb.foot)mesh.add(oval(limb.foot));
    group.add(mesh);
  }
  return group;
}

export async function importMesh(filename,buffer,scale) {
  check(buffer.byteLength>0 && buffer.byteLength<50e6,tr('Unsupported mesh size'));
  const ext=filename.toLowerCase().split('.').at(-1);
  scale??=['glb','gltf'].includes(ext)?1000:1;
  number(scale,tr('Conversion to mm'),.001,10000);
  const manager=new T.LoadingManager();
  manager.setURLModifier(url=>{
    check(/^(data:|blob:)/.test(url),tr('External resources are not supported. Use a self-contained GLB file.'));
    return url;
  });
  let object;
  if(ext==='obj') object=new OBJLoader(manager).parse(new TextDecoder().decode(buffer));
  else if(ext==='fbx') object=new FBXLoader(manager).parse(buffer,'');
  else if(['glb','gltf'].includes(ext)) object=(await new GLTFLoader(manager).parseAsync(buffer,'')).scene;
  else throw new Error(tr('Mesh formats: OBJ, FBX, self-contained glTF or GLB'));
  const positions=[],triangles=[];
  object.updateMatrixWorld(true);
  object.traverse(child=>{
    if(!child.isMesh) return;
    const g=child.geometry;
    check(!child.isSkinnedMesh && !child.isInstancedMesh && !g.morphAttributes.position,
      tr('Export a static triangulated copy without a skeleton or morph targets'));
    const offset=positions.length/3;
    check(offset+g.attributes.position.count<=250000,tr('Limit: 250,000 vertices'));
    for(let i=0;i<g.attributes.position.count;i++) {
      const pt=new T.Vector3().fromBufferAttribute(g.attributes.position,i).applyMatrix4(child.matrixWorld).multiplyScalar(scale);
      check(pt.toArray().every(Number.isFinite),tr('Invalid vertex'));
      positions.push(...pt.toArray());
    }
    const count=g.index?.count??g.attributes.position.count;
    for(let i=0;i<count;i++) triangles.push(offset+(g.index?g.index.getX(i):i));
  });
  return validateMesh({positions,triangles,filename});
}

export function validateMesh(mesh) {
  const {positions,triangles}=mesh;
  check(Array.isArray(positions)&&positions.length>=9&&positions.length%3===0&&positions.length<=750000&&
    positions.every(x=>Number.isFinite(x)&&Math.abs(x)<1e6)&&Array.isArray(triangles)&&
    triangles.length>=3&&triangles.length%3===0&&triangles.length<=3000000&&
    triangles.every(i=>Number.isInteger(i)&&i>=0&&i<positions.length/3),tr('Invalid triangle mesh'));
  return mesh;
}

export function staticMesh(data) {
  validateMesh(data);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(data.positions,3));
  g.setIndex(data.triangles); g.computeVertexNormals(); g.center(); g.computeBoundingBox();
  g.translate(0,-g.boundingBox.min.y,0);
  return new T.Mesh(g,new T.MeshStandardMaterial({color:0x94a3b8,side:T.DoubleSide}));
}

export async function exportMesh(object,format) {
  check(['obj','gltf','glb','usdz'].includes(format),tr('Unknown scene format'));
  object.updateMatrixWorld(true);
  if(format==='obj') return new OBJExporter().parse(object);
  const copy=object.clone();
  copy.scale.multiplyScalar(.001);
  if(format==='usdz') {
    // USDZ has no double-sided material flag. Add the reverse winding on the export copy only.
    copy.traverse(mesh=>{
      if(!mesh.isMesh||mesh.material.side!==T.DoubleSide)return;
      mesh.material=mesh.material.clone();mesh.material.side=T.FrontSide;
      mesh.geometry=mesh.geometry.clone();
      const g=mesh.geometry,indices=g.index?Array.from(g.index.array):Array.from({length:g.attributes.position.count},(_,i)=>i);
      const count=indices.length;
      for(let i=0;i<count;i+=3)indices.push(indices[i],indices[i+2],indices[i+1]);
      g.setIndex(indices);
    });
    return new USDZExporter().parseAsync(copy,{includeAnchoringProperties:false});
  }
  const data=await new GLTFExporter().parseAsync(copy,{binary:format==='glb'});
  return format==='glb'?data:JSON.stringify(data);
}

export function disposeObject(object) {
  object.traverse(n=>{
    n.geometry?.dispose();
    for(const mat of [n.material].flat()) {
      mat?.map?.dispose();mat?.dispose();
    }
  });
}

export function viewport(host,object,direction='perspective') {
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('webgl2',{antialias:true,alpha:true});
  check(context,tr('3D requires WebGL 2. Check graphics acceleration or continue in 2D.'));
  const renderer=new T.WebGLRenderer({canvas,context,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  host.replaceChildren(renderer.domElement);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.1,100000);
  const light=new T.DirectionalLight(0xfff7f0,2.1),rim=new T.DirectionalLight(0xe0efff,1.6);
  const fill=new T.HemisphereLight(0xffffff,0x9baec8,1.65);
  light.position.set(2,4,3);rim.position.set(-2,2,-3);
  const grid=new T.GridHelper(3000,30,0x6882a5,0x93a2bb);
  grid.material.transparent=true;grid.material.opacity=.3;grid.visible=false;
  const outlines=new T.Group();
  scene.add(object,light,rim,fill,grid,outlines);
  const controls=new OrbitControls(camera,renderer.domElement);
  let overlay;
  const draw=()=>{
    // Keep sub-millimeter depth resolution even when the whole figure is in view.
    camera.near=Math.max(.01,camera.position.distanceTo(controls.target)/150);
    camera.updateProjectionMatrix();outlines.rotation.y=object.rotation.y;renderer.render(scene,camera);
    overlay?.(camera,object);
  };
  const backdrop=document.createElement('canvas');
  backdrop.width=backdrop.height=512;
  const surface=backdrop.getContext('2d'),background=new T.CanvasTexture(backdrop);
  background.colorSpace=T.SRGBColorSpace;
  scene.background=background;
  const theme=()=>{
    const dark=document.body.dataset.theme==='dark';
    const colors=getComputedStyle(document.body);
    const gradient=surface.createRadialGradient(256,190,20,256,210,370);
    gradient.addColorStop(0,colors.getPropertyValue('--scene-center').trim()||(dark?'#30405a':'#fbfdff'));
    gradient.addColorStop(1,colors.getPropertyValue('--scene-edge').trim()||(dark?'#0d1423':'#d2ddeb'));
    surface.fillStyle=gradient;surface.fillRect(0,0,512,512);background.needsUpdate=true;draw();
  };
  let subject=object;
  function frameObject(target=object,name) {
    subject=target;
    const box=new T.Box3();
    for(const item of [target].flat())box.expandByObject(item,true);
    check(!box.isEmpty(),tr('There is no geometry to frame.'));
    const axes={front:[0,0,1],back:[0,0,-1],side:[1,0,0],perspective:[.58,.2,1]};
    const axis=name?new T.Vector3(...axes[name]).normalize():camera.position.clone().sub(controls.target).normalize();
    box.getCenter(controls.target);
    camera.position.copy(controls.target).add(axis);
    camera.lookAt(controls.target);
    // Fit all eight corners in camera space, also on narrow and split screens.
    const inverse=camera.quaternion.clone().invert(),tan=Math.tan(camera.fov*Math.PI/360);
    let distance=1;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]) {
      const q=new T.Vector3(x,y,z).sub(controls.target).applyQuaternion(inverse);
      distance=Math.max(distance,q.z+1.1*Math.max(Math.abs(q.x)/camera.aspect,Math.abs(q.y))/tan);
    }
    camera.position.copy(controls.target).addScaledVector(axis,distance);
    camera.far=Math.max(100000,distance*10);camera.updateProjectionMatrix();
    controls.update();draw();
  }
  const view=name=>frameObject(subject,name);
  function highlight(meshes) {
    disposeObject(outlines);outlines.clear();
    for(const mesh of meshes) {
      const positions=mesh.geometry.attributes.position.array.slice(0,mesh.userData.perimeter*3);
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      const material=new T.LineBasicMaterial({color:0xffb122,depthTest:false,transparent:true,opacity:.95});
      outlines.add(new T.LineLoop(geometry,material));
    }
    draw();
  }
  const listen=()=>object.traverse(n=>n.addEventListener('texture-ready',draw));
  const unlisten=()=>object.traverse(n=>n.removeEventListener('texture-ready',draw));
  listen();
  function lighting(mode) {
    const presets={
      studio:{key:0xfff7f0,rim:0xe0efff,sky:0xffffff,ground:0x9baec8,intensities:[2.1,1.6,1.65]},
      soft:{key:0xfffaf2,rim:0xd9e8ff,sky:0xffffff,ground:0xc2c9d4,intensities:[1.35,.65,2.1]},
      warm:{key:0xffdfb5,rim:0xffb36b,sky:0xfff3dc,ground:0x98765d,intensities:[2.05,1,1.35]},
      dramatic:{key:0xffffff,rim:0x7caeff,sky:0xd5e1f4,ground:0x555a66,intensities:[3.2,2.4,.8]}
    };
    const preset=presets[mode];
    if(!preset)throw new Error(`Unknown lighting preset: ${mode}`);
    light.color.setHex(preset.key);rim.color.setHex(preset.rim);
    fill.color.setHex(preset.sky);fill.groundColor.setHex(preset.ground);
    [light.intensity,rim.intensity,fill.intensity]=preset.intensities;
    draw();
  }
  let frame,animation='stop',startTime=0;
  const keyframes=[];
  function animate(mode) {
    cancelAnimationFrame(frame);
    if(mode==='keys')check(keyframes.length>1,tr('Save at least two views'));
    animation=mode;startTime=performance.now();
    object.rotation.y=0;
    object.traverse(n=>{if(n.userData.swing)n.rotation.x=0;});
    function tick(now) {
      const t=(now-startTime)/1000;
      if(mode==='spin')object.rotation.y=t*Math.PI/5;
      if(mode==='walk')object.traverse(n=>{
        if(n.userData.swing)n.rotation.x=n.userData.swing*.3*Math.sin(t*4);
      });
      if(mode==='keys') {
        const k=t/2,index=Math.floor(k)%keyframes.length,a=keyframes[index],b=keyframes[(index+1)%keyframes.length];
        camera.position.lerpVectors(a.position,b.position,k%1);
        controls.target.lerpVectors(a.target,b.target,k%1);controls.update();
      }
      draw();
      if(mode!=='stop')frame=requestAnimationFrame(tick);
    }
    tick(startTime);
  }
  function capture(width) {
    const ratio=renderer.getPixelRatio(),dims=renderer.getSize(new T.Vector2());
    try {
      renderer.setPixelRatio(1);renderer.setSize(width,Math.min(4096,Math.round(width/camera.aspect)),false);
      draw();
      return renderer.domElement.toDataURL('image/jpeg',.96);
    } finally {renderer.setPixelRatio(ratio);renderer.setSize(dims.x,dims.y);draw();}
  }
  const ray=new T.Raycaster();
  const pick=(event,meshes)=>{
    const box=renderer.domElement.getBoundingClientRect();
    const v=new T.Vector2(2*(event.clientX-box.left)/box.width-1,1-2*(event.clientY-box.top)/box.height);
    ray.setFromCamera(v,camera);
    return ray.intersectObjects(meshes,false)[0];
  };
  controls.addEventListener('change',draw);
  function resize() {
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h||renderer.domElement.clientWidth===w&&renderer.domElement.clientHeight===h&&camera.aspect===w/h)return;
    renderer.setSize(w,h);
    camera.aspect=w/h;camera.updateProjectionMatrix();draw();
  }
  const observer=new ResizeObserver(resize);
  resize();observer.observe(host);theme();view(direction);
  return {view,draw,animate,capture,pick,canvas,theme,highlight,lighting,frame:frameObject,
    overlay(fn){overlay=fn;draw();},
    grid(show){grid.visible=show;draw();},
    onMove(fn){controls.addEventListener('change',fn);},
    cameraState(){return {position:camera.position.clone(),target:controls.target.clone()};},
    restore(state){
      camera.position.copy(state.position);controls.target.copy(state.target);controls.update();draw();
    },
    addFrame(){return keyframes.push({position:camera.position.clone(),target:controls.target.clone()});},
    orbit(enabled){controls.enabled=enabled;},
    replace(next) {
      unlisten();scene.remove(object);disposeObject(object);
      object=next;scene.add(object);listen();frameObject();animate(animation);
    },
    dispose(){
      cancelAnimationFrame(frame);
      observer.disconnect();controls.dispose();unlisten();
      disposeObject(scene);background.dispose();
      renderer.dispose();renderer.forceContextLoss();
    }};
}
