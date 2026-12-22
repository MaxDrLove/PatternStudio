import {tr,localized} from './i18n.js';
import {check,number} from './library.js';
import {bounds,contour,grainMarks,notchPath,envelope,transform,command,piece} from './geometry.js';
import {checkLayout} from './cutting.js';
import {pathData,pieceGroup,svgElement} from './exchange.js';
import {$,el,button,input,lengthInput,select,note,guard} from './controls.js';

const papers={A4:[210,297],Letter:[215.9,279.4],Legal:[215.9,355.6],Tabloid:[279.4,431.8],
  A3:[297,420],A2:[420,594],A1:[594,841],A0:[841,1189],Plot24:[609.6,914.4],Plot36:[914.4,1219.2]};
const defaultPaper='Letter';
const profileStore='patternstudio.printProfiles.v1';
const builtInProfiles={
  letter:{name:'Home · US Letter',paper:'Letter',landscape:false,margin:12,overlap:10,scale:1,
    allowances:true,markings:true,names:true,assemblyMap:false},
  a3:{name:'Studio · A3',paper:'A3',landscape:false,margin:12,overlap:10,scale:1,
    allowances:true,markings:true,names:true,assemblyMap:true},
  plotter:{name:'Plotter · 36 × 48 in',paper:'Plot36',landscape:false,margin:12,overlap:10,scale:1,
    allowances:true,markings:true,names:true,assemblyMap:true}
};
const scopes=localized(()=>({all:tr('Entire pattern'),visible:tr('Visible layers'),selection:tr('Selected piece'),checked:tr('Choose pieces')}));

export function loadPrintProfiles() {
  const saved=localStorage.getItem(profileStore);
  if(saved===null)return {};
  const profiles=JSON.parse(saved);
  check(profiles&&typeof profiles==='object'&&!Array.isArray(profiles)&&Object.keys(profiles).length<=20,
    tr('Invalid saved print profiles'));
  for(const [name,profile] of Object.entries(profiles)) {
    check(name.trim().length>0&&name.length<=50&&profile&&Object.hasOwn(papers,profile.paper)&&
      typeof profile.landscape==='boolean'&&typeof profile.allowances==='boolean'&&
      typeof profile.markings==='boolean'&&typeof profile.names==='boolean'&&
      typeof profile.assemblyMap==='boolean',tr('Invalid saved print profile: {0}',name));
    number(profile.margin,tr('Paper margin (mm)'),8,50);
    number(profile.overlap,tr('Overlap (mm)'),0,40);
    number(profile.scale,tr('Scale'),.05,1);
  }
  return profiles;
}

export function savePrintProfile(name,profile) {
  name=name.trim();
  check(name.length>0&&name.length<=50,tr('Enter a profile name (up to 50 characters)'));
  const saved=loadPrintProfiles();
  check(!Object.hasOwn(builtInProfiles,name),tr('Choose another profile name'));
  check(Object.hasOwn(saved,name)||Object.keys(saved).length<20,tr('Maximum of 20 saved print profiles'));
  const next={...saved,[name]:profile};
  localStorage.setItem(profileStore,JSON.stringify(next));
  return next;
}

export function printPreflight(plan) {
  const warnings=[];
  if(plan.calibrationOnly)return warnings;
  if(plan.scale!==1)warnings.push(tr('The pattern is scaled to {0}%. This is not a full-size cutting print.',plan.scale*100));
  if(!plan.sheets.some(sheet=>sheet.calibration))
    warnings.push(tr('Print the calibration page first and verify its 50 × 50 mm square.'));
  const empty=plan.sheets.filter(sheet=>!sheet.calibration&&!sheet.assembly&&!sheet.parts.length).length;
  if(empty)warnings.push(tr('{0} empty tile(s) are included. Enable Skip empty tiles to omit them.',empty));
  if(plan.margin<12)warnings.push(tr('The {0} mm print margin may not clear this printer’s non-printable edge. Check the preview and printer specification.',plan.margin));
  if(plan.assemblyMap)warnings.push(tr('The assembly map is included as page 1; follow the row and column coordinates.'));
  warnings.push(tr('Confirm that the printer uses {0} {1} at 100%, with fit-to-page disabled.',
    plan.paper==='Letter'?tr('US Letter'):plan.paper,plan.landscape?tr('Landscape'):tr('Portrait')));
  return warnings;
}

