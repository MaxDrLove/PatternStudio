import {tr,localized} from './i18n.js';
import {check,number,units} from './library.js';
import {add,sub,mul,distance,point,command,endKey,end,ellipse,validatePieces,pencilOutline,shapeLine,constrain,edges,bounds} from './geometry.js';
import {cutSpec} from './cutting.js';
import {notchPoints,variablesFor} from './formula.js';
import {svgElement,pathData} from './exchange.js';
import {el,input,lengthInput,select,button,upload,note,guard,iconLabel} from './controls.js';
import {thumbnail,validateImage} from './media.js';

const roles=localized(()=>({fabric:[tr('Shell'),'#1e293b'],lining:[tr('Lining'),'#0284c7'],interfacing:[tr('Interfacing'),'#7c3aed']}));
const corners=localized(()=>({miter:tr('Miter'),bevel:tr('Bevel'),square:tr('Square'),prong:tr('Prong'),mirror:tr('Folded return')}));

export function foldout(title,parent) {
  const box=el('details',null,parent,'tool-group');
  box.open=true;
  el('summary',title,box);
  return el('div',null,box,'form-stack');
}

export function validateTrace(root) {
  const trace=root.studio.trace;
  if(!trace)return;
  validateImage(root.reference_image);
  point(root.reference_position);
  number(root.reference_millimeters_per_pixel,tr('Scale'),.00001,1000);
  number(root.reference_opacity,tr('Opacity'),0,1);
  number(trace.width,tr('Reference width'),1,4096);
  number(trace.height,tr('Reference height'),1,4096);
}

function reference(root,svg,change) {
  const form=foldout(tr('Reference layer'));
  upload(tr('Background image'),'.bmp,.jpg,.jpeg,.png,.svg,.tif,.tiff,.webp',async file=>{
    const data=await thumbnail(file,4096),image=new Image();
    image.src=data;await image.decode();
    check(form.isConnected,tr('Project changed. Select the image again.'));
    const box=svg.viewBox.baseVal;
    check(box.width>0,tr('Display a piece before calibrating the background'));
    change((s,doc)=>{
      s.trace={width:image.width,height:image.height};
      doc.reference_image=data;
      doc.reference_position=[box.x,box.y];
      doc.reference_millimeters_per_pixel=box.width/image.width;
      doc.reference_opacity=.35;
      doc.reference_locked=false;
    });
  },form);
  const trace=root.studio.trace;
  if(!trace)return;
  const [x,y]=root.reference_position,k=root.reference_millimeters_per_pixel;
  const w=trace.width*k,h=trace.height*k;
  const image=svgElement('image',{href:root.reference_image,x,y,width:w,height:h,
    'pointer-events':'none',opacity:root.reference_opacity});
  svg.prepend(image);
  const box=svg.viewBox.baseVal,left=Math.min(box.x,x),top=Math.min(box.y,y);
  svg.setAttribute('viewBox',[left,top,Math.max(box.x+box.width,x+w)-left,Math.max(box.y+box.height,y+h)-top].join(' '));
  const opacity=input(tr('Opacity'),root.reference_opacity,'number',form);
  opacity.min=0;opacity.max=1;opacity.step=.05;
  opacity.oninput=()=>image.setAttribute('opacity',opacity.value);
  const lock=input(tr('Lock position'),root.reference_locked,'checkbox',form);
  const px=lengthInput(tr('X origin'),x,root.unit,form),py=lengthInput(tr('Y origin'),y,root.unit,form);
  const scale=input(tr('mm per pixel'),k,'number',form);
  for(const field of [px.node,py.node,scale])field.disabled=root.reference_locked;
  button(tr('Apply to background'),()=>change((_,doc)=>{
    if(!root.reference_locked) {
      doc.reference_position=point([px.mm,py.mm]);
      doc.reference_millimeters_per_pixel=scale.valueAsNumber;
    }
    doc.reference_locked=lock.checked;doc.reference_opacity=opacity.valueAsNumber;
  }),form);
  const known=lengthInput(tr('Known distance'),100,root.unit,form);
  note(tr('Calibration: click two points on the image. Only the first TIFF page is used.'),false,form);
  button(tr('Remove background'),()=>change((s,doc)=>{delete s.trace;doc.reference_image='';}),form).disabled=root.reference_locked;
  return (a,b)=>{
    check(!root.reference_locked,tr('Unlock the background to calibrate it'));
    check([a,b].every(([u,v])=>u>=x&&u<=x+w&&v>=y&&v<=y+h)&&distance(a,b)>0,
      tr('Choose two different points on the background'));
    const factor=number(known.mm,'Distance',.001)/distance(a,b);
    change((_,doc)=>{
      doc.reference_millimeters_per_pixel=k*factor;
      doc.reference_position=sub(a,mul(sub(a,[x,y]),factor));
    });
  };
}

