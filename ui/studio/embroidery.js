import {tr,localized} from './i18n.js';
import {check,number,unique} from './library.js';
import {button,el,guard,iconLabel,input,note,select,upload} from './controls.js';
import {svgElement} from './exchange.js';
import {bounds,intersects} from './geometry.js';
import {thumbnail} from './media.js';

const modes=localized(()=>({running:tr('Running stitch'),satin:tr('Satin stitch'),fill:tr('Tatami fill')}));
const blockMode=mode=>mode==='pixels'?tr('Pixel stitches'):modes[mode];
const stitchPresets=[
  ['Fine running stitch','running',1.5,.5,3],
  ['Standard running stitch','running',2.5,.5,3],
  ['Long running stitch','running',3.5,.5,3],
  ['Basting stitch','running',5,.5,3],
  ['Fine satin edge','satin',2,.3,1.3],
  ['Narrow satin stitch','satin',2.5,.4,2],
  ['Medium satin stitch','satin',2.5,.45,4],
  ['Wide satin stitch','satin',2.5,.5,6],
  ['Dense tatami fill','fill',2.5,.4,3],
  ['Fine tatami fill','fill',1.5,.5,3],
  ['Light tatami fill','fill',3,.75,3],
  ['Open tatami fill','fill',3.5,1,3]
];
const borderPatterns=[
  ['Zigzag',[[0,-.5],[.5,.5],[1,-.5]]],
  ['Three-step zigzag',[[0,-.5],[1/6,-.3],[1/3,.3],[.5,.5],[2/3,.3],[5/6,-.3],[1,-.5]]],
  ['Scallop',Array.from({length:9},(_,i)=>[i/8,.5-Math.sin(Math.PI*i/8)])],
  ['Wave',Array.from({length:13},(_,i)=>[i/12,.5*Math.sin(Math.PI*i/6)])],
  ['Diamond chain',[[0,0],[.5,-.5],[1,0],[.5,.5],[0,0],[1,0]]],
  ['Cross stitch',[[0,-.5],[1,.5],[0,.5],[1,-.5]]],
  ['Herringbone',[[0,-.5],[.78,.5],[.43,.5],[1,-.5]]],
  ['Blanket stitch',[[0,.5],[.5,.5],[.5,-.5],[.5,.5],[1,.5]]],
  ['Square wave',[[0,.5],[.25,.5],[.25,-.5],[.75,-.5],[.75,.5],[1,.5]]],
  ['Chevron ribbon',[[0,0],[.42,-.5],[.68,-.5],[.3,0],[.68,.5],[.42,.5],[0,0],[1,0]]],
  ['Greek key',[[0,.5],[.15,.5],[.15,-.5],[.82,-.5],[.82,.18],[.38,.18],[.38,-.16],[.58,-.16],[.58,.5],[1,.5]]],
  ['Leaf vine',[[0,0],[.3,0],[.38,-.38],[.65,-.5],[.59,-.19],[.3,0],[.67,0],[.9,.26],[.94,.5],[.72,.35],[.67,0],[1,0]]],
  ['Picot edging',[[0,.5],[.18,.5],[.34,-.16],[.5,-.5],[.66,-.16],[.82,.5],[1,.5]]],
  ['Loop chain',[[0,0],[.27,0],[.43,-.42],[.67,-.5],[.8,-.25],[.64,.2],[.4,.5],[.28,.25],[.38,0],[1,0]]],
  ['Ladder',[[0,.5],[.15,.5],[.15,-.5],[.43,-.5],[.43,.5],[.68,.5],[.68,-.5],[.92,-.5],[.92,.5],[1,.5]]],
  ['Interlocking triangles',[[0,.5],[.35,-.5],[.7,.5],[0,.5],[.58,.5],[.8,-.5],[1,.5]]],
  ['Trapezoid stitch',[[0,.5],[.23,-.5],[.68,-.5],[.87,.5],[1,.5]]],
  ['Alternating peaks',[[0,.5],[.22,-.5],[.42,.5],[.63,0],[.82,.5],[1,.5]]]
];
const parallelBorders=[
  ['Twin straight stitch',[-.5,.5].map(y=>[[0,y],[1,y]])],
  ['Triple straight stitch',[-.5,0,.5].map(y=>[[0,y],[1,y]])],
  ['Twin zigzag',[-.25,.25].map(y=>[[0,y-.25],[.5,y+.25],[1,y-.25]])],
  ['Framed zigzag',[[[0,-.5],[1,-.5]],[[0,-.5],[.5,.5],[1,-.5]],[[0,.5],[1,.5]]]]
];
export const defaultEmbroidery={name:'Motif',width:100,height:100,blocks:[]};
export const embroideryPlacementLimit=12;
const maxRecords=99999;
const pointLimit=500;
const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const round=n=>Math.round(n*10)/10;
const invalid=()=>tr('Invalid embroidery design');

export function validateEmbroidery(design) {
  check(design&&typeof design.name==='string'&&design.name.trim()&&design.name.length<=72&&
    Array.isArray(design.blocks)&&design.blocks.length<=150,invalid());
  for(const size of ['width','height'])number(design[size],tr('Hoop size'),40,400);
  for(const block of design.blocks) {
    check(block&&(Object.hasOwn(modes,block.mode)||block.mode==='pixels')&&typeof block.color==='string'&&/^#[a-f\d]{6}$/i.test(block.color)&&
      Array.isArray(block.points)&&block.points.length>=(block.mode==='pixels'?1:block.mode==='fill'?3:2)&&
      block.points.length<=pointLimit,invalid());
    number(block.step,tr('Stitch length (mm)'),1,5);
    number(block.spacing,tr('Row spacing (mm)'),.3,1.5);
    number(block.satinWidth,tr('Satin width (mm)'),1,8);
    if(block.mode==='pixels') {
      number(block.pixelSize,tr('Pixel size (mm)'),1,10);
      number(block.opacity,tr('Brush opacity (%)'),1,100);
      check(Number.isInteger(block.pixelSize)&&Number.isInteger(block.opacity),invalid());
    }
    const pad=block.mode==='satin'?block.satinWidth/2:0;
    const cells=new Set();
    for(let i=0;i<block.points.length;i++) {
      const p=block.points[i];
      check(Array.isArray(p)&&p.length===2,invalid());
      number(p[0],tr('Hoop size'),pad,design.width-pad);
      number(p[1],tr('Hoop size'),pad,design.height-pad);
      if(i)check(distance(p,block.points[i-1])>=.1-1e-8,invalid());
      if(block.mode==='pixels') {
        const size=block.pixelSize,key=p.join(',');
        check(p.every((value,axis)=>Number.isInteger(value/size-.5)&&value>=size/2&&
          value+size/2<=[design.width,design.height][axis])&&!cells.has(key),invalid());
        cells.add(key);
      }
    }
    if(block.mode==='fill') {
      const area=block.points.reduce((sum,p,i,points)=>{
        const q=points[(i+1)%points.length];
        return sum+p[0]*q[1]-q[0]*p[1];
      },0);
      check(Math.abs(area)>=2,tr('Fill needs a closed area of at least 1 mm².'));
    }
  }
}