function printable(piece,marks,allowances,boundary) {
  const cut=boundary?.points.slice(0,-1)??(allowances&&piece.seams.length?envelope(piece):null);
  const outline=contour(piece,.005);
  const points=cut?[...outline,...cut]:outline.slice();
  if(marks) {
    for(const line of grainMarks(piece))points.push(...line.points);
    for(const mark of marks) if(mark.piece===piece.id) for(const pt of mark.points) points.push(pt);
    for(const notch of piece.notches)points.push(...notchPath(notch));
  }
  const b=bounds(points),[x,y]=piece.position;
  return {piece,cut,marks,center:bounds(outline),left:b.x+x-1,top:b.y+y-1,right:b.x+x+b.w+1,bottom:b.y+y+b.h+1};
}

export function printPlan(project,{scope='all',selection,checked=[],separate=false,paper=defaultPaper,landscape=false,
  margin=12,overlap=10,allowances=true,markings=true,names=true,calibration=false,calibrationOnly=false,
  assemblyMap=false,scale=1,
  rotate=false,mono=false,projection=false,skipEmpty=false,fabricBounds,watermark=project.studio.watermark??''}={}) {
  check(Object.hasOwn(papers,paper) && Object.hasOwn(scopes,scope),tr('Unknown print scope'));
  number(margin,tr('Paper margin (mm)'),8,50);
  number(overlap,tr('Overlap (mm)'),0,40);
  number(scale,tr('Scale'),.05,1);
  check(!projection||scale===1,tr('Projection must be full size'));
  check(typeof watermark==='string'&&watermark.length<=100,tr('Watermark limited to 100 characters'));
  const [w,h]=landscape?[...papers[paper]].reverse():papers[paper];
  const width=w-2*margin,height=h-2*margin;
  if(calibrationOnly)return {w,h,margin,width,height,overlap,names,sheets:[{calibration:true,number:1}],
    count:0,scale,mono,projection:false,watermark,pageTotal:1,calibrationOnly:true,assemblyMap:false,paper,landscape};
  const ids=new Set(checked);
  const pieces=project.pieces.filter(p=>{
    if(scope==='visible') return project.layers.find(l=>l.id===p.layer)?.visible!==false;
    if(scope==='selection') return p.id===selection;
    if(scope==='checked') return ids.has(p.id);
    return true;
  });
  check(pieces.length,scope==='visible'?tr('No pieces on visible layers.'):tr('Select at least one piece.'));
  const items=pieces.map(p=>{
    let marks=project.studio.markings.filter(m=>m.piece===p.id&&(m.boundary?allowances:markings));
    if(rotate) {
      p=structuredClone(p);marks=structuredClone(marks);
      const turn=([x,y])=>[-y,x];
      transform(p,turn,marks??[]);p.position=turn(p.position);
    }
    return printable(p,markings?marks.filter(m=>!m.boundary):null,allowances,marks.find(m=>m.boundary));
  });
  const sheets=calibration?[{calibration:true,number:1}]:[];
  const count=(extent,usable)=>Math.max(1,Math.ceil((extent-overlap)/(usable-overlap)));
  if(fabricBounds)for(const key of ['x','y','width','height'])number(fabricBounds[key],tr('Fabric bounds'),0,1e9);
  let groupIndex=0;
  let pageTotal=sheets.length;
  for(const group of separate?items.map(item=>[item]):[items]) {
    const groupId=groupIndex++;
    const left=fabricBounds?.x??Math.min(...group.map(p=>p.left));
    const top=fabricBounds?.y??Math.min(...group.map(p=>p.top));
    const dx=fabricBounds?.width??Math.max(...group.map(p=>p.right))-left;
    const dy=fabricBounds?.height??Math.max(...group.map(p=>p.bottom))-top;
    const cols=count(dx*scale,width),rows=count(dy*scale,height);
    check(sheets.length+cols*rows<=1000,tr('More than 1,000 pages. Reduce the selection or change paper size.'));
    const title=group.length===1?group[0].piece.name:project.garment_name;
    for(let row=0;row<rows;row++) for(let col=0;col<cols;col++) {
      const x=left+(cols===1?(dx-width/scale)/2:col*(width-overlap)/scale);
      const y=top+(rows===1?(dy-height/scale)/2:row*(height-overlap)/scale);
      const parts=group.filter(p=>p.right>=x && p.left<=x+width/scale && p.bottom>=y && p.top<=y+height/scale);
      if(skipEmpty&&!parts.length)continue;
      sheets.push({group:groupId,title,x,y,col,row,cols,rows,parts,number:pageTotal+row*cols+col+1});
    }
    pageTotal+=cols*rows;
  }
  if(assemblyMap) {
    sheets.unshift({assembly:true,number:1});
    for(const sheet of sheets.slice(1))sheet.number++;
    pageTotal++;
  }
  return {w,h,margin,width,height,overlap,names,sheets,count:items.length,scale,mono,projection,watermark,
    pageTotal,calibrationOnly:false,assemblyMap,paper,landscape};
}