let lastTool='select',snapStep=5;
function pointerTools(root,svg,p,modify,create,calibrate,start,redraw,rememberViewport) {
  const tools=foldout(tr('Drawing and snapping'));
  const choices={select:tr('Select'),move:tr('Move piece'),nodes:tr('Move a node'),curve:tr('Shape a curve'),
    pencil:tr('Pencil'),measure:tr('Ruler'),polygon:tr('Draw a piece'),rectangle:tr('Rectangle'),pan:tr('Pan view'),
    grain:tr('Grainline'),fold:tr('Fold'),stitch:tr('Stitching'),cut:tr('Cut'),construction:tr('Construction line'),drill:tr('Drill point'),
    dart:tr('Dart'),pleat:tr('Pleat'),...(calibrate?{calibrate:tr('Calibrate background')}:{})};
  const initial=Object.hasOwn(choices,start)?start:Object.hasOwn(choices,lastTool)?lastTool:'select';
  const tool=select(tr('2D tool'),choices,initial,null,tools);
  const toolbar=el('div',null,undefined,'cad-toolbar');
  tools.closest('aside').querySelector('h2').after(toolbar);
  const buttons=new Map();
  const toolGroups={edit:[tr('Select and edit'),['select','move','nodes','curve']],
    draw:[tr('Draw'),['pencil','polygon','rectangle']],view:[tr('Measure and view'),['measure','pan']]};
  const homes={},groupBoxes={};
  for(const [group,[label,keys]] of Object.entries(toolGroups)) {
    const box=el('div',null,toolbar,'cad-tool-group');
    box.setAttribute('role','group');box.setAttribute('aria-label',label);
    el('span',label,box,'cad-group-label');
    const row=el('div',null,box,'cad-tool-row');
    for(const key of keys)homes[key]=row;
    groupBoxes[group]=box;
  }
  const marks=foldout(tr('Marking tools'),toolbar.parentElement);
  toolbar.after(marks.parentElement);
  const markingBar=el('div',null,marks,'cad-toolbar');
  for(const key of Object.keys(choices)) {
    const btn=button('',()=>{tool.value=key;reset();},homes[key]??markingBar);
    iconLabel(btn,({cut:'Cutting',calibrate:'measure'})[key]??key,choices[key]);
    btn.title=choices[key];buttons.set(key,btn);
  }
  const hint=el('p','',toolbar,'cad-hint');
  hint.setAttribute('role','status');
  const viewTools=el('div',null,groupBoxes.view,'cad-toolbar cad-view-tools');
  for(const [key,label,factor] of [['zoomIn',tr('Zoom in'),.8],['zoomOut',tr('Zoom out'),1.25],['fitView',tr('Fit all'),0]]) {
    const btn=button('',()=>zoom(factor),viewTools);
    iconLabel(btn,key,label);
    btn.disabled=!svg.hasAttribute('viewBox');
  }
  buttons.get('pan').disabled=!svg.hasAttribute('viewBox');
  if(start===initial&&initial!=='select') {
    tools.parentElement.open=true;
    requestAnimationFrame(()=>tool.focus());
  }
  const grid=lengthInput(tr('Snap step · 0 = off'),snapStep,root.unit,tools);
  const rectangleSize=el('fieldset',null,tools);
  el('legend',tr('Exact rectangle size (optional)'),rectangleSize);
  const width=lengthInput(tr('Width'),0,root.unit,rectangleSize);
  const height=lengthInput(tr('Height'),0,root.unit,rectangleSize);
  grid.node.onchange=guard(()=>{snapStep=number(grid.mm,tr('Step'),0,1000);});
  note(tr('Click two points for a line or three for a dart or pleat. Hold Alt to bypass snapping.'),false,tools);
  const overlay=svgElement('g',{'data-tools':'','pointer-events':'none'});svg.append(overlay);
  const pts=[];
  let drag,ruler;
  const scale=()=>svg.getScreenCTM().a;
  const piecePath=id=>[...svg.querySelectorAll('path[data-piece]')].find(path=>path.dataset.piece===id);
  const originalBox=svg.getAttribute('viewBox');
  let customBox;
  const finish=button(tr('Close outline'),()=>{
    check(pts.length>=3,tr('At least three points are required'));
    create([command('M',pts[0]),...pts.slice(1).map(q=>command('L',q)),command('Z')]);
  },tools);
  const coordinate=(e,snap=true)=>{
    const {x,y}=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const step=number(grid.mm,tr('Step'),0,1000);
    return point(!snap||!step||e.altKey||tool.value==='calibrate'?[x,y]:[x,y].map(v=>Math.round(v/step)*step));
  };
  const box=()=>{const {x,y,width,height}=svg.viewBox.baseVal;return [x,y,width,height];};
  const showBox=next=>{svg.setAttribute('viewBox',next.join(' '));rememberViewport?.();};
  const rectangle=([a,b],[u,v])=>[Math.min(a,u),Math.min(b,v),Math.abs(u-a),Math.abs(v-b)];
  function zoom(factor) {
    restore();
    if(!factor)customBox=undefined;
    else {
      const [x,y,w,h]=box(),baseWidth=Number(originalBox.split(/\s+/)[2]);
      const width=Math.min(baseWidth*8,Math.max(baseWidth/20,w*factor));
      const height=h*width/w;
      customBox=[x+(w-width)/2,y+(h-height)/2,width,height];
    }
    frame();
    if(ruler)measure();
    redraw();
  }
  function handles(item) {
    overlay.replaceChildren();
    if(!piecePath(item.id))return;
    const r=6/scale();
    const tangent=(a,b)=>overlay.append(svgElement('polyline',{points:[a,b].map(q=>add(q,item.position)).join(' '),
      stroke:'#db7819','stroke-width':r/4,fill:'none','data-tangent':''}));
    const anchors=[];
    for(const [index,c] of item.commands.entries()) {
      if(c.type==='Z')continue;
      const previous=index?end(item.commands[index-1]):null;
      if(c.type==='C'||c.type==='Q') {
        tangent(previous,c.p1);tangent(end(c),c.type==='Q'?c.p1:c.p2);
      } else if(c.type==='L'&&tool.value==='curve') {
        const [x,y]=add(mul(add(previous,c.p1),.5),item.position);
        anchors.push(svgElement('rect',{x:x-r,y:y-r,width:2*r,height:2*r,transform:`rotate(45 ${x} ${y})`,
          fill:'#0d9488',stroke:'white',cursor:'move','pointer-events':'all','data-index':index,'data-handle':'bend'}));
      }
      for(const key of ['p1','p2','p3'].slice(0,c.type==='C'?3:c.type==='Q'?2:1)) {
        const [cx,cy]=add(c[key],item.position);
        const node=svgElement('circle',{cx,cy,r,fill:key===endKey(c)?'#1d4ed8':'#ea7908',
          stroke:'white','stroke-width':r/4,'pointer-events':'all',cursor:'move','data-index':index,'data-handle':key});
        if(key===endKey(c))anchors.push(node);else overlay.append(node);
      }
    }
    overlay.append(...anchors);
  }
  function measure() {
    if(!ruler)return;
    const [a,b]=ruler,mm=distance(a,b),px=1/scale(),ink='#a34707';
    overlay.replaceChildren();
    if(!mm)return;
    const axis=mul(sub(b,a),px/mm),normal=[-axis[1],axis[0]];
    const arrow=(q,sign)=>[add(q,add(mul(axis,sign*8),mul(normal,4))),q,add(q,sub(mul(axis,sign*8),mul(normal,4)))];
    for(const points of [[a,b],arrow(a,1),arrow(b,-1)])overlay.append(svgElement('polyline',{
      points:points.join(' '),stroke:ink,'stroke-width':2*px,fill:'none'}));
    const [x,y]=mul(add(a,b),.5);
    const value=`${+(mm/(10*units[root.unit])).toFixed(3)} ${tr(root.unit)}`;
    overlay.append(svgElement('text',{x,y:y-10*px,'text-anchor':'middle','font-size':14*px,'font-weight':600,
      'paint-order':'stroke',stroke:'white','stroke-width':4*px,fill:ink,'data-ruler':''},value));
    hint.textContent=`${tr('Distance')}: ${value}`;
  }
  function restore() {
    if(!drag)return;
    const {path,item,id}=drag;
    drag=null;
    if(path) {
      path.setAttribute('d',pathData(item));
      path.parentElement.setAttribute('transform',`translate(${item.position.join(' ')})`);
    }
    svg.classList.remove('editing-contour','dragging-view');
    if(svg.hasPointerCapture(id))svg.releasePointerCapture(id);
  }
  function reset() {
    restore();ruler=null;
    if(!svg.isConnected)return;
    const previous=lastTool;
    if(['nodes','curve'].includes(previous)&&!customBox&&svg.hasAttribute('viewBox'))
      customBox=box();
    const kind=lastTool=tool.value;
    for(const [key,btn] of buttons) {
      btn.classList.toggle('active',key===kind);btn.setAttribute('aria-pressed',key===kind);
    }
    hint.textContent=({nodes:tr('Drag a blue node or an orange handle.'),
      move:tr('Drag a piece. Hold Alt to bypass snapping.'),
      curve:tr('Drag a diamond to bend a straight segment, or adjust the orange handles.'),
      pencil:tr('Draw the outline in one stroke. Release to close it.'),
      measure:tr('Drag to measure. Hold Alt to bypass snapping.'),
      pan:tr('Drag to move the view without moving the pattern.'),
      rectangle:tr('Click two opposite corners. Hold Alt to bypass snapping.'),
      polygon:tr('Click the corners, then close the outline.')})[kind]??'';
    hint.hidden=!hint.textContent;
    pts.length=0;overlay.replaceChildren();
    finish.hidden=kind!=='polygon';
    if(['polygon','rectangle'].includes(kind))tools.parentElement.open=true;
    svg.style.touchAction=kind==='select'?'auto':'none';
    svg.classList.toggle('drawing-tool',kind!=='select');
    svg.classList.toggle('moving-piece',kind==='move');
    svg.classList.toggle('panning-view',kind==='pan');
    frame();
    clearPending?.();
    redraw();
  }
  function frame() {
    if(customBox)showBox(customBox);
    else if(originalBox)svg.setAttribute('viewBox',originalBox);
    const kind=tool.value;
    if(['nodes','curve'].includes(kind)&&piecePath(p.id)) {
      const {x,y,width,height}=svg.viewBox.baseVal;
      let left=x,top=y,right=x+width,bottom=y+height;
      if(!customBox)for(const c of p.commands)for(const control of c.type==='C'?[c.p1,c.p2]:c.type==='Q'?[c.p1]:[]) {
        const [u,v]=add(control,p.position);
        left=Math.min(left,u-25);top=Math.min(top,v-25);
        right=Math.max(right,u+25);bottom=Math.max(bottom,v+25);
      }
      svg.setAttribute('viewBox',[left,top,right-left,bottom-top].join(' '));
      handles(p);
    }
    rememberViewport?.();
  }
  function preview(e) {
    const {kind,item,path,pos,index,key}=drag;
    if(kind==='pan'&&originalBox) {
      const [x,y,w,h]=drag.box;
      const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(drag.inverse);
      drag.next=[x+pos.x-q.x,y+pos.y-q.y,w,h];
      showBox(drag.next);return;
    }
    const q=coordinate(e,kind!=='pencil');
    if(kind==='measure') {
      ruler=[pos,q];measure();
    } else if(kind==='pencil') {
      if(distance(q,pts.at(-1))*scale()<1.5)return;
      check(pts.length<8192,tr('Stroke too complex. Draw a simpler outline.'));
      pts.push(q);overlay.firstChild.setAttribute('points',pts.join(' '));
    } else if(kind==='move') {
      drag.next=add(item.position,sub(q,pos));
      path.parentElement.setAttribute('transform',`translate(${drag.next.join(' ')})`);
    } else {
      const next=structuredClone(item),local=sub(q,item.position);
      if(key==='bend')shapeLine(next.commands,index,local);
      else next.commands[index][key]=local;
      constrain(next,root.studio.design?.constraints?.[item.id]??[]);
      drag.next=next.commands;
      path.setAttribute('d',pathData(next));handles(next);
    }
  }
  svg.onpointerdown=guard(e=>{
    const kind=tool.value;
    if(drag||!e.isPrimary||e.button!==0||!['move','curve','nodes','measure','pencil','pan'].includes(kind))return;
    if(kind==='pan') {
      const inverse=svg.getScreenCTM().inverse();
      svg.setPointerCapture(e.pointerId);
      drag={kind,id:e.pointerId,x:e.clientX,y:e.clientY,box:box(),inverse,
        pos:new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse)};
      svg.classList.add('dragging-view');return;
    }
    const path=kind==='move'?e.target.closest('[data-layer]')?.querySelector('path[data-piece]'):
      ['nodes','curve'].includes(kind)?piecePath(p.id):null;
    const {handle:key,index}=e.target.dataset;
    if((kind==='move'&&!path)||(['nodes','curve'].includes(kind)&&(!path||!key)))return;
    const item=root.pieces.find(row=>row.id===path?.dataset.piece);
    const pos=coordinate(e,kind!=='pencil');
    svg.setPointerCapture(e.pointerId);
    drag={kind,path,item,pos,id:e.pointerId,key,index:Number(index),x:e.clientX,y:e.clientY};
    if(path)svg.classList.add('editing-contour');
    if(kind==='pencil') {
      pts.push(pos);
      overlay.append(svgElement('polyline',{points:pos.join(' '),fill:'none',stroke:'#1d4ed8','stroke-width':2/scale()}));
    }
  });
  svg.onpointermove=guard(e=>{
    if(!drag&&tool.value==='rectangle'&&pts.length) {
      const [x,y,width,height]=rectangle(pts[0],coordinate(e));
      overlay.querySelector('rect')?.remove();
      overlay.append(svgElement('rect',{x,y,width,height,fill:'#0d948822',stroke:'#0f766e',
        'vector-effect':'non-scaling-stroke','stroke-dasharray':'5 3'}));
      return;
    }
    if(drag?.id!==e.pointerId)return;
    try {preview(e);} catch(error){reset();throw error;}
  });
  svg.onpointerup=guard(e=>{
    if(drag?.id!==e.pointerId)return;
    const current=drag;
    const clicked=Math.hypot(e.clientX-current.x,e.clientY-current.y)<2;
    try {
      if(clicked&&current.kind!=='pencil')return;
      preview(e);
      if(current.kind==='measure')return;
      if(current.kind==='pan') {customBox=current.next;rememberViewport?.();return;}
      if(current.kind==='pencil')create(pencilOutline(pts,2/scale()));
      else modify(item=>{
        if(current.kind==='move')item.position=current.next;
        else item.commands=current.next;
      },current.item.id);
    } finally {
      if(current.kind==='measure'&&!clicked)restore();else reset();
    }
  });
  svg.onpointercancel=svg.onlostpointercapture=e=>{if(drag?.id===e.pointerId)reset();};
  tool.onchange=guard(reset);
  let clearPending;
  reset();
  const cancel=button(tr('Cancel drawing'),reset,tools);
  clearPending=()=>{cancel.textContent=tr(pts.length?'Cancel drawing':'Clear pending points');};
  clearPending();
  svg.addEventListener('click',guard(e=>{
    const kind=tool.value;
    if(['select','nodes','curve'].includes(kind))return;
    e.stopImmediatePropagation();
    if(['pencil','measure','move','pan'].includes(kind))return;
    const q=coordinate(e);
    if(kind==='rectangle'&&pts.length===0&&width.mm>0&&height.mm>0) {
      check(Number.isFinite(width.mm)&&Number.isFinite(height.mm),tr('Invalid rectangle size'));
      const [x,y]=q,right=x+width.mm,bottom=y+height.mm;
      reset();
      return create([command('M',[x,y]),command('L',[right,y]),command('L',[right,bottom]),
        command('L',[x,bottom]),command('Z')],false,tr('Rectangle'));
    }
    if(kind==='rectangle'&&pts.length) {
      const [x,y,width,height]=rectangle(pts[0],q);
      reset();
      check(width>0&&height>0,tr('The rectangle needs a nonzero width and height.'));
      const right=x+width,bottom=y+height;
      return create([command('M',[x,y]),command('L',[right,y]),command('L',[right,bottom]),
        command('L',[x,bottom]),command('Z')],false,tr('Rectangle'));
    }
    pts.push(q);
    clearPending?.();
    const radius=4/svg.getScreenCTM().a;
    overlay.append(svgElement('circle',{cx:q[0],cy:q[1],r:radius,fill:'#1d4ed8'}));
    if(pts.length>1)overlay.append(svgElement('polyline',{points:pts.slice(-2).join(' '),stroke:'#1d4ed8','stroke-width':radius/2}));
    if(['polygon','rectangle'].includes(kind))return;
    const count=kind==='drill'?1:['dart','pleat'].includes(kind)?3:2;
    if(pts.length!==count)return;
    const points=pts.map(pt=>sub(pt,p.position)),copy=[...pts];reset();
    if(kind==='calibrate')return calibrate(...copy);
    modify((item,state)=>{
      if(kind==='grain')[item.grain_start,item.grain_end]=points;
      else if(kind==='drill') {
        const [x,y]=points[0];
        state.markings.push({piece:p.id,kind,points:[[x-2,y],[x+2,y],[x,y],[x,y-2],[x,y+2]]});
      } else state.markings.push({piece:p.id,kind,points});
    });
  }),true);
  const rx=lengthInput(tr('X radius'),80,root.unit,tools),ry=lengthInput(tr('Y radius'),50,root.unit,tools);
  button(tr('Create ellipse'),()=>create(ellipse(0,0,rx.mm,ry.mm)),tools);
  return measure;
}

