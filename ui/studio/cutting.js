import {tr} from './i18n.js';
import {check,number,text,unique} from './library.js';
import {bounds,area,sub,envelope,validatePieces,validateOutline,contour,point,edges,distance,intersects} from './geometry.js';
import {rotate} from './construction.js';
import {validateImage} from './media.js';
import {workerTask} from './workerTask.js';

export const materials=['Cotton','Polyester','Linen','Wool','Silk','Denim','Leather',
  'Elastane blend','Technical','Other','Nylon','Viscose','Lyocell','Acrylic','Hemp','Vinyl'];
export const fabricStructures={
  plain:'Plain weave',poplin:'Poplin',twill:'Twill',satin:'Satin',jersey:'Jersey',
  interlock:'Interlock knit',rib:'Rib knit',fleece:'Fleece',mesh:'Mesh fabric',
  lace:'Lace',nonwoven:'Nonwoven',other:'Other'
};
// Legacy files store the French category as data. Never translate free-form composition.
const legacyMaterials={'Coton':'Cotton','Lin':'Linen','Laine':'Wool','Soie':'Silk','Cuir':'Leather',
  'Mélange élasthanne':'Elastane blend','Technique':'Technical','Autre':'Other'};
export const materialKey=name=>Object.hasOwn(legacyMaterials,name)?legacyMaterials[name]:name;
export const sampleFabric={id:'sample',name:'Estimated sample',category:'Cotton',composition:'Cotton',
  gsm:150,thickness:0.5,width:1500,warp:'lengthwise',weft:'crosswise',stretchWarp:3,
  stretchWeft:5,shrinkWarp:0,shrinkWeft:0,bending:0.2,shear:0.5,friction:0.35,drape:0.5,
  color:'#0284c7',texture:'',cost:0,supplier:'',directional:false};

export function calculateFabricCalibration(test) {
  check(test&&typeof test==='object'&&!Array.isArray(test),tr('Invalid manual fabric test'));
  const allowed=['method','measuredAt','gaugeLengthMm','holdSeconds','warpLoadN','warpLoadedMm',
    'warpRecoveredMm','weftLoadN','weftLoadedMm','weftRecoveredMm'];
  check(Object.keys(test).every(key=>allowed.includes(key)),tr('Invalid manual fabric test'));
  check(test.method===undefined||test.method==='manual-strip-v1',tr('Invalid manual fabric test'));
  check(typeof test.measuredAt==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(test.measuredAt),
    tr('Invalid manual fabric test'));
  const date=new Date(`${test.measuredAt}T00:00:00Z`);
  check(Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===test.measuredAt,
    tr('Invalid manual fabric test'));
  const gaugeLengthMm=number(test.gaugeLengthMm,tr('Gauge length (mm)'),10,1000);
  const holdSeconds=number(test.holdSeconds,tr('Hold time (s)'),1,300);
  const measurements={};
  for(const direction of ['warp','weft']) {
    const loadN=number(test[`${direction}LoadN`],tr('Test load (N)'),.01,1000);
    const loadedMm=number(test[`${direction}LoadedMm`],tr('Loaded length (mm)'),gaugeLengthMm,gaugeLengthMm*6);
    const recoveredMm=number(test[`${direction}RecoveredMm`],tr('Recovered length (mm)'),.01,gaugeLengthMm*6);
    measurements[direction]={loadN,loadedMm,recoveredMm};
  }
  const stretchWarp=Number((100*(measurements.warp.loadedMm/gaugeLengthMm-1)).toFixed(4));
  const stretchWeft=Number((100*(measurements.weft.loadedMm/gaugeLengthMm-1)).toFixed(4));
  return {
    stretchWarp,stretchWeft,
    calibration:{method:'manual-strip-v1',measuredAt:test.measuredAt,gaugeLengthMm,holdSeconds,
      warpLoadN:measurements.warp.loadN,warpLoadedMm:measurements.warp.loadedMm,
      warpRecoveredMm:measurements.warp.recoveredMm,weftLoadN:measurements.weft.loadN,
      weftLoadedMm:measurements.weft.loadedMm,weftRecoveredMm:measurements.weft.recoveredMm}
  };
}