export function printLayoutPlan(project,layout,options={}) {
  const valid=checkLayout(layout);
  const pieces=valid.placements.map(placement=>{
    const [first,...rest]=placement.cut;
    const commands=[command('M',first),...rest.map(pt=>command('L',pt)),command('Z')];
    const item=piece(placement.id,placement.id,commands,0);
    item.position=[placement.x,placement.y];
    return item;
  });
  const markings=valid.placements.filter(item=>item.fold).map(item=>({
    piece:item.id,kind:'fold',points:[[0,0],[0,item.h]]
  }));
  const plan=printPlan({...project,pieces,layers:[],studio:{...project.studio,markings}},
    {...options,scope:'all',allowances:false,markings:true,separate:false,scale:1,projection:false,
      fabricBounds:{x:0,y:0,width:valid.width,height:valid.length}});
  plan.cuttingLayout={width:valid.width,length:valid.length,trimLeft:valid.trimLeft,trimRight:valid.trimRight,
    obstacles:valid.obstacles};
  return plan;
}

function sheetSvg(plan,index) {
  const {w,h,margin,width,height,overlap,names,sheets,scale,mono,projection,watermark}=plan;
  const page=sheets[index];
  const svg=svgElement('svg',{viewBox:`0 0 ${w} ${h}`,width:`${w}mm`,height:`${h}mm`,
    class:projection?'projector':mono?'mono':''});
  const label=(x,y,text,align='start')=>svg.append(svgElement('text',{x,y,'text-anchor':align,'font-size':3.4},text));
  label(w-margin,h-margin/2+1,`${page.calibration||scale===1?'1:1':`${+(scale*100).toFixed(2)} % · MINIATURE`}   ·   ${page.number??index+1} / ${plan.pageTotal??sheets.length}`,'end');
  if(page.assembly) {
    label(w/2,margin+10,tr('Assembly map · {0}',plan.watermark||tr('Pattern')),'middle');
    const groups=[...new Map(sheets.filter(item=>item.group!==undefined).map(item=>[item.group,item.title]))];
    const sectionHeight=(height-32)/Math.max(1,groups.length);
    for(const [index,[group,title]] of groups.entries()) {
      const tiles=sheets.filter(item=>item.group===group);
      const cols=Math.max(...tiles.map(item=>item.cols)),rows=Math.max(...tiles.map(item=>item.rows));
      const cell=Math.min((width-24)/cols,(sectionHeight-20)/rows);
      const ox=(w-cols*cell)/2,oy=margin+24+index*sectionHeight;
      label(w/2,oy,tr(title),'middle');
      for(const tile of tiles) {
        const x=ox+tile.col*cell,y=oy+4+tile.row*cell;
        svg.append(svgElement('rect',{x,y,width:cell,height:cell,
          fill:tile.parts?.length?'#e2e8f0':'white',stroke:'#334155','stroke-width':.45}));
        label(x+cell/2,y+cell/2+1,`${columnName(tile.col)}${tile.row+1}`,'middle');
      }
    }
    label(w/2,h-margin-10,tr('Overlap: {0} mm · Align matching crosses, then tape from the back.',overlap),'middle');
    return svg;
  }
  if(page.calibration) {
    svg.append(svgElement('rect',{x:(w-50)/2,y:(h-50)/2,width:50,height:50,fill:'none',stroke:'black','stroke-width':.25}));
    label(w/2,h/2-32,tr('Check: 50 × 50 mm at 100%'),'middle');
    const x=w/2-50,y=h/2+50;
    svg.append(svgElement('line',{x1:x,y1:y,x2:x+100,y2:y,stroke:'black','stroke-width':.25}));
    for(let i=0;i<=100;i++) {
      svg.append(svgElement('line',{x1:x+i,y1:y,x2:x+i,y2:y+(i%10===0?5:2),stroke:'black','stroke-width':.2}));
      if(i%10===0)label(x+i,y+10,String(i),'middle');
    }
    label(w/2,y+17,'mm','middle');
    return svg;
  }
  const {title,x,y,col,row,cols,rows,parts}=page;
  label(margin,margin/2+1,title.length>48?title.slice(0,47)+'…':title);
  label(w-margin,margin/2+1,tr('Row {0}/{1}   ·   Column {2}/{3}',row+1,rows,col+1,cols),'end');
  label(margin,h-margin/2+1,tr('Overlap: {0} mm',overlap));
  const clip=svgElement('clipPath',{id:`tile-${index}`});
  clip.append(svgElement('rect',{x:margin,y:margin,width,height}));
  const area=svgElement('g',{'clip-path':`url(#tile-${index})`});
  const artwork=svgElement('g',{transform:`translate(${margin-x*scale} ${margin-y*scale}) scale(${scale})`});
  if(plan.cuttingLayout) {
    const {width:rollWidth,length,trimLeft,trimRight,obstacles}=plan.cuttingLayout;
    artwork.append(svgElement('rect',{width:rollWidth,height:length,fill:'#f8fafc',stroke:'#64748b','stroke-width':.5}));
    if(trimLeft)artwork.append(svgElement('rect',{width:trimLeft,height:length,fill:'#cbd5e1','fill-opacity':.8}));
    if(trimRight)artwork.append(svgElement('rect',{x:rollWidth-trimRight,width:trimRight,height:length,
      fill:'#cbd5e1','fill-opacity':.8}));
    for(const zone of obstacles) {
      artwork.append(svgElement('rect',{x:zone.x,y:zone.y,width:zone.width,height:zone.height,
        fill:'#ef4444','fill-opacity':.24,stroke:'#b91c1c','stroke-dasharray':'2 1','stroke-width':.5}));
      artwork.append(svgElement('text',{x:zone.x+1,y:zone.y+4,'font-size':3},zone.name));
    }
  }
  if(projection) {
    const grid=[];
    for(let i=0;i<width;i+=50)grid.push(`M${margin+i} ${margin}v${height}`);
    for(let i=0;i<height;i+=50)grid.push(`M${margin} ${margin+i}h${width}`);
    area.append(svgElement('path',{d:grid.join(' '),stroke:'#94a3b8','stroke-width':.35,fill:'none'}));
  }
  if(watermark)area.append(svgElement('text',{x:w/2,y:h/2,'font-size':Math.min(24,width/(watermark.length*.6)),
    fill:'#64748b',opacity:.25,transform:`rotate(-30 ${w/2} ${h/2})`,'text-anchor':'middle'},watermark));
  for(const {piece,cut,marks,center:b} of parts) {
    const g=pieceGroup(piece,cut,marks,'',{showNotchDots:false});
    if(marks)for(const notch of piece.notches)
      g.append(svgElement('polyline',{points:notchPath(notch).join(' '),'data-type':'notch',
        fill:'none',stroke:'#334155','stroke-width':.45}));
    if(names) g.append(svgElement('text',{x:b.x+b.w/2,y:b.y+b.h/2,
      'text-anchor':'middle','font-size':3.5},piece.name));
    artwork.append(g);
  }
  area.append(artwork);
  svg.append(clip,area);
  // Adjacent tiles share the same cross centres in the middle of the overlap.
  const d=margin+overlap/2;
  for(const cx of [d,w-d]) for(const cy of [d,h-d])
    svg.append(svgElement('path',{d:`M${cx-3} ${cy}h6 M${cx} ${cy-3}v6`,stroke:'#334155','stroke-width':.25}));
  return svg;
}