export function cadTools(root,svg,p,{change,create,modify,model,start,redraw,rememberViewport}) {
  const calibrate=reference(root,svg,change);
  const refresh=pointerTools(root,svg,p,modify,create,calibrate,start,redraw,rememberViewport);
  const group=foldout(tr('Seam, hem, grain and fabric'));
  const edgeNames=Object.fromEntries(p.commands.slice(1).map((_,i)=>[i,`Segment ${i+1}`]));
  const edge=select(tr('Cutting edge'),Object.fromEntries(Object.keys(edgeNames).map(key=>[key,tr('Segment {0}',Number(key)+1)]).concat([['all',tr('All edges')]])),'0',null,group);
  const margin=lengthInput(tr('Value'),p.seams[0]?.millimeters??0,root.unit,group);
  const style=select(tr('Start corner'),corners,p.seams[0]?.corner??'miter',null,group);
  if(root.studio.markings.some(m=>m.piece===p.id&&m.boundary))
    note(tr('The imported cutting line is fixed. Applying an allowance replaces it for the entire piece. Start with All edges.'),true,group);
  edge.onchange=()=>{
    if(edge.value==='all')return;
    margin.mm=p.seams[edge.value]?.millimeters??0;style.value=p.seams[edge.value]?.corner??'miter';
  };
  button(tr('Apply allowance'),()=>modify((item,state)=>{
    const millimeters=number(margin.mm,tr('Seam allowance'),0,1000);
    state.markings=state.markings.filter(m=>m.piece!==item.id||!m.boundary);
    item.seams=item.commands.slice(1).map((_,i)=>edge.value==='all'||+edge.value===i?
      {millimeters,corner:style.value}:item.seams[i]??{millimeters:0,corner:'miter'});
  }),group);
  const grain=select(tr('Grain direction'),{1:tr('One way'),2:tr('Two ways'),4:tr('Four ways')},String(p.grain_ways??2),null,group);
  const role=select(tr('Fabric role'),Object.fromEntries(Object.entries(roles).map(([id,[name]])=>[id,name])),
    Object.hasOwn(roles,p.layer)?p.layer:'fabric',null,group);
  button(tr('Assign fabric and direction'),()=>modify((item,_,doc)=>{
    const [name,color]=roles[role.value];
    if(!doc.layers.some(l=>l.id===role.value))doc.layers.push({id:role.value,name,color,visible:true});
    item.layer=role.value;item.stroke=color;item.grain_ways=Number(grain.value);
  }),group);
  const spec=cutSpec(p,root.studio.markings);
  const method=select(tr('Cut method'),{copies:tr('Identical copies'),mirror:tr('Mirrored pair'),fold:tr('Cut on fold')},
    spec.fold?'fold':spec.mirrored?'mirror':'copies',null,group);
  const copies=input(tr('Pieces to cut'),spec.copies,'number',group);
  copies.step=1;copies.min=1;copies.max=500;
  method.onchange=()=>{
    copies.disabled=method.value!=='copies';
    copies.value=method.value==='mirror'?2:method.value==='fold'?1:spec.copies;
  };
  method.onchange();
  note(tr('A cutting fold uses the straight left edge with no allowance. Check allowances when switching back to copies.'),false,group);
  button(tr('Apply cut method'),()=>modify((item,state)=>{
    const n=number(copies.valueAsNumber,tr('Pieces to cut'),1,500);
    check(Number.isInteger(n),tr('Enter a whole number of pieces.'));
    if(method.value==='fold') {
      check(!state.markings.some(m=>m.piece===item.id&&m.boundary),
        tr('Imported cutting line: redefine allowances before editing the outline.'));
      const paths=edges(item),min=bounds(paths.flat()).x;
      const i=paths.findIndex(path=>path.length===2&&path.every(([x])=>Math.abs(x-min)<.01)&&distance(...path)>.01);
      check(i>=0,tr('The fold must follow the left edge'));
      if(item.seams[i])item.seams[i].millimeters=0;
      if(!state.markings.some(m=>m.piece===item.id&&m.kind==='fold'&&paths[i].every(q=>m.points.some(v=>distance(q,v)<.01))))
        state.markings.push({piece:item.id,kind:'fold',points:paths[i]});
    }
    item.cut_instruction=method.value==='fold'?tr('Cut on fold'):method.value==='mirror'?tr('Cut 2x mirrored'):tr('Cut {0}x',n);
  }),group);
  const notch=foldout(tr('Parametric notches'));
  const segment=select(tr('Notch edge'),edgeNames,'0',null,notch);
  const shape=select(tr('Notch shape'),{flat:tr('Flat'),slit:tr('Slit'),v:'V',check:tr('Check notch')},'v',null,notch);
  const offset=input(tr('Position (mm)'),'edge / 2','text',notch),width=input(tr('Width'),'6','text',notch);
  const depth=input(tr('Depth'),'max(2, seam / 3)','text',notch),angle=input(tr('Angle (°)'),'0','text',notch);
  note(tr('Formulas in mm: edge = edge length, seam = allowance, waist = waist circumference.'),false,notch);
  button(tr('Place notch'),()=>modify((item,state)=>{
    const spec={shape:shape.value,edge:Number(segment.value),offset:offset.value,width:width.value,depth:depth.value,angle:angle.value};
    const points=notchPoints(item,spec,variablesFor(model(),state.design?.script));
    state.markings.push({piece:item.id,kind:'notch',spec,points});
  }),notch);
  const issues=patternIssues(p);
  if(issues.length)note(issues.join(' · '),true);
  return refresh;
}

export function patternIssues(p) {
  const issues=[];
  try {validatePieces([p]);}
  catch(error){issues.push(error.message);}
  if(distance(p.grain_start,p.grain_end)<1e-7)issues.push(tr('Missing grainline'));
  if(!p.seams.length)issues.push(tr('No seam allowances defined'));
  return issues;
}