function pointSegmentDistanceSquared(p,a,b) {
  const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
  const t=length?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length)):0;
  return (p[0]-a[0]-t*dx)**2+(p[1]-a[1]-t*dy)**2;
}
function insidePolygon(point,polygon) {
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const [x,y]=polygon[i],[u,v]=polygon[j];
    if((y>point[1])!==(v>point[1])&&point[0]<(u-x)*(point[1]-y)/(v-y)+x)inside=!inside;
  }
  return inside;
}
function anchorVertices(polygon) {
  const winding=Math.sign(area(polygon));
  const concave=[];
  for(let i=0;i<polygon.length;i++) {
    const a=polygon[(i+polygon.length-1)%polygon.length],b=polygon[i],c=polygon[(i+1)%polygon.length];
    const turn=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
    if(turn*winding< -1e-8)concave.push(i);
  }
  const step=Math.max(1,Math.ceil(polygon.length/32));
  const indices=[...concave,...Array.from({length:polygon.length},(_,i)=>i).filter(i=>i%step===0)];
  return [...new Set(indices)].map(i=>polygon[i]);
}
function gapChecker(spacing) {
  const outlines=new WeakMap(),clearance=Math.max(0,spacing-1e-6);
  const margin=Math.max(clearance,1e-8),gapSquared=clearance**2;
  const box=cut=>{
    if(!outlines.has(cut))outlines.set(cut,bounds(cut));
    return outlines.get(cut);
  };
  return (a,b)=>{
    const aa=box(a.cut),bb=box(b.cut);
    const ax0=aa.x+a.x,ay0=aa.y+a.y,bx0=bb.x+b.x,by0=bb.y+b.y;
    if(ax0+aa.w+spacing<=bx0+1e-6||bx0+bb.w+spacing<=ax0+1e-6||
      ay0+aa.h+spacing<=by0+1e-6||by0+bb.h+spacing<=ay0+1e-6)return true;
    const ax=a.cut.map(([x,y])=>[x+a.x,y+a.y]),bx=b.cut.map(([x,y])=>[x+b.x,y+b.y]);
    if(insidePolygon(ax[0],bx)||insidePolygon(bx[0],ax))return false;
    for(let i=0;i<ax.length;i++) {
      const p=ax[i],p2=ax[(i+1)%ax.length];
      const left=Math.min(p[0],p2[0])-margin,right=Math.max(p[0],p2[0])+margin;
      const top=Math.min(p[1],p2[1])-margin,bottom=Math.max(p[1],p2[1])+margin;
      for(let j=0;j<bx.length;j++) {
        const q=bx[j],q2=bx[(j+1)%bx.length];
        if((q[0]<left&&q2[0]<left)||(q[0]>right&&q2[0]>right)||
          (q[1]<top&&q2[1]<top)||(q[1]>bottom&&q2[1]>bottom))continue;
        if(intersects(p,p2,q,q2)||(gapSquared>0&&(
          pointSegmentDistanceSquared(p,q,q2)<gapSquared||pointSegmentDistanceSquared(p2,q,q2)<gapSquared||
          pointSegmentDistanceSquared(q,p,p2)<gapSquared||pointSegmentDistanceSquared(q2,p,p2)<gapSquared)))return false;
      }
    }
    return true;
  };
}