export function renderSheets(plan,sheets,style,eager=true) {
  style.textContent=`@page { size:${plan.w}mm ${plan.h}mm; margin:0 }
    @media print { .print-sheet { width:${plan.w}mm; height:${plan.h-1}mm } }`;
  plan.sheets.forEach((_,i)=>{
    const sheet=el('div',null,sheets,'print-sheet');
    sheet.dataset.pageIndex=i;
    if(eager)sheet.append(sheetSvg(plan,i));
  });
}

function columnName(col) {
  let name='';
  for(let value=col+1;value;value=Math.floor((value-1)/26))
    name=String.fromCharCode(65+(value-1)%26)+name;
  return name;
}

function renderMosaic(plan,mosaic,onSelect) {
  mosaic.replaceChildren();
  const groups=new Map(),paths=new Map();
  plan.sheets.forEach((page,index)=>{
    const key=page.assembly?`assembly-${index}`:page.calibration?`calibration-${index}`:`group-${page.group}`;
    if(!groups.has(key))groups.set(key,{
      title:page.assembly?tr('Assembly map'):page.calibration?tr('50 × 50 mm test page'):page.title,
      cols:page.cols??1,rows:page.rows??1,pages:[]
    });
    groups.get(key).pages.push({page,index});
  });
  for(const group of groups.values()) {
    const section=el('section',null,mosaic,'print-mosaic-group');
    el('h3',group.title,section);
    const grid=el('div',null,section,'print-mosaic-grid');
    grid.style.gridTemplateColumns=`repeat(${group.cols}, minmax(0, 1fr))`;
    grid.style.minWidth=`max(100%, ${group.cols*72}px)`;
    grid.dataset.columns=group.cols;grid.dataset.rows=group.rows;
    for(const {page,index} of group.pages) {
      const coordinate=page.assembly?tr('Map'):page.calibration?'Test':`${columnName(page.col)}${page.row+1}`;
      const entry=el('div',null,grid,'print-mosaic-entry');
      entry.style.gridColumn=page.assembly||page.calibration?'1':String(page.col+1);
      entry.style.gridRow=page.assembly||page.calibration?'1':String(page.row+1);
      const tile=button('',()=>onSelect(index),entry);
      tile.className='print-mosaic-tile';
      tile.dataset.pageIndex=index;tile.dataset.coordinate=coordinate;
      tile.setAttribute('aria-label',page.assembly?tr('Assembly map'):page.calibration?tr('50 × 50 mm test page'):
        tr('Page {0} · Row {1} · Column {2}',index+1,page.row+1,page.col+1));
      tile.style.setProperty('--paper-ratio',`${plan.w} / ${plan.h}`);
      if(page.parts?.length) {
        const svg=svgElement('svg',{
          viewBox:`${page.x-plan.margin/plan.scale} ${page.y-plan.margin/plan.scale} ${plan.w/plan.scale} ${plan.h/plan.scale}`,
          'aria-hidden':'true'
        });
        const art=svgElement('svg',{x:page.x,y:page.y,width:plan.width/plan.scale,height:plan.height/plan.scale,
          viewBox:`${page.x} ${page.y} ${plan.width/plan.scale} ${plan.height/plan.scale}`,overflow:'hidden'});
        for(const {piece} of page.parts) {
          if(!paths.has(piece))paths.set(piece,pathData(piece));
          art.append(svgElement('path',{d:paths.get(piece),transform:`translate(${piece.position.join(' ')})`,
            fill:'#e2e8f0',stroke:'#334155','vector-effect':'non-scaling-stroke'}));
        }
        svg.append(art);tile.append(svg);
      }
      el('span',coordinate,tile,'print-mosaic-coordinate');
      const selected=input(tr('Select sheet {0}',coordinate),false,'checkbox',entry);
      selected.dataset.sheetIndex=index;
      selected.onchange=()=>mosaic.dispatchEvent(new CustomEvent('sheet-selection-change'));
    }
  }
}