function subdivide(a,b,step,emit) {
  const count=Math.ceil(distance(a,b)/step);
  for(let i=1;i<=count;i++)emit([a[0]+(b[0]-a[0])*i/count,a[1]+(b[1]-a[1])*i/count]);
}

function pixelRuns(points,size) {
  const rows=new Map();
  for(const [x,y] of points) {
    if(!rows.has(y))rows.set(y,[]);
    rows.get(y).push(x);
  }
  return [...rows].sort(([a],[b])=>a-b).map(([y,xs])=>{
    const spans=[];
    for(const x of xs.sort((a,b)=>a-b)) {
      const last=spans.at(-1);
      if(last&&x-last[1]===size)last[1]=x;
      else spans.push([x,x]);
    }
    return [y,spans];
  });
}

export function digitizeEmbroidery(design) {
  validateEmbroidery(design);
  const commands=[];
  let color;
  const emit=(kind,point,shade)=>commands.push({kind,point,color:shade});
  for(const {mode,points,step,spacing,satinWidth,color:shade,pixelSize,opacity} of design.blocks) {
    let started=false;
    const limit=()=>check(commands.length<maxRecords,tr('Embroidery exceeds the stitch limit.'));
    const output=(kind,p)=>{limit();emit(kind,p,shade);};
    const run=(a,b)=>subdivide(a,b,step,p=>output('stitch',p));
    const begin=p=>{
      if(!started&&color!==shade) {
        if(color!==undefined)output('color',p);
        color=shade;
      }
      started=true;
      output('jump',p);
      output('stitch',p);
    };
    if(mode==='running') {
      begin(points[0]);
      for(let i=1;i<points.length;i++)run(points[i-1],points[i]);
    } else if(mode==='satin') {
      let previous,side=1;
      for(let i=1;i<points.length;i++) {
        const a=points[i-1],b=points[i],length=distance(a,b);
        const count=Math.ceil(length/spacing),dx=b[0]-a[0],dy=b[1]-a[1],radius=satinWidth/2;
        for(let j=previous?1:0;j<=count;j++) {
          const p=[a[0]+dx*j/count-side*dy/length*radius,a[1]+dy*j/count+side*dx/length*radius];
          if(previous)output('stitch',p);else begin(p);
          previous=p;side=-side;
        }
      }
    } else if(mode==='pixels') {
      const count=Math.max(1,Math.round(pixelSize/spacing*opacity/100));
      for(const [center,spans] of pixelRuns(points,pixelSize))for(const [left,right] of spans) {
        const inset=.15,half=pixelSize/2;
        let previous;
        for(let i=0;i<count;i++) {
          const y=center-half+(i+.5)*pixelSize/count;
          const a=[left-half+inset,y],b=[right+half-inset,y];
          if(i%2)[a[0],b[0]]=[b[0],a[0]];
          if(previous)run(previous,a);else begin(a);
          run(a,b);previous=b;
        }
      }
    } else {
      const min=Math.min(...points.map(p=>p[1])),max=Math.max(...points.map(p=>p[1]));
      const rows=Math.max(1,Math.ceil((max-min)/spacing));
      let previous;
      for(let row=0;row<rows;row++) {
        const y=min+(max-min)*(row+.5)/rows;
        const xs=[];
        for(let i=0;i<points.length;i++) {
          const a=points[i],b=points[(i+1)%points.length];
          if((a[1]>y)!==(b[1]>y))xs.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));
        }
        xs.sort((a,b)=>a-b);
        const spans=[];
        for(let i=1;i<xs.length;i+=2) {
          const span=xs[i]-xs[i-1],inset=Math.min(.25,span/4);
          if(span>=.3)spans.push([[xs[i-1]+inset,y],[xs[i]-inset,y]]);
        }
        if(row%2)spans.reverse();
        for(const span of spans) {
          const [a,b]=row%2?[span[1],span[0]]:span;
          if(previous&&distance(previous,a)<=2*spacing+1&&
            !points.some((p,i)=>intersects(previous,a,p,points[(i+1)%points.length])))run(previous,a);
          else begin(a);
          run(a,b);previous=b;
        }
      }
    }
  }
  return commands;
}

export function validateEmbroideryPlacements(placements,pieces) {
  if(placements===undefined)return;
  const error=tr('Invalid embroidery placement');
  check(Array.isArray(placements)&&placements.length<=embroideryPlacementLimit,error);
  const ids=new Set(pieces.map(piece=>piece.id));
  for(const placement of placements) {
    check(placement&&typeof placement.id==='string'&&placement.id&&ids.has(placement.piece)&&
      Number.isInteger(placement.instance)&&placement.instance>=0&&placement.instance<500&&
      Array.isArray(placement.anchor)&&placement.anchor.length===2,error);
    for(const axis of placement.anchor)number(axis,error,0,1);
    number(placement.scale,tr('Embroidery scale (%)'),10,300);
    number(placement.angle,tr('Embroidery rotation (°)'),-180,180);
  }
  unique(placements,'id');
}

export function embroideryOverlay(design) {
  if(!design?.blocks.length)return;
  const segments=[];
  let previous,left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const {kind,point,color} of digitizeEmbroidery(design)) {
    if(kind!=='stitch'){previous=undefined;continue;}
    left=Math.min(left,point[0]);right=Math.max(right,point[0]);
    top=Math.min(top,point[1]);bottom=Math.max(bottom,point[1]);
    if(previous&&distance(previous,point)>1e-8)segments.push({a:previous,b:point,color});
    previous=point;
  }
  if(!segments.length)return;
  return {segments,center:[(left+right)/2,(top+bottom)/2]};
}

const xBits=[[0,1,2],[1,1,2],[0,4,8],[1,4,8],[2,4,8]];
const yBits=[[0,128,64],[1,128,64],[0,32,16],[1,32,16],[2,32,16]];
function dstRecord(dx,dy,flag) {
  const bytes=[0,0,flag];
  for(const [delta,bits] of [[dx,xBits],[dy,yBits]]) {
    let value=delta;
    for(const [byte,plus,minus] of bits) {
      const remainder=((value+1)%3+3)%3-1;
      if(remainder)bytes[byte]|=remainder>0?plus:minus;
      value=(value-remainder)/3;
    }
    check(value===0,invalid());
  }
  return bytes;
}