export function validateFabric(fabric) {
  for(const key of ['id','name','composition','warp','weft']) text(fabric[key],key);
  check(materials.includes(materialKey(fabric.category)),tr('Unknown fabric'));
  for(const key of ['width','gsm','thickness']) number(fabric[key],key,0.001,100000);
  for(const key of ['shrinkWarp','shrinkWeft']) number(fabric[key],key,0,99);
  for(const key of ['stretchWarp','stretchWeft','cost']) number(fabric[key],key);
  for(const key of ['bending','shear','friction','drape']) number(fabric[key],key,0,1);
  if(fabric.calibration!==undefined) {
    const result=calculateFabricCalibration(fabric.calibration);
    check(Math.abs(fabric.stretchWarp-result.stretchWarp)<1e-8&&
      Math.abs(fabric.stretchWeft-result.stretchWeft)<1e-8,tr('Invalid manual fabric test'));
  }
  if(fabric.density!==undefined)number(fabric.density,tr('Density (kg/m³)'),.001,100000);
  for(const key of ['repeatX','repeatY']) if(fabric[key]!==undefined)number(fabric[key],key,0,1e5);
  if(fabric.image!==undefined)validateImage(fabric.image);
  if(fabric.imageColor!==undefined)check(fabric.image&&typeof fabric.imageColor==='string'&&
    /^#[\da-f]{6}$/i.test(fabric.imageColor),tr('Invalid fabric data'));
  check(fabric.structure===undefined||Object.hasOwn(fabricStructures,fabric.structure),
    tr('Unknown fabric structure'));
  for(const key of ['colorCode','reference','lot','finish'])if(fabric[key]!==undefined)
    check(typeof fabric[key]==='string'&&fabric[key].length<=(key==='finish'?240:120),tr('Invalid fabric details'));
  check(/^#[\da-f]{6}$/i.test(fabric.color) && typeof fabric.directional==='boolean' &&
    ['texture','supplier'].every(k=>typeof fabric[k]==='string'),tr('Invalid fabric data'));
  return fabric;
}

export function checkLayout(layout) {
  const {width,spacing,placements}=layout;
  number(width,tr('Fabric width'),1); number(spacing,tr('Spacing'));
  const polygonGap=gapChecker(spacing);
  const trimLeft=layout.trimLeft??0,trimRight=layout.trimRight??0;
  const usableWidth=layout.usableWidth??width-trimLeft-trimRight;
  number(trimLeft,tr('Left selvedge trim'),0,width);
  number(trimRight,tr('Right selvedge trim'),0,width);
  number(usableWidth,tr('Usable roll width'),1,width);
  check(Math.abs(usableWidth+trimLeft+trimRight-width)<1e-6,tr('Invalid selvedge trim'));
  const obstacles=layout.obstacles??[];
  check(Array.isArray(obstacles)&&obstacles.length<=100,tr('Invalid fabric defects'));
  unique([...placements,...obstacles],'id');
  check(placements.length,tr('Empty layout'));
  const all=[...placements,...obstacles.map(zone=>{
    const shape=[[0,0],[zone.width,0],[zone.width,zone.height],[0,zone.height]];
    return {id:zone.id,x:zone.x,y:zone.y,w:zone.width,h:zone.height,area:zone.width*zone.height,
      cut:shape,outline:shape,obstacle:true};
  })];
  for(const [i,p] of all.entries()) {
    for(const key of ['x','y','w','h','area'])number(p[key],key,0,1e12);
    check(p.w>0&&p.h>0&&p.area>0&&p.area<=p.w*p.h+1e-4,tr('Invalid footprint'));
    check(Array.isArray(p.cut)&&p.cut.length>=3&&p.cut.every(pt=>Array.isArray(pt)&&
      pt.length===2&&pt.every(Number.isFinite)),tr('Invalid cutting polygon'));
    check(p.x>=trimLeft-1e-6 && p.y>=0 && p.x+p.w<=width-trimRight+1e-6 && (!p.fold||p.x===trimLeft),
      tr('{0}: outside fabric width or off the fold',p.id));
    if(p.obstacle)continue;
    for(const [j,repeat] of (layout.repeat??[]).entries())if(repeat) {
      const anchor=(j?p.y:p.x)+p.anchor[j];
      check(Math.abs(anchor-Math.round(anchor/repeat)*repeat)<.001,tr('{0}: pattern repeat does not match',p.id));
    }
  }
  for(const [i,p] of placements.entries())for(const other of [...placements.slice(0,i),...all.slice(placements.length)])
    check(polygonGap(p,other),tr('Overlap or insufficient spacing'));
  for(const [index,zone] of obstacles.entries()) {
    text(zone.name,tr('Fabric defect'));
    for(const key of ['x','y','width','height'])number(zone[key],tr('Fabric defect'),0,1e12);
    check(zone.width>0&&zone.height>0&&zone.x>=trimLeft-1e-6&&
      zone.x+zone.width<=width-trimRight+1e-6&&zone.y>=0,
      tr('Invalid fabric defect'));
    const shape=all[placements.length+index];
    for(const other of obstacles.slice(0,index)) {
      const previous=all[placements.length+obstacles.indexOf(other)];
      check(polygonGap(shape,previous),tr('Fabric defects cannot overlap'));
    }
  }
  const length=Math.max(...placements.map(p=>p.y+p.h));
  const waste=1-placements.reduce((s,p)=>s+p.area,0)/(width*length);
  return {...layout,usableWidth,trimLeft,trimRight,obstacles,length,waste};
}

export function fabricMeters(layout,fabric) {
  check(layout.fabricId===fabric.id,tr('Layout does not match the selected fabric'));
  return layout.length/(1-fabric.shrinkWarp/100)/1000;
}

// Bottom-left packing over corner candidates. Boxes include the cutting envelope.
function orientations(p,rotation,directional,folded) {
  const [x,y]=sub(p.grain_end,p.grain_start);
  const hasGrain=Math.hypot(x,y)>1e-6;
  const angle=hasGrain?Math.atan2(x,y)*180/Math.PI:0;
  if(directional)check(Math.abs(angle)<1e-5,tr('{0}: incompatible fabric direction',p.name));
  if(directional||folded||rotation==='fixed'||(hasGrain&&p.grain_ways===1))return [angle];
  if(hasGrain&&(p.grain_ways??2)===2)return rotation==='quarter'?[angle]:[angle,angle+180];
  if(rotation==='half')return [angle,angle+180];
  if(hasGrain||rotation==='quarter')return [angle,angle+90,angle+180,angle+270];
  const choices=new Set(Array.from({length:24},(_,i)=>15*i));
  if(rotation==='free') {
    const pts=contour(p,.5);
    for(const [i,a] of pts.entries()) {
      const [u,v]=sub(pts[(i+1)%pts.length],a);
      choices.add((360-Math.atan2(v,u)*180/Math.PI)%180);
      if(choices.size>=96)break;
    }
  }
  return [...choices];
}

const snap=(value,step,anchor)=>step?Math.max(0,Math.ceil((value+anchor-1e-7)/step)*step-anchor):value;

export function cutSpec(p,markings=[]) {
  const copies=Number(p.cut_instruction.match(/\b(\d+)\s*x\b/i)?.[1]??1);
  number(copies,tr('Pieces to cut'),1,500);
  const mirrored=copies>1&&/\b(miroir|mirror(?:ed)?|en espejo|gespiegelt)\b/i.test(p.cut_instruction);
  const fold=/\b(pli|fold|doblez|stoffbruch)\b/i.test(p.cut_instruction);
  if(!fold)return {copies,mirrored,fold,foldEdge:-1};
  const folds=markings.filter(m=>m.piece===p.id&&m.kind==='fold');
  const paths=edges(p);
  const straight=paths.map((path,i)=>path.length===2&&distance(...path)>.01?i:-1).filter(i=>i>=0);
  const marked=straight.filter(i=>folds.some(mark=>paths[i].every(q=>mark.points.some(v=>distance(q,v)<.01))));
  // Some legacy files omit the mark. Infer only an unambiguous unseamed boundary.
  const candidates=marked.length?marked:straight.filter(i=>p.seams[i]?.millimeters===0);
  return {copies,mirrored,fold,foldEdge:candidates.length===1?candidates[0]:-1};
}

export function nest(batch,fabric,{fold=false,rotate90=false,rotation=rotate90?'quarter':'fixed',
  spacing=5,matching='none',locked=[],onProgress,edgeTrim={left:0,right:0},obstacles=[]}={}) {
  validateFabric(fabric);
  const rollWidth=fabric.width*(1-fabric.shrinkWeft/100)/(fold?2:1);
  number(edgeTrim.left,tr('Left selvedge trim'),0,rollWidth);
  number(edgeTrim.right,tr('Right selvedge trim'),0,rollWidth);
  const trimLeft=fold?0:edgeTrim.left,trimRight=edgeTrim.right;
  const width=rollWidth-trimLeft-trimRight;
  check(width>0,tr('Selvedge trim leaves no usable fabric'));
  check(Array.isArray(obstacles)&&obstacles.length<=100,tr('Invalid fabric defects'));
  unique(obstacles,'id');
  for(const zone of obstacles) {
    text(zone.name,tr('Fabric defect'));
    for(const key of ['x','y','width','height'])number(zone[key],tr('Fabric defect'),0,1e12);
    check(zone.width>0&&zone.height>0&&zone.x>=0&&zone.x+zone.width<=width+1e-6&&zone.y>=0,
      tr('Invalid fabric defect'));
  }
  number(spacing,tr('Spacing'),0,1000);
  const polygonGap=gapChecker(spacing);
  check(['fixed','half','quarter','step','free'].includes(rotation),tr('Unsupported rotation'));
  check(['none','stripes','bands','plaid'].includes(matching),tr('Unknown matching mode'));
  const repeat=[['stripes','plaid'].includes(matching)?number(fabric.repeatX,tr('Weft repeat'),.01):0,
    ['bands','plaid'].includes(matching)?number(fabric.repeatY,tr('Warp repeat'),.01):0];
  const jobs=[];
  for(const {pieces,quantity,label,markings=[]} of batch) {
    validatePieces(pieces);
    check(Number.isInteger(quantity)&&quantity>0,tr('Quantity per size must be positive.'));
    for(const p of pieces) {
      const {copies,mirrored,fold:onFold,foldEdge}=cutSpec(p,markings);
      const pieceMarks=markings.filter(m=>m.piece===p.id);
      check(!onFold || fold,tr('{0}: enable cutting on the fold',p.name));
      check(!onFold||foldEdge>=0,tr('{0}: the cutting fold must match a straight edge.',p.name));
      check(jobs.length+quantity*copies<=500,tr('Batch limit: 500 pieces'));
      const cached=new Map();
      for(let garment=0;garment<quantity;garment++) for(let copyIndex=0;copyIndex<copies;copyIndex++) {
        const id=`${label} · ${p.id} · ${garment+1}${copies>1?`-${copyIndex+1}`:''}`;
        const flip=mirrored&&copyIndex%2===1;
        if(cached.has(flip)){jobs.push({id,shapes:cached.get(flip)});continue;}
        const source=structuredClone(p),sourceMarks=structuredClone(pieceMarks);
        if(flip)rotate(source,0,true,sourceMarks);
        const variants=orientations(source,rotation,fabric.directional,onFold);
        const shapes=variants.map(deg=>{
          const copy=structuredClone(source), marks=structuredClone(sourceMarks);
          if(deg) rotate(copy,deg,false,marks);
          const outline=contour(copy), boundary=marks.find(m=>m.boundary);
          const cut=boundary?boundary.points.slice(0,-1):envelope(copy);
          if(onFold) {
            const line=edges(copy)[foldEdge];
            const min=bounds(outline).x;
            check(line.every(([x])=>Math.abs(min-x)<0.01),tr('The fold must follow the left edge'));
            check(!boundary||cut.every(([x])=>x>=min-.01),
              tr('Imported cutting line: redefine allowances before editing the outline.'));
            for(const pt of cut) pt[0]=Math.max(min,pt[0]);
          }
          validateOutline(cut,tr('{0}: invalid cutting outline after fold clipping.',p.name));
          const {x,y,w,h}=bounds(cut);
          const ref=marks.find(m=>m.kind==='match')?.points[0];
          const anchor=ref?sub(point(ref),[x,y]):[0,0];
          return {w,h,angle:deg,anchor,fold:!!onFold,area:Math.abs(area(cut)),
            outline:outline.map(pt=>sub(pt,[x,y])),cut:cut.map(pt=>sub(pt,[x,y]))};
        }).filter(s=>s.w<=width+1e-6);
        check(shapes.length,tr('{0}: fabric is too narrow',p.name));
        cached.set(flip,shapes);jobs.push({id,shapes});
      }
    }
  }
  jobs.sort((a,b)=>Number(b.shapes[0].fold)-Number(a.shapes[0].fold)||b.shapes[0].h-a.shapes[0].h);
  const placements=obstacles.map(zone=>{
    const shape=[[0,0],[zone.width,0],[zone.width,zone.height],[0,zone.height]];
    return {id:zone.id,x:zone.x,y:zone.y,w:zone.width,h:zone.height,area:zone.width*zone.height,
      cut:shape,outline:shape,angle:0,anchor:[0,0],fold:false,locked:true,obstacle:true};
  });
  let length=0;
  for(const fixed of locked) {
    check(!fixed.obstacle,tr('Obstacle placements cannot be locked as pattern pieces'));
    const i=jobs.findIndex(job=>job.id===fixed.id);
    const shape=jobs[i]?.shapes.find(s=>Math.abs(s.angle-fixed.angle)<1e-6);
    check(shape,tr('Incompatible locked placement: {0}',fixed.id));
    placements.push({id:fixed.id,...shape,x:fixed.x,y:fixed.y,locked:true});
    length=Math.max(length,fixed.y+shape.h);jobs.splice(i,1);
  }
  const patternPlacements=placements.filter(item=>!item.obstacle);
  const total=jobs.length+patternPlacements.length;
  let completed=patternPlacements.length;
  onProgress?.({completed,total});
  placements.sort((a,b)=>a.y-b.y);
  for(const {id,shapes} of jobs) {
    let best=null;
    for(const candidate of shapes) {
      const positions=new Map(),addPosition=(rawX,rawY)=>{
        const x=candidate.fold?0:snap(rawX,repeat[0],candidate.anchor[0]);
        const y=snap(rawY,repeat[1],candidate.anchor[1]);
        if(x<-.001||y<-.001||x+candidate.w>width+1e-6)return;
        if(repeat.some((step,index)=>{
          if(!step)return false;
          const value=(index?y+candidate.anchor[1]:x+candidate.anchor[0])/step;
          return Math.abs(value-Math.round(value))*step>.001;
        }))return;
        positions.set(`${x},${y}`,[x,y]);
      };
      addPosition(0,0);
      const boxCorners=[[0,0],[candidate.w,0],[candidate.w,candidate.h],[0,candidate.h]];
      const xs=candidate.fold?[0]:[0,...placements.flatMap(p=>[p.x+p.w+spacing,p.x-candidate.w-spacing])];
      for(const x of xs) {
        let y=snap(0,repeat[1],candidate.anchor[1]);
        for(const p of placements) {
          if(!polygonGap({...candidate,x,y},p))
            y=snap(p.y+p.h+spacing,repeat[1],candidate.anchor[1]);
        }
        addPosition(x,y);
      }
      for(const p of placements) {
        addPosition(p.x+p.w+spacing,p.y);
        addPosition(p.x,p.y+p.h+spacing);
        for(const [vx,vy] of anchorVertices(p.cut)) {
          const world=[vx+p.x,vy+p.y];
          for(const [cx,cy] of boxCorners)for(const [dx,dy] of [[0,0],[spacing,0],[-spacing,0],
            [0,spacing],[0,-spacing],[spacing,spacing],[spacing,-spacing],[-spacing,spacing],[-spacing,-spacing]]) {
            addPosition(world[0]+dx-cx,world[1]+dy-cy);
            if(positions.size>=512)break;
          }
          if(positions.size>=512)break;
        }
        if(positions.size>=512)break;
      }
      const ordered=[...positions.values()].sort((a,b)=>a[1]-b[1]||a[0]-b[0]);
      for(const [x,y] of ordered) {
        const candidatePlacement={...candidate,x,y};
        if(placements.some(p=>!polygonGap(candidatePlacement,p)))continue;
        const score=Math.max(length,y+candidate.h);
        const xExtent=Math.max(x+candidate.w,...placements.map(p=>p.x+p.w));
        if(!best||score<best.score||(score===best.score&&(xExtent<best.xExtent||
          (xExtent===best.xExtent&&(y<best.y||(y===best.y&&x<best.x))))))
          best={id,...candidatePlacement,score,xExtent};
      }
    }
    check(best,tr('No valid placement'));
    placements.push(best);
    placements.sort((a,b)=>a.y-b.y);
    length=best.score;
    onProgress?.({completed:++completed,total});
  }
  const blocked=placements.filter(item=>item.obstacle);
  const placed=placements.filter(item=>!item.obstacle).map(item=>({...item,x:item.x+trimLeft}));
  const zones=blocked.map(({id,x,y,w,h})=>({id,name:obstacles.find(zone=>zone.id===id).name,
    x:x+trimLeft,y,width:w,height:h}));
  return checkLayout({width:rollWidth,usableWidth:width,trimLeft,trimRight,spacing,
    placements:placed,obstacles:zones,fold,fabricId:fabric.id,matching,rotation,repeat});
}

export function nestInWorker(batch,fabric,options,onProgress,locale='en-US') {
  check(typeof Worker==='function',tr('Background workers are not available'));
  return workerTask(new Worker(new URL('./cutting.worker.js',import.meta.url),{type:'module'}),
    {batch,fabric,options,locale},onProgress);
}