export function showPrint(project,selection,onClose,cutLayout,print=()=>window.print()) {
  if($('.print-view')) return;
  const previous=document.activeElement;
  const panel=el('div',null,document.body,'print-view');
  panel.setAttribute('role','dialog');panel.setAttribute('aria-label',tr('Print pattern'));
  const bar=el('div',null,panel,'print-header bar');
  el('strong',cutLayout?tr('Print cutting layout'):tr('Print pattern'),bar);
  const info=el('span','',bar);
  const error=el('p','',bar,'warning');error.setAttribute('role','alert');error.hidden=true;
  panel.addEventListener('print-error',event=>{error.textContent=event.detail;error.hidden=false;});
  const startPrint=()=>{error.hidden=true;setOverview(false);prepareSheets();print();};
  const printEverything=()=>{
    panel.classList.remove('reprint-selected');
    for(const sheet of sheets.children)sheet.classList.remove('selected-reprint');
    startPrint();
  };
  const run=button(tr('Print / PDF'),printEverything,bar);
  run.className='active';
  const printSelected=button(tr('Print selected sheets'),()=>{
    const chosen=[...mosaic.querySelectorAll('input[type=checkbox]:checked')].map(field=>+field.dataset.sheetIndex);
    check(chosen.length,tr('Select at least one sheet'));
    for(const [index,sheet] of [...sheets.children].entries())sheet.classList.toggle('selected-reprint',chosen.includes(index));
    panel.classList.add('reprint-selected');startPrint();
  },bar);
  printSelected.hidden=true;printSelected.disabled=true;
  const printAll=button(tr('Print all sheets'),printEverything,bar);
  const dismiss=()=>{
    document.removeEventListener('keydown',keys);
    removeEventListener('beforeprint',prepareSheets);
    removeEventListener('afterprint',clearSheetArtwork);
    panel.remove();previous?.focus();
  };
  const close=()=>{dismiss();onClose?.();};
  button(tr('Close print preview'),close,bar);
  const keys=event=>{
    if(event.key==='Escape')close();
    if(event.ctrlKey && event.key.toLowerCase()==='p') {
      event.preventDefault();run.click();
    }
  };
  document.addEventListener('keydown',keys);
  const settings=el('div',null,panel,'print-settings');
  const profileOptions=()=>Object.fromEntries([
    ['letter',tr('Home · US Letter')],['a3',tr('Studio · A3')],['plotter',tr('Plotter · 36 × 48 in')],
    ...Object.keys(loadPrintProfiles()).map(name=>[`saved:${name}`,name])
  ]);
  const profile=select(tr('Print profile'),profileOptions(),'letter',null,settings);
  const profileName=input(tr('Profile name'),'','text',settings);
  const saveProfile=button(tr('Save print profile'),()=>{
    savePrintProfile(profileName.value,{paper:paper.value,landscape:landscape.checked,margin:margin.mm,
      overlap:overlap.mm,scale:percent.valueAsNumber/100,allowances:allowances.checked,
      markings:markings.checked,names:names.checked,assemblyMap:assembly.checked});
    profile.replaceChildren();
    for(const [id,label] of Object.entries(profileOptions()))el('option',label,profile).value=id;
    profile.value=`saved:${profileName.value.trim()}`;
    refresh();
  },settings);
  const deleteProfile=button(tr('Delete print profile'),()=>{
    const name=profile.value.slice('saved:'.length),saved=loadPrintProfiles();
    check(Object.hasOwn(saved,name),tr('Choose a saved profile first'));
    delete saved[name];localStorage.setItem(profileStore,JSON.stringify(saved));
    profile.replaceChildren();
    for(const [id,label] of Object.entries(profileOptions()))el('option',label,profile).value=id;
    profile.value='letter';refresh();
  },settings);
  const scope=select(tr('Print'),cutLayout?{all:tr('Cutting layout')}:scopes,'all',null,settings);
  const selectedScope=scope.querySelector('[value="selection"]');
  if(selectedScope&&!project.pieces.some(p=>p.id===selection))selectedScope.disabled=true;
  const list=el('div',null,settings,'piece-checks');
  list.hidden=!!cutLayout;
  const actions=el('div',null,list,'bar');
  const checks=project.pieces.map(p=>{
    const control=input(p.name,p.id===selection,'checkbox',list);
    control.value=p.id;
    return control;
  });
  for(const [name,checked] of [[tr('Select all'),true],[tr('Clear all'),false]])
    button(name,()=>{for(const box of checks)box.checked=checked;refresh();},actions);
  const layout=select(tr('Layout mode'),cutLayout?{sheet:tr('Preserve cutting layout')}:
    {sheet:tr('Assembled layout'),parts:tr('Per piece')},'sheet',null,settings);
  const paper=select(tr('Paper'),{A4:'A4',Letter:tr('US Letter'),Legal:tr('US Legal'),Tabloid:tr('Tabloid'),A3:'A3',A2:'A2',A1:'A1',A0:'A0',
    Plot24:tr('Plotter 24 × 36 in'),Plot36:tr('Plotter 36 × 48 in')},defaultPaper,null,settings);
  const landscape=input(tr('Landscape'),false,'checkbox',settings);
  const turn=input(tr('Rotate pattern 90°'),false,'checkbox',settings);
  const mode=select(tr('Output'),{color:tr('Color'),mono:tr('Black and white'),projection:tr('Projection · 50 mm grid')},'color',null,settings);
  const percent=input(tr('Scale (%)'),100,'number',settings);percent.min=5;percent.max=100;
  const watermark=input(tr('Watermark'),project.studio.watermark??'','text',settings);
  const margin=lengthInput(tr('Paper margin'),12,project.unit,settings);
  const overlap=lengthInput(tr('Overlap'),10,project.unit,settings);
  const allowances=input(tr('Seam allowances'),!cutLayout,'checkbox',settings);
  const markings=input(tr('Notches, grainlines and markings'),!cutLayout,'checkbox',settings);
  const names=input(tr('Piece names'),true,'checkbox',settings);
  const calibration=input(tr('50 × 50 mm test page'),false,'checkbox',settings);
  const calibrationOnly=input(tr('Print only the calibration page'),false,'checkbox',settings);
  const assembly=input(tr('Include printable assembly map'),false,'checkbox',settings);
  const skipEmpty=input(tr('Skip empty tiles'),false,'checkbox',settings);
  const preflight=el('section',null,settings,'print-preflight');
  el('h3',tr('Print preflight'),preflight);
  const warnings=el('div',null,preflight);
  note(tr('Select the same paper size in Windows printing and print at 100%. Turn off fit-to-page and added margins.'),true,settings);
  note(tr('Assembled layout uses pattern positions, including hidden layers unless you choose Visible layers. Per piece starts each piece on a new sheet. Blue dashes show cutting lines.'),false,settings);
  note(tr('Large patterns span multiple sheets. Arrange them by row and column and align the crosses in the overlap. Skipped tiles leave gaps in the grid.'),false,settings);
  if(cutLayout) {
    turn.disabled=true;allowances.disabled=true;markings.disabled=true;markings.checked=true;percent.disabled=true;
    note(tr('Cutting layout prints at full scale with the validated piece placement. Do not use printer scaling.'),true,settings);
    const valid=checkLayout(cutLayout);
    note(tr('Fabric width: {0} mm · length: {1} mm · spacing: {2} mm',
      valid.width,valid.length,valid.spacing),false,settings);
  }
  const preview=el('div',null,panel,'print-preview');
  const pager=el('div',null,preview,'bar');
  const back=button(tr('Previous'),()=>go(page-1),pager);
  const counter=input('Page',1,'number',pager);
  const total=el('span','',pager);
  const next=button(tr('Next'),()=>go(page+1),pager);
  const overviewButton=button(tr('Overview'),()=>setOverview(true),pager);
  const sheetButton=button(tr('Sheet view'),()=>{setOverview(false);overviewButton.focus();},pager);
  sheetButton.hidden=true;
  const sheets=el('div',null,preview,'print-sheets');
  const mosaic=el('div',null,preview,'print-mosaic');
  mosaic.hidden=true;
  const style=el('style','',panel);
  const applyProfile=key=>{
    const item=key.startsWith('saved:')?loadPrintProfiles()[key.slice(6)]:builtInProfiles[key];
    check(item,tr('Print profile not found'));
    paper.value=item.paper;landscape.checked=item.landscape;margin.mm=item.margin;overlap.mm=item.overlap;
    percent.value=item.scale*100;allowances.checked=item.allowances;markings.checked=item.markings;
    names.checked=item.names;assembly.checked=item.assemblyMap;
    calibration.checked=false;calibrationOnly.checked=false;refresh();
  };
  profile.onchange=guard(()=>applyProfile(profile.value));
  deleteProfile.disabled=!profile.value.startsWith('saved:');
  saveProfile.disabled=!!cutLayout;
  profile.disabled=!!cutLayout;
  function selectedTileCount() {
    return mosaic.querySelectorAll('input[type=checkbox]:checked').length;
  }
  let overview=false;
  let plan=null;
  let page=0;
  function prepareSheets() {
    if(!plan)return;
    const selected=panel.classList.contains('reprint-selected');
    for(const [i,sheet] of [...sheets.children].entries()) {
      if((!selected||sheet.classList.contains('selected-reprint'))&&!sheet.firstChild)
        sheet.append(sheetSvg(plan,i));
    }
  }
  function clearSheetArtwork() {
    for(const sheet of sheets.children)if(!sheet.classList.contains('current'))sheet.replaceChildren();
  }
  addEventListener('beforeprint',prepareSheets);
  addEventListener('afterprint',clearSheetArtwork);
  function setOverview(show) {
    overview=show;
    sheets.hidden=show;mosaic.hidden=!show;
    for(const control of [back,counter,total,next])control.hidden=show;
    overviewButton.hidden=show;sheetButton.hidden=!show;
    printSelected.hidden=!show;
    printAll.hidden=!show;
    if(show&&plan)renderMosaic(plan,mosaic,index=>{
      go(index);setOverview(false);overviewButton.focus();
    });
    else mosaic.replaceChildren();
    printSelected.disabled=!selectedTileCount();
    if(show)mosaic.querySelector('.print-mosaic-tile')?.focus();
  }
  function go(index) {
    const n=sheets.childElementCount;
    if(!n)return;
    page=Number.isInteger(index)?Math.max(0,Math.min(index,n-1)):page;
    counter.value=page+1;counter.min=1;counter.max=n;counter.step=1;
    total.textContent=`/ ${plan?.pageTotal??n}`;
    back.disabled=page===0;next.disabled=page===n-1;
    const previous=sheets.querySelector('.current'),current=sheets.children[page];
    if(previous!==current) {
      previous?.classList.remove('current');previous?.replaceChildren();
      current.classList.add('current');
    }
    if(!current.firstChild)current.append(sheetSvg(plan,page));
  }
  function refresh() {
    const wasOverview=overview;
    plan=null;
    panel.classList.remove('reprint-selected');
    list.hidden=!!cutLayout||scope.value!=='checked';
    percent.disabled=!!cutLayout||mode.value==='projection'||calibrationOnly.checked;
    for(const control of [scope,list,layout,turn,allowances,markings,names,assembly,skipEmpty])
      control.disabled=!!cutLayout||calibrationOnly.checked;
    calibration.disabled=calibrationOnly.checked;
    paper.disabled=!!cutLayout;
    deleteProfile.disabled=!profile.value.startsWith('saved:');
    if(percent.disabled)percent.value=100;
    run.disabled=true;sheets.replaceChildren();pager.hidden=true;info.textContent='';setOverview(false);
    try {
      const options={scope:scope.value,selection,checked:checks.filter(c=>c.checked).map(c=>c.value),
        separate:layout.value==='parts',paper:paper.value,landscape:landscape.checked,margin:margin.mm,
        scale:percent.valueAsNumber/100,mono:mode.value==='mono',projection:mode.value==='projection',
        rotate:turn.checked,watermark:watermark.value,
        overlap:overlap.mm,allowances:allowances.checked,markings:markings.checked,
        names:names.checked,calibration:calibration.checked,calibrationOnly:calibrationOnly.checked,
        assemblyMap:assembly.checked,skipEmpty:skipEmpty.checked};
      plan=cutLayout?printLayoutPlan(project,cutLayout,options):printPlan(project,options);
      renderSheets(plan,sheets,style,false);
      info.textContent=tr('{0} piece(s) · {1} page(s) · {2}%{3}',plan.count,plan.sheets.length,percent.value,plan.scale<1?' · MINIATURE':'');
      warnings.replaceChildren();
      for(const warning of printPreflight(plan))note(warning,true,warnings);
      pager.hidden=false;go(0);run.disabled=false;
      if(wasOverview)setOverview(true);
    } catch(error) {
      sheets.replaceChildren();el('p',error.message,sheets,'warning');
    }
  }
  mosaic.addEventListener('sheet-selection-change',()=>{printSelected.disabled=!selectedTileCount();});
  settings.onchange=event=>{
    if(event.target!==profile)profile.value='';
    if(scope.value==='checked' && list.hidden) layout.value='parts';
    refresh();
  };
  counter.onchange=()=>go(counter.valueAsNumber-1);
  refresh();scope.focus();
  return dismiss;
}