export function exportDst(design) {
  const commands=digitizeEmbroidery(design),records=[];
  check(commands.some(c=>c.kind==='stitch'),tr('Add stitches before exporting.'));
  let x=0,y=0,left=0,right=0,top=0,bottom=0,colors=0;
  const record=bytes=>{check(records.length<maxRecords,tr('Embroidery exceeds the stitch limit.'));records.push(bytes);};
  for(const {kind,point:p} of commands) {
    if(kind==='color') {record([0,0,0xc3]);colors++;continue;}
    const nextX=Math.round((p[0]-design.width/2)*10),nextY=Math.round((design.height/2-p[1])*10);
    const dx=nextX-x,dy=nextY-y;
    if(!dx&&!dy) {
      if(kind==='stitch')record([0,0,0x03]);
      continue;
    }
    const segments=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/121);
    const startX=x,startY=y;
    for(let i=1;i<=segments;i++) {
      const a=startX+Math.round(dx*i/segments),b=startY+Math.round(dy*i/segments);
      record(dstRecord(a-x,b-y,kind==='jump'?0x83:0x03));x=a;y=b;
    }
    left=Math.max(left,-x);right=Math.max(right,x);top=Math.max(top,y);bottom=Math.max(bottom,-y);
  }
  const field=(tag,value,len)=>`${tag}:${String(value).padStart(len)}\r`;
  const axis=(tag,v)=>field(tag,`${v<0?'-':'+'}${String(Math.abs(v)).padStart(5,'0')}`,6);
  const name=design.name.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^a-z\d _-]/gi,'_').trim().slice(0,16)||'MOTIF';
  const header=`LA:${name.padEnd(16)}\r`+field('ST',records.length,7)+field('CO',colors,3)+
    field('+X',right,5)+field('-X',left,5)+field('+Y',top,5)+field('-Y',bottom,5)+
    axis('AX',x)+axis('AY',y)+axis('MX',0)+axis('MY',0)+'PD:******\r\x1a';
  const data=new Uint8Array(512+3*(records.length+1)).fill(0x20,0,512);
  data.set(new TextEncoder().encode(header));
  records.forEach((bytes,i)=>data.set(bytes,512+3*i));
  data.set([0,0,0xf3],data.length-3);
  return data;
}

const motifShapes={
  flower:Array.from({length:60},(_,i)=>{const a=i*Math.PI/30,r=.27+.12*Math.cos(5*a);return [r*Math.cos(a),r*Math.sin(a)];}),
  star:Array.from({length:10},(_,i)=>{const a=(i/5-.5)*Math.PI,r=i%2?.17:.4;return [r*Math.cos(a),r*Math.sin(a)];}),
  heart:Array.from({length:48},(_,i)=>{
    const a=i*Math.PI/24;return [.023*16*Math.sin(a)**3,-.023*(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))];
  }),
  circle:Array.from({length:48},(_,i)=>[.34*Math.cos(i*Math.PI/24),.34*Math.sin(i*Math.PI/24)]),
  diamond:[[0,-.37],[.31,0],[0,.37],[-.31,0]],
  rectangle:[[-.35,-.24],[.35,-.24],[.35,.24],[-.35,.24]],
  ellipse:Array.from({length:48},(_,i)=>[.39*Math.cos(i*Math.PI/24),.23*Math.sin(i*Math.PI/24)]),
  triangle:[[0,-.36],[.36,.26],[-.36,.26]],
  hexagon:Array.from({length:6},(_,i)=>[.36*Math.cos(i*Math.PI/3),.36*Math.sin(i*Math.PI/3)]),
  shield:[[-.32,-.32],[.32,-.32],[.28,.03],[.18,.2],[0,.36],[-.18,.2],[-.28,.03]],
  leaf:Array.from({length:48},(_,i)=>{const a=i*Math.PI/24;return [.36*Math.cos(a),.18*Math.sign(Math.sin(a))*Math.sin(a)**2];}),
  droplet:[[0,-.38],[.12,-.17],[.24,.02],[.26,.14],[.19,.28],[0,.34],[-.19,.28],[-.26,.14],[-.24,.02],[-.12,-.17]],
  crescent:[[.29,-.29],[.04,-.35],[-.2,-.26],[-.34,-.07],[-.32,.15],[-.18,.32],[.05,.37],[.29,.29],[.12,.22],[.01,.1],[-.02,-.05],[.06,-.2]],
  burst:Array.from({length:24},(_,i)=>{const a=i*Math.PI/12,r=i%2?.24:.39;return [r*Math.cos(a),r*Math.sin(a)];})
};

function threadOrder(commands) {
  const colors=[];
  for(const c of commands)if(c.color!==colors.at(-1))colors.push(c.color);
  return colors;
}

function stitchPaths(commands) {
  const paths=[];
  let d='',shade,previous;
  const flush=()=>{if(d)paths.push({d,shade});d='';};
  for(const {kind,point,color} of commands) {
    if(kind!=='stitch') {
      if(kind==='color')flush();
      previous=kind==='jump'?point:undefined;
      continue;
    }
    if(!previous)continue;
    if(color!==shade)flush();
    shade=color;
    const from=previous.map(round).join(' '),to=point.map(round).join(' ');
    d+=`M${from}L${to}`;
    previous=point;
  }
  flush();
  return paths;
}

function stitchSample(settings,paths) {
  const rows=paths??[settings.mode==='fill'?[[6,16],[66,16],[69,20],[66,24],[6,24],[3,20]]:[[5,20],[67,20]]];
  const commands=digitizeEmbroidery({name:'Sample',width:72,height:40,
    blocks:rows.map(points=>({...settings,color:'#213745',points}))});
  const art=svgElement('svg',{viewBox:'0 11 72 18','aria-hidden':'true'});
  art.append(...stitchPaths(commands).map(({d,shade})=>
    svgElement('path',{d,fill:'none',stroke:shade,'stroke-width':settings.mode==='running' ? .42 : .31,'stroke-linecap':'round'})));
  if(settings.mode==='running') {
    const needleMarks=svgElement('g',{fill:'#132532'});
    for(const {kind,point:[cx,cy]} of commands)
      if(kind==='stitch')needleMarks.append(svgElement('circle',{cx,cy,r:paths ? .31 : .49}));
    art.append(needleMarks);
  }
  return art;
}

function borderPoints(pattern,{cx,cy,length,height,repeats}) {
  const points=[];
  for(let i=0;i<repeats;i++)for(const [x,y] of pattern) {
    appendPoint(points,cx+length*((i+x)/repeats-.5),cy+height*y);
  }
  return points;
}

function appendPoint(points,x,y) {
  const p=[round(x),round(y)];
  if(!points.length||distance(p,points.at(-1))>=.1-1e-8)points.push(p);
}

const componentsList=[['flower','Flower'],['star','Star'],['heart','Heart'],['circle','Circle'],['diamond','Diamond'],
  ['rectangle','Rectangle'],['ellipse','Ellipse'],['triangle','Triangle'],['hexagon','Hexagon'],['shield','Shield'],
  ['leaf','Leaf'],['droplet','Droplet'],['crescent','Crescent'],['burst','Starburst']];

export function embroideryPage({view,design=defaultEmbroidery,workspace,fabricName,threadDescription,
  threadColor='#166d82',save,download,editable,canExport,place}) {
  view.classList.add('embroidery-studio');
  const iconButton=(parent,key,label,action,disabled=false)=>{
    const title=tr(label),control=button('',action,parent);
    iconLabel(control,key,title);
    control.title=title;control.setAttribute('aria-label',title);
    control.classList.add('embroidery-icon');control.disabled=disabled;
    return control;
  };
  const iconUpload=(parent,key,label,accept,read)=>{
    const file=upload(tr(label),accept,read,parent);
    file.parentElement.hidden=true;
    iconButton(parent,key,label,()=>file.click());
  };
  const header=el('div',null,view,'embroidery-sheet');
  const title=el('div',null,header,'embroidery-identity');
  el('span',tr('Digitize a motif'),title,'embroidery-eyebrow');
  el('h1',design.name,title);
  el('small',tr('{0} × {1} mm · {2} stitch blocks',design.width,design.height,design.blocks.length),title);
  const placeButton=button('',place,header);
  placeButton.className='embroidery-place';
  iconLabel(placeButton,'Fitting',tr('Place embroidery on garment'));
  placeButton.disabled=!editable||!design.blocks.length;
  if(!editable)note(tr('Read-only design. See Revisions for permissions and comments.'),true,view);

  const workbench=el('div',null,view,'embroidery-workbench');
  const stage=el('div',null,workbench,'embroidery-stage');
  const panels=el('div',null,workbench,'embroidery-panels');
  const libraries=el('div',null,workbench,'embroidery-libraries');
  const layerPanel=el('div',null,panels,'embroidery-card embroidery-layer-panel');
  const panel=(key,label)=>{
    const details=el('details',null,panels,'embroidery-card embroidery-disclosure');
    el('summary',tr(label),details);
    details.open=workspace[key]===true;
    details.ontoggle=()=>{if(details.isConnected)workspace[key]=details.open;};
    return el('div',null,details,'form-stack embroidery-disclosure-body');
  };
  const dimensions=panel('hoopSettingsOpen','Hoop settings');
  note(tr('Selected fabric: {0}',fabricName),false,dimensions);
  if(threadDescription)note(`${tr('Selected thread')}: ${threadDescription}`,false,dimensions);
  const name=input(tr('Name'),design.name,'text',dimensions);name.maxLength=72;
  const width=input(tr('Hoop width (mm)'),design.width,'number',dimensions);
  const height=input(tr('Hoop height (mm)'),design.height,'number',dimensions);
  for(const field of [name,width,height])field.disabled=!editable;
  const designActions=el('div',null,dimensions,'embroidery-tools');
  iconButton(designActions,'apply','Apply hoop settings',()=>save({...design,name:name.value.trim(),width:width.valueAsNumber,height:height.valueAsNumber}),!editable);
  if(editable)iconUpload(designActions,'open-project','Import embroidery design','.json,application/json',async file=>{
    check(file.size<=2*1024*1024,invalid());
    const doc=JSON.parse(await file.text());
    check(dimensions.isConnected&&doc?.format==='patternstudio-embroidery'&&doc.version===1,invalid());
    save(doc.design,null);
  });

  const guidesPanel=panel('referenceOpen','Reference photo');
  const output=el('div',null,panels,'embroidery-card embroidery-output');
  el('h3',tr('Embroidery exports'),output);

  const toolPanel=el('div',null,stage,'embroidery-tool-panel');
  const tools=el('div',null,toolPanel,'embroidery-tools embroidery-primary-tools');
  tools.setAttribute('role','group');tools.setAttribute('aria-label',tr('Embroidery tools'));
  const toolButtons=new Map([
    ['select',iconButton(tools,'select','Select stitch block',()=>setTool('select'))],
    ['draw',iconButton(tools,'polygon','Draw stitches',()=>setTool('draw'),!editable)],
    ['pen',iconButton(tools,'pencil','Pencil',()=>setTool('pen'),!editable)],
    ['brush',iconButton(tools,'brush','Brush',()=>setTool('brush'),!editable)],
    ['stamp',iconButton(tools,'stamp','Stamp',openStamps,!editable)]
  ]);
  toolButtons.get('stamp').setAttribute('aria-haspopup','dialog');
  for(const [key,control] of toolButtons)if(key!=='select')control.classList.add('embroidery-tool-label');
  const help=note('',false,toolPanel);
  help.className='embroidery-cad-hint';
  const pixelOptions=el('div',null,toolPanel,'machine-toolbar embroidery-tool-options');
  const pixelSize=input(tr('Pixel size (mm)'),workspace.pixelSize??2,'number',pixelOptions);
  pixelSize.min=1;pixelSize.max=10;pixelSize.step=1;
  const brushOptions=el('div',null,pixelOptions,'machine-toolbar embroidery-tool-options');
  const brushSize=input(tr('Brush diameter (pixels)'),workspace.brushSize??1,'number',brushOptions);
  brushSize.min=1;brushSize.max=15;brushSize.step=2;
  const brushOpacity=input(tr('Brush opacity (%)'),workspace.brushOpacity??100,'number',brushOptions);
  brushOpacity.min=1;brushOpacity.max=100;brushOpacity.step=1;
  const tip=select(tr('Brush tip'),{round:tr('Round'),square:tr('Square'),diamond:tr('Diamond')},workspace.tip??'round',
    value=>{workspace.tip=value;},brushOptions);
  const maxStampSize=Math.min(design.width,design.height);
  const stampSize=()=>Math.min(workspace.stampSize??20,maxStampSize);
  const stitchPanel=el('div',null,libraries,'embroidery-stitch-panel');
  const libraryTitle=el('h3',tr('Embroidery stitch library'),stitchPanel);
  libraryTitle.tabIndex=-1;
  const stitchOptions=el('div',null,stitchPanel,'machine-toolbar');
  const viewBar=el('div',null,undefined,'embroidery-view-bar');
  const toolbar=el('div',null,viewBar,'embroidery-stitch-settings');
  const activeStitch=el('strong',null,toolbar);
  activeStitch.setAttribute('aria-live','polite');
  const browse=iconButton(toolbar,'seam','Browse embroidery stitches',()=>libraryTitle.focus());
  browse.classList.add('embroidery-text-button');
  if(workspace.paintThread!==threadColor) {
    workspace.paintThread=threadColor;
    delete workspace.paintColor;
  }
  const color=el('input',null,el('label',tr('Color'),stitchOptions));color.type='color';color.value=workspace.paintColor??threadColor;
  color.oninput=()=>{if(['pen','brush','stamp'].includes(workspace.tool))workspace.paintColor=color.value;};
  color.disabled=!editable;
  const drawingBar=el('div',null,undefined,'embroidery-drawing-bar');
  const actions=el('div',null,drawingBar,'embroidery-tools');
  const draft=[];
  const settings=()=>({...(workspace.stitchPreset??{mode:'running',step:2.5,spacing:.5,satinWidth:3}),color:color.value});
  const add=points=>save({...design,blocks:[...design.blocks,{...settings(),points}]},design.blocks.length);
  const stampPoints=(key,x,y,size)=>{
    const shape=motifShapes[key],box=bounds(shape),scale=size/Math.max(box.w,box.h),points=[];
    for(const [u,v] of shape)appendPoint(points,x+(u-box.x-box.w/2)*scale,y+(v-box.y-box.h/2)*scale);
    if(settings().mode!=='fill')appendPoint(points,...points[0]);
    return points;
  };
  const finish=iconButton(actions,'apply','Finish stitch block',()=>add(draft));
  const clear=iconButton(actions,'eraser','Clear draft',()=>{draft.length=0;drawDraft();});
  const removePoint=iconButton(actions,'undo','Remove last point',()=>{draft.pop();drawDraft();});

  const canvas=el('div',null,stage,'embroidery-canvas');
  const preview=svgElement('svg',{viewBox:`0 0 ${design.width} ${design.height}`,
    class:'machine-hoop',role:'img','aria-label':tr('Embroidery hoop')});
  preview.style.setProperty('--hoop-ratio',design.width/design.height);
  canvas.append(preview);
  stage.append(viewBar);
  const viewTools=el('div',null,undefined,'embroidery-tools embroidery-view-tools');
  viewBar.prepend(viewTools);
  viewTools.setAttribute('role','group');viewTools.setAttribute('aria-label',tr('Hoop view controls'));
  iconButton(viewTools,'zoomIn','Zoom in',()=>zoomBy(1.25));
  iconButton(viewTools,'zoomOut','Zoom out',()=>zoomBy(.8));
  iconButton(viewTools,'fitView','Fit hoop',()=>setZoom(1));
  const gridTool=iconButton(viewTools,'construction','Show embroidery grid',()=>{workspace.grid=workspace.grid===false;displayGuides();});
  const travelTool=iconButton(viewTools,'stitch','Show jump stitches',()=>{workspace.travel=!workspace.travel;displayGuides();});
  stage.append(drawingBar);
  const cx=design.width/2,cy=design.height/2;
  const reference=svgElement('image',{width:design.width,height:design.height,opacity:workspace.opacity??.45});
  if(workspace.reference)reference.setAttribute('href',workspace.reference);
  const grid=svgElement('g',{fill:'none','pointer-events':'none'});
  const guides=[];
  for(let x=10;x<design.width;x+=10)guides.push(`M${x} 0V${design.height}`);
  for(let y=10;y<design.height;y+=10)guides.push(`M0 ${y}H${design.width}`);
  grid.append(svgElement('path',{d:guides.join(''),stroke:'#b5c3cf','stroke-width':.12}),
    svgElement('path',{d:`M${cx} 0V${design.height}M0 ${cy}H${design.width}`,stroke:'#8194a6','stroke-width':.25,'stroke-dasharray':'1 1'}));
  const rulers=svgElement('g',{class:'embroidery-rulers','aria-hidden':'true'});
  const ticks=[];
  for(let x=10;x<design.width-4;x+=10) {
    ticks.push(`M${x} 0v1.2`);
    if(x%20===0)rulers.append(svgElement('text',{x:x+.7,y:3},String(x)));
  }
  for(let y=10;y<design.height-3;y+=10) {
    ticks.push(`M0 ${y}h1.2`);
    if(y%20===0)rulers.append(svgElement('text',{x:1.9,y:y+.8},String(y)));
  }
  rulers.append(svgElement('path',{d:ticks.join(''),stroke:'#64748b','stroke-width':.23}));
  grid.append(rulers);
  const pixelPattern=svgElement('pattern',{id:'embroidery-pixel-grid',patternUnits:'userSpaceOnUse'});
  const pixelLines=svgElement('path',{fill:'none',stroke:'#64748b','stroke-opacity':.6,'stroke-width':.45,
    'vector-effect':'non-scaling-stroke'});
  pixelPattern.append(pixelLines);
  const definitions=svgElement('defs');definitions.append(pixelPattern);
  const pixelGrid=svgElement('rect',{class:'embroidery-pixel-grid',width:design.width,height:design.height,
    fill:'url(#embroidery-pixel-grid)','pointer-events':'none'});
  preview.append(definitions,reference,grid,pixelGrid);
  const commands=digitizeEmbroidery(design);
  const stitchesGroup=svgElement('g',{'pointer-events':'none'});
  const travels=svgElement('path',{class:'embroidery-travels',fill:'none',stroke:'#64748b','stroke-width':.26,'stroke-dasharray':'1.4 1.4'});
  const hitAreas=svgElement('g',{fill:'none',stroke:'transparent','stroke-width':3});
  const selectedOutline=svgElement('path',{fill:'none',stroke:'#2563eb','stroke-width':.45,'stroke-dasharray':'1 1','pointer-events':'none'});
  preview.append(stitchesGroup,travels,hitAreas,selectedOutline);
  function drawSequence(end=commands.length) {
    const portion=end===commands.length?commands:commands.slice(0,end);
    stitchesGroup.replaceChildren(...stitchPaths(portion).map(({d,shade})=>
      svgElement('path',{d,fill:'none',stroke:shade,'stroke-width':.35,'stroke-linecap':'round'})));
    let path='',previous;
    for(const {kind,point} of portion)if(kind!=='color') {
      if(previous&&kind==='jump')path+=`M${previous.join(' ')}L${point.join(' ')}`;
      previous=point;
    }
    travels.setAttribute('d',path);
  }
  drawSequence();
  const draftLine=svgElement('polyline',{fill:'none',stroke:'#9a3412','stroke-width':.45,'stroke-dasharray':'1 1'});
  const pointsGroup=svgElement('g',{fill:'#9a3412'});
  const toolPreview=svgElement('path',{class:'embroidery-tool-preview','pointer-events':'none'});
  const pixelCursor=svgElement('path',{class:'embroidery-pixel-cursor','pointer-events':'none','vector-effect':'non-scaling-stroke'});
  preview.append(draftLine,pointsGroup,toolPreview,pixelCursor);
  const coordinates=el('div',null,undefined,'machine-toolbar embroidery-coordinates');
  drawingBar.prepend(coordinates);
  const x=input(tr('X (mm)'),design.width/2,'number',coordinates),y=input(tr('Y (mm)'),design.height/2,'number',coordinates);
  x.disabled=y.disabled=!editable;
  const addPoint=(a,b)=>{
    const p=[round(a),round(b)];
    for(const [i,size] of [design.width,design.height].entries())number(p[i],tr('Hoop size'),0,size);
    check(draft.length<pointLimit,tr('Too many points in this block.'));
    check(!draft.length||distance(p,draft.at(-1))>=.1-1e-8,tr('Choose a different point.'));
    draft.push(p);drawDraft();
  };
  iconButton(coordinates,'drill','Add point',()=>addPoint(x.valueAsNumber,y.valueAsNumber),!editable);
  function hoopPoint(event) {
    const matrix=preview.getScreenCTM();
    check(matrix,invalid());
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    return [p.x,p.y];
  }
  const isPixelTool=()=>workspace.tool==='pen'||workspace.tool==='brush';
  const pixelPath=(points,size)=>points.map(([x,y])=>`M${x-size/2} ${y-size/2}h${size}v${size}h-${size}Z`).join('');
  const cellAt=([x,y],size)=>[Math.floor(x/size)*size+size/2,Math.floor(y/size)*size+size/2];
  const fitsCell=([x,y],size)=>x>=size/2&&y>=size/2&&x+size/2<=design.width&&y+size/2<=design.height;
  function footprint(point,size,radius,tip) {
    const [x,y]=cellAt(point,size),cells=[];
    for(let v=-radius;v<=radius;v++)for(let u=-radius;u<=radius;u++) {
      if(tip==='round'&&u*u+v*v>radius*radius||tip==='diamond'&&Math.abs(u)+Math.abs(v)>radius)continue;
      const cell=[x+u*size,y+v*size];
      if(fitsCell(cell,size))cells.push(cell);
    }
    return cells;
  }
  function whole(field,label,min,max) {
    const value=number(field.valueAsNumber,tr(label),min,max);
    check(Number.isInteger(value),tr('Invalid embroidery design'));
    return value;
  }
  function beginPaint(point,pointer) {
    const size=whole(pixelSize,'Pixel size (mm)',1,10),brush=workspace.tool==='brush';
    const radius=brush?Math.floor(whole(brushSize,'Brush diameter (pixels)',1,15)/2):0;
    check(!brush||brushSize.valueAsNumber===2*radius+1,tr('Choose an odd brush diameter.'));
    const density=brush?whole(brushOpacity,'Brush opacity (%)',1,100):100;
    const index=workspace.selected,block=design.blocks[index];
    const reuse=block?.mode==='pixels'&&block.pixelSize===size&&block.color===color.value&&(!brush||block.opacity===density);
    const template=reuse?block:{...settings(),mode:'pixels',pixelSize:size,opacity:density};
    const cells=new Map(template.points?.map(cell=>[cell.join(','),cell]));
    const erase=!brush&&cells.has(cellAt(point,size).join(','));
    return {pointer,size,radius,tip:brush?tip.value:'square',index:reuse?index:undefined,template,cells,erase,changed:new Map()};
  }
  function paint(stroke,point) {
    const {size,radius,tip,cells,erase,changed}=stroke;
    const from=stroke.previous??point,steps=Math.max(1,Math.ceil(distance(from,point)/(size*.4)));
    for(let i=1;i<=steps;i++) {
      const sample=from.map((value,axis)=>value+(point[axis]-value)*i/steps);
      for(const cell of footprint(sample,size,radius,tip)) {
        const key=cell.join(',');
        if(erase?cells.delete(key):!cells.has(key)) {
          if(!erase)cells.set(key,cell);
          changed.set(key,cell);
        }
      }
    }
    stroke.previous=point;
    drawToolPreview(pixelPath([...changed.values()],size),erase?'#b91c1c':stroke.template.color,.2+.45*stroke.template.opacity/100);
  }
  function commitPaint({index,template,cells,changed}) {
    if(!changed.size)return;
    check(cells.size<=pointLimit,tr('Too many points in this block.'));
    const block={...template,points:[...cells.values()]};
    workspace.paintColor=block.color;
    if(index!==undefined)update(index,block.points.length?block:null);
    else save({...design,blocks:[...design.blocks,block]},design.blocks.length);
  }
  function drawToolPreview(path,shade=color.value,alpha=.3,outline=false) {
    toolPreview.setAttribute('d',path);
    toolPreview.setAttribute('fill',outline?'none':shade);
    toolPreview.setAttribute('stroke',outline?shade:'none');
    toolPreview.setAttribute('opacity',alpha);
  }
  function drawPixelCursor(point,stroke) {
    const brush=workspace.tool==='brush',size=stroke?.size??pixelSize.valueAsNumber;
    const diameter=brush?brushSize.valueAsNumber:1;
    const valid=stroke||(size&&pixelSize.validity.valid&&(!brush||diameter&&brushSize.validity.valid));
    const cells=point&&valid?
      footprint(point,size,stroke?.radius??Math.floor(diameter/2),stroke?.tip??(brush?tip.value:'square')):[];
    pixelCursor.setAttribute('d',pixelPath(cells,size));
    preview.classList.toggle('embroidery-custom-cursor',cells.length>0);
  }
  function placeStamp([x,y]) {
    workspace.paintColor=color.value;
    add(stampPoints(workspace.stamp,x,y,stampSize()));
  }
  preview.onclick=guard(event=>{
    if(!editable||isPixelTool())return;
    if(workspace.tool==='draw')addPoint(...hoopPoint(event));
    else if(workspace.tool==='stamp')placeStamp(hoopPoint(event));
    else if(event.target===preview||event.target===reference)choose(undefined);
  });
  let drag,stroke;
  preview.onpointerdown=guard(event=>{
    if(!editable||!isPixelTool()||stroke||event.button!==0)return;
    const point=hoopPoint(event);
    stroke=beginPaint(point,event.pointerId);
    preview.setPointerCapture(event.pointerId);paint(stroke,point);drawPixelCursor(point,stroke);
  });
  preview.onpointermove=guard(event=>{
    const point=hoopPoint(event);
    if(stroke?.pointer===event.pointerId) {
      paint(stroke,point);drawPixelCursor(point,stroke);
    }
    else if(drag?.pointer===event.pointerId)
      selectedOutline.setAttribute('transform',`translate(${point[0]-drag.x} ${point[1]-drag.y})`);
    else if(isPixelTool())drawPixelCursor(point);
    else if(workspace.tool==='stamp') {
      drawToolPreview(`M${stampPoints(workspace.stamp,...point,stampSize()).map(p=>p.join(' ')).join('L')}Z`,
        color.value,.75,true);
    }
  });
  preview.onpointerleave=()=>{if(!stroke){drawToolPreview('');drawPixelCursor();}};
  preview.onpointercancel=()=>{
    stroke=drag=undefined;drawToolPreview('');drawPixelCursor();selectedOutline.removeAttribute('transform');
  };
  preview.onpointerup=guard(event=>{
    if(stroke?.pointer===event.pointerId) {
      const current=stroke;stroke=undefined;
      const point=hoopPoint(event);
      paint(current,point);drawToolPreview('');drawPixelCursor(point);commitPaint(current);
      return;
    }
    if(!drag||drag.pointer!==event.pointerId)return;
    const start=drag;drag=undefined;selectedOutline.removeAttribute('transform');
    const [x,y]=hoopPoint(event),dx=round(x-start.x),dy=round(y-start.y);
    if(dx||dy)transform(dx,dy,0,1);
  });
  function displayGuides() {
    grid.style.display=workspace.grid===false?'none':'';
    travels.style.display=workspace.travel?'':'none';
    gridTool.setAttribute('aria-pressed',String(workspace.grid!==false));
    travelTool.setAttribute('aria-pressed',String(!!workspace.travel));
  }
  function drawPixelGrid() {
    const size=Number(pixelSize.value);
    pixelGrid.style.display=isPixelTool()&&pixelSize.validity.valid&&size?'':'none';
    if(!size||!pixelSize.validity.valid)return;
    pixelPattern.setAttribute('width',size);pixelPattern.setAttribute('height',size);
    pixelLines.setAttribute('d',`M${size} 0H0V${size}`);
    pixelGrid.setAttribute('width',Math.floor(design.width/size)*size);
    pixelGrid.setAttribute('height',Math.floor(design.height/size)*size);
  }
  for(const [field,key] of [[pixelSize,'pixelSize'],[brushSize,'brushSize'],[brushOpacity,'brushOpacity']])
    field.oninput=()=>{
      if(field.validity.valid&&field.value)workspace[key]=field.valueAsNumber;
      drawPixelGrid();drawToolPreview('');drawPixelCursor();
    };
  function setZoom(value) {
    const zoom=workspace.zoom=Math.max(1,Math.min(4,value)),w=design.width/zoom,h=design.height/zoom;
    const block=design.blocks[workspace.selected],box=block?bounds(block.points):null;
    const x=box?box.x+box.w/2:cx,y=box?box.y+box.h/2:cy;
    preview.setAttribute('viewBox',`${Math.max(0,Math.min(design.width-w,x-w/2))} ${Math.max(0,Math.min(design.height-h,y-h/2))} ${w} ${h}`);
  }
  const zoomBy=factor=>setZoom((workspace.zoom??1)*factor);
  function setTool(tool) {
    const block=design.blocks[workspace.selected];
    if(workspace.tool==='select'&&(tool==='pen'||tool==='brush')&&block?.mode==='pixels') {
      pixelSize.value=workspace.pixelSize=block.pixelSize;
      brushOpacity.value=workspace.brushOpacity=block.opacity;
      color.value=workspace.paintColor=block.color;
    }
    workspace.tool=tool;
    for(const [key,control] of toolButtons)control.setAttribute('aria-pressed',String(tool===key));
    preview.classList.toggle('embroidery-select',tool==='select');
    preview.classList.toggle('embroidery-paint',isPixelTool());
    pixelOptions.hidden=!isPixelTool();brushOptions.hidden=tool!=='brush';
    drawingBar.hidden=tool!=='draw';
    help.textContent=tr({
      select:'Select a block in the hoop or in the list. Drag it to move it.',
      draw:'Click points in the hoop, or enter coordinates. Finish the stitch block or start from a motif.',
      pen:'Click or drag on the grid to add pixels. Start on a filled pixel in the current block to erase.',
      brush:'Drag to paint several pixels. Opacity controls stitch density, not thread transparency.',
      stamp:'Choose a motif and size, then click inside the hoop to place the stamp.'
    }[tool]);
    drawPixelGrid();drawToolPreview('');drawPixelCursor();
    drawDraft();
  }
  function drawDraft() {
    draftLine.style.display=pointsGroup.style.display=workspace.tool==='draw'?'':'none';
    draftLine.setAttribute('points',draft.map(p=>p.join(',')).join(' '));
    pointsGroup.replaceChildren(...draft.map(([cx,cy])=>svgElement('circle',{cx,cy,r:.65})));
    finish.disabled=!editable||draft.length<(settings().mode==='fill'?3:2);
    clear.disabled=removePoint.disabled=!editable||!draft.length;
  }
  displayGuides();setZoom(workspace.zoom??1);setTool(editable?workspace.tool??'draw':'select');

  function openStamps() {
    const dialog=el('dialog',null,view,'catalog-options embroidery-stamp-dialog');
    dialog.setAttribute('aria-label',tr('Visual components'));
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    const header=el('div',null,dialog,'embroidery-stamp-header');
    el('h3',tr('Visual components'),header);
    button(tr('Close'),()=>dialog.close(),header);
    const size=input(tr('Stamp size (mm)'),stampSize(),'number',dialog);
    size.min=2;size.max=maxStampSize;size.step=.1;
    const components=el('div',null,dialog,'embroidery-components');
    for(const [key,label] of componentsList) {
      const tile=button(tr(label),()=>{
        if(!size.reportValidity())return;
        workspace.stampSize=number(size.valueAsNumber,tr('Stamp size (mm)'),2,maxStampSize);
        workspace.stamp=key;
        setTool('stamp');
        dialog.close();
      },components);
      tile.setAttribute('aria-pressed',String(workspace.stamp===key));
      const art=svgElement('svg',{viewBox:'-.5 -.5 1 1','aria-hidden':'true'});
      art.append(svgElement('polygon',{points:motifShapes[key].map(p=>p.join(',')).join(' '),'stroke-width':.025}));
      tile.prepend(art);
    }
    size.required=true;
    dialog.showModal();
  }
  el('h3',tr('Stitch blocks'),layerPanel);
  if(!design.blocks.length)note(tr('Stitch blocks appear here as you create them.'),false,layerPanel);
  const blocks=el('ol',null,layerPanel,'machine-blocks embroidery-layers');
  const inspector=el('div',null,layerPanel,'embroidery-inspector');
  const update=(index,replacement,offset=0)=>{
    const next=design.blocks.slice();
    next.splice(index,1);
    if(replacement)next.splice(index+offset,0,replacement);
    save({...design,blocks:next},replacement?index+offset:null);
  };
  const toggles=design.blocks.map((block,index)=>{
    const item=el('li',null,blocks);
    const label=`${index+1}. ${blockMode(block.mode)}`;
    const toggle=button(label,()=>{setTool('select');choose(index);},item);
    const chip=el('span',null,undefined,'fabric-dot');chip.style.background=block.color;toggle.prepend(chip);
    const path=svgElement('path',{d:outline(block),...(block.mode==='pixels'?{fill:'transparent'}:{})});
    hitAreas.append(path);
    path.onpointerdown=guard(event=>{
      if(workspace.tool!=='select'||event.button!==0)return;
      choose(index);
      if(editable) {
        const [x,y]=hoopPoint(event);
        path.setPointerCapture(event.pointerId);
        drag={pointer:event.pointerId,x,y};
      }
    });
    iconButton(item,'eraser','Remove',()=>update(index),!editable);
    return toggle;
  });
  function outline(block) {
    if(block.mode==='pixels')return pixelPath(block.points,block.pixelSize);
    return `M${block.points.map(p=>p.join(' ')).join('L')}${block.mode==='fill'?'Z':''}`;
  }
  function transform(dx,dy,degrees,scale) {
    const index=workspace.selected,block=design.blocks[index],box=bounds(block.points);
    if(block.mode==='pixels') {
      const size=block.pixelSize;
      dx=Math.round(dx/size)*size;dy=Math.round(dy/size)*size;
      if(dx||dy)update(index,{...block,points:block.points.map(([x,y])=>[x+dx,y+dy])});
      return;
    }
    const x=box.x+box.w/2,y=box.y+box.h/2,a=degrees*Math.PI/180;
    const cos=Math.cos(a)*scale,sin=Math.sin(a)*scale;
    update(index,{...block,points:block.points.map(([u,v])=>
      [round(x+dx+(u-x)*cos-(v-y)*sin),round(y+dy+(u-x)*sin+(v-y)*cos)])});
  }
  function choose(index) {
    const block=design.blocks[index];
    workspace.selected=block?index:undefined;
    selectedOutline.setAttribute('d',block?outline(block):'');
    toggles.forEach((toggle,i)=>toggle.setAttribute('aria-pressed',String(i===index)));
    inspector.replaceChildren();
    if(!block)return;
    const properties=el('div',null,inspector,'form-stack');
    const pixels=block.mode==='pixels';
    const kind=select(tr('Stitch type'),pixels?{pixels:blockMode('pixels')}:modes,block.mode,null,properties);
    const shade=el('input',null,el('label',tr('Color'),properties));shade.type='color';shade.value=block.color;
    const pitch=input(tr('Stitch length (mm)'),block.step,'number',properties);
    const row=input(tr('Row spacing (mm)'),block.spacing,'number',properties);
    const w=input(tr('Satin width (mm)'),block.satinWidth,'number',properties);
    for(const field of [kind,shade,pitch,row,w])field.disabled=!editable;
    if(pixels){kind.disabled=true;w.parentElement.hidden=true;}
    const order=el('div',null,inspector,'embroidery-tools');
    iconButton(order,'apply','Update stitch block',()=>update(index,{...block,mode:kind.value,color:shade.value,step:pitch.valueAsNumber,
      spacing:row.valueAsNumber,satinWidth:w.valueAsNumber}),!editable);
    iconButton(order,'moveUp','Move up',()=>update(index,block,-1),!editable||!index);
    iconButton(order,'moveDown','Move down',()=>update(index,block,1),!editable||index===design.blocks.length-1);
    iconButton(order,'save-project-as','Duplicate stitch block',()=>save({...design,blocks:[...design.blocks,block]},design.blocks.length),!editable);
    const transforms=el('div',null,inspector,'form-stack');
    const dx=input(tr('Move X (mm)'),0,'number',transforms),dy=input(tr('Move Y (mm)'),0,'number',transforms);
    const rotation=input(tr('Rotation (°)'),0,'number',transforms),scale=input(tr('Scale (%)'),100,'number',transforms);
    for(const field of [dx,dy,rotation,scale])field.disabled=!editable;
    if(pixels){rotation.parentElement.hidden=scale.parentElement.hidden=true;}
    iconButton(el('div',null,transforms,'embroidery-tools'),'rotate','Transform stitch block',()=>transform(
      number(dx.valueAsNumber,tr('Move X (mm)'),-400,400),number(dy.valueAsNumber,tr('Move Y (mm)'),-400,400),
      number(rotation.valueAsNumber,tr('Rotation (°)'),-360,360),number(scale.valueAsNumber,tr('Scale (%)'),1,400)/100),!editable);
  }
  choose(workspace.selected);
  note(tr('Choose a stitch preset for the next block or visual component.'),false,stitchPanel);
  const library=el('div',null,stitchPanel,'machine-stitch-library');
  library.setAttribute('role','group');library.setAttribute('aria-label',tr('Embroidery stitch library'));
  const presets=stitchPresets.map(([label,modeKey,length,row,width])=>{
    const preset={mode:modeKey,step:length,spacing:row,satinWidth:width};
    const card=button('',()=>{
      workspace.stitchPreset=preset;
      drawDraft();markPresets();
    },library);
    card.className='machine-stitch-card';card.disabled=!editable;
    card.append(stitchSample(preset));
    el('strong',tr(label),card);
    el('small',modes[modeKey],card);
    return {card,preset,label};
  });
  function markPresets() {
    const current=settings();
    for(const {card,preset,label} of presets) {
      const active=Object.keys(preset).every(key=>current[key]===preset[key]);
      card.setAttribute('aria-pressed',String(active));
      if(active)activeStitch.textContent=tr(label);
    }
  }
  markPresets();
  const borderPanel=el('div',null,libraries,'embroidery-stitch-panel embroidery-border-panel');
  el('h3',tr('Decorative borders'),borderPanel);
  note(tr('Choose a border to insert it in the center of the hoop using the current thread color.'),false,borderPanel);
  const borderOptions=el('div',null,borderPanel,'machine-toolbar');
  const maximumLength=Math.floor(design.width*10)/10,maximumHeight=Math.floor(design.height*10)/10;
  const length=input(tr('Border length (mm)'),Math.min(maximumLength,workspace.borderSize?.length??Math.round(design.width*.7)),'number',borderOptions);
  const heightField=input(tr('Border height (mm)'),Math.min(maximumHeight,workspace.borderSize?.height??10),'number',borderOptions);
  const repeats=input(tr('Repeats'),workspace.borderSize?.repeats??6,'number',borderOptions);
  for(const [field,min,max] of [[length,5,maximumLength],[heightField,1,maximumHeight],[repeats,1,20]]) {
    field.min=min;field.max=max;field.disabled=!editable;
  }
  length.step=heightField.step=.1;
  const borders=el('div',null,borderPanel,'machine-stitch-library embroidery-border-library');
  borders.setAttribute('role','group');borders.setAttribute('aria-label',tr('Decorative borders'));
  for(const [label,patterns] of [...borderPatterns.map(([label,pattern])=>[label,[pattern]]),...parallelBorders]) {
    const border={mode:'running',step:label==='Three-step zigzag'?1.5:2.5,spacing:.5,satinWidth:3};
    const card=button('',()=>{
      const count=number(repeats.valueAsNumber,tr('Repeats'),1,20);
      check(Number.isInteger(count),tr('Enter a whole number of repeats.'));
      const size={repeats:count,length:number(length.valueAsNumber,tr('Border length (mm)'),5,maximumLength),
        height:number(heightField.valueAsNumber,tr('Border height (mm)'),1,maximumHeight)};
      const blocks=patterns.map(pattern=>({...border,color:color.value,points:borderPoints(pattern,{cx,cy,...size})}));
      workspace.borderSize=size;
      save({...design,blocks:[...design.blocks,...blocks]},design.blocks.length);
    },borders);
    card.className='machine-stitch-card';card.disabled=!editable;
    card.append(stitchSample(border,patterns.map(pattern=>borderPoints(pattern,{cx:36,cy:20,length:64,height:10,repeats:6}))));
    el('strong',tr(label),card);
  }
  for(const [gallery,key] of [[library,'presetScroll'],[borders,'borderScroll']]) {
    gallery.scrollTop=workspace[key]??0;
    gallery.onscroll=()=>{if(gallery.isConnected&&gallery.scrollHeight>gallery.clientHeight)workspace[key]=gallery.scrollTop;};
  }
  const photoActions=el('div',null,guidesPanel,'embroidery-tools');
  if(editable)iconUpload(photoActions,'open-project','Load reference photo','image/png,image/jpeg,image/webp',async file=>{
    const image=await thumbnail(file);
    check(preview.isConnected,invalid());
    workspace.reference=image;reference.setAttribute('href',image);removePhoto.disabled=false;
  });
  const removePhoto=iconButton(photoActions,'eraser','Remove reference photo',()=>{
    delete workspace.reference;reference.removeAttribute('href');removePhoto.disabled=true;
  },!editable||!workspace.reference);
  const opacity=input(tr('Reference opacity'),workspace.opacity??.45,'range',guidesPanel);
  opacity.min=0;opacity.max=1;opacity.step=.05;opacity.value=workspace.opacity??.45;
  opacity.oninput=()=>{workspace.opacity=opacity.valueAsNumber;reference.setAttribute('opacity',workspace.opacity);};
  const threads=threadOrder(commands);
  const stitches=commands.filter(c=>c.kind==='stitch').length;
  const playback=el('div',null,stage,'embroidery-playback');
  const sequence=input(tr('Stitch sequence'),commands.length,'range',playback);
  sequence.min=0;sequence.max=commands.length;sequence.step=1;sequence.value=commands.length;sequence.disabled=!commands.length;
  sequence.oninput=()=>drawSequence(sequence.valueAsNumber);
  el('small',tr('{0} stitches · {1} thread blocks',stitches,threads.length),playback);
  const exports=el('div',null,output,'embroidery-file-actions');
  const exportButton=(key,label,action,disabled)=>{
    const control=iconButton(exports,key,label,action,disabled);
    control.classList.add('embroidery-text-button');
  };
  exportButton('stitch','Export Tajima DST',()=>download('embroidery.dst',exportDst(design)),!canExport||!stitches);
  exportButton('save-project-as','Export embroidery design JSON',()=>download('embroidery-design.json',
    JSON.stringify({format:'patternstudio-embroidery',version:1,design},null,2)),!canExport);
  exportButton('save-project','Export thread order CSV',()=>download('embroidery-threads.csv',
    `Order,Color\r\n${threads.map((shade,i)=>`${i+1},${shade}`).join('\r\n')}\r\n`),!canExport||!stitches);
  note(tr('DST stores stitches and color changes, not actual thread colors. Confirm DST support and hoop position on the machine. Check trims, stabilizer and tension on a fabric sample.'),true,output);
}
