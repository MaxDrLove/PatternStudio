import {tr} from './i18n.js';
import {check,number,text,unique} from './library.js';
import {point} from './geometry.js';
import {svgElement} from './exchange.js';
import {activeProject} from './workshop.js';
import {thumbnail,validateImage} from './media.js';
import {decoded} from './presentation.js';
import {available,provide} from './providers.js';
import {el,note,button,input,select,upload,guard,iconLabel,choices} from './controls.js';
import {sketchGroups,sketchStamps,sketchStamp} from './sketchLibrary.js';
import {isPenPath,validatePenPath,penPath,sketchPen,strokeDash,strokeStyles} from './sketchPen.js';
import {figureGroups,figures,sketchAngles,sketchFigure} from './sketchFigures.js';
import icons from './icons.json' with {type:'json'};

const sheet=[0,0,600,840];
const isStamp=tool=>Object.hasOwn(sketchStamps,tool);
const isFreehand=tool=>tool==='pencil'||tool==='brush';
const inkTools=new Set(['pen','pencil','brush']);
const isInk=line=>isFreehand(line.tool)||isPenPath(line);
const defaultOpacity=tool=>tool==='pencil'?.48:tool==='brush'?.72:1;
const stampMin=.25,stampMax=3;

const isSheet=page=>page&&typeof page==='object'&&!Array.isArray(page);
function otherAngles(views) {
  if(views===undefined)return [];
  check(isSheet(views),tr('Invalid sketch views'));
  const entries=Object.entries(views);
  for(const [angle,page] of entries)
    check(angle!=='front'&&Object.hasOwn(sketchAngles,angle)&&isSheet(page)&&page.views===undefined,tr('Invalid sketch views'));
  return entries;
}

function validateSheet(sketch,inherit=false) {
  check(isSheet(sketch)&&(Object.hasOwn(figures,sketch.figure)||['blank','custom'].includes(sketch.figure)||
    (inherit&&sketch.figure===undefined)),tr('Unknown sketch'));
  if(sketch.figure==='custom')validateImage(sketch.image);
  check(Array.isArray(sketch.layers)&&sketch.layers.length>0&&sketch.layers.length<=64,tr('Invalid sketch layers'));
  unique(sketch.layers,'id');unique(sketch.layers,'name');
  for(const layer of sketch.layers) {
    text(layer.name,tr('Layer name'));
    check(typeof layer.visible==='boolean'&&typeof layer.locked==='boolean',tr('Invalid sketch layers'));
  }
  const layerIds=new Set(sketch.layers.map(layer=>layer.id));
  check(Array.isArray(sketch.lines)&&sketch.lines.length<=1500,tr('Limit: 1,500 strokes per sketch'));
  for(const line of sketch.lines) {
    check(Array.isArray(line.points)&&line.points.length&&line.points.length<=8192,tr('Invalid sketch stroke'));
    check(layerIds.has(line.layer),tr('Sketch stroke layer not found'));
    line.points.forEach(point);
    check(/^#[a-f0-9]{6}$/i.test(line.color),tr('Invalid sketch color'));
    number(line.width,tr('Thickness'),.1,30);
    const stamp=isStamp(line.tool);
    check(['pen','pencil','brush'].includes(line.tool)||stamp||isPenPath(line),tr('Unknown tool'));
    if(isPenPath(line))validatePenPath(line);
    if(line.stampAngle!==undefined)
      check(stamp&&line.points.length===1&&sketchStamp(line.tool,line.stampAngle).angle===line.stampAngle,
        tr('Invalid sketch stroke'));
    if(line.scale!==undefined) {
      check(stamp&&line.points.length===1,tr('Invalid sketch stroke'));
      number(line.scale,tr('Symbol size (%)'),stampMin,stampMax);
    }
    if(line.rotation!==undefined) {
      check(stamp&&line.points.length===1,tr('Invalid sketch stroke'));
      number(line.rotation,tr('Symbol rotation (°)'),-180,180);
    }
    if(line.opacity!==undefined) {
      check(isInk(line),tr('Invalid sketch stroke'));
      number(line.opacity,tr('Stroke opacity (%)'),.05,1);
    }
    if(line.dash!==undefined)
      check(isInk(line)&&line.dash!=='solid'&&Object.hasOwn(strokeStyles,line.dash),tr('Invalid sketch stroke'));
  }
}

export function validateSketch(sketch) {
  validateSheet(sketch);
  for(const [,page] of otherAngles(sketch.views))validateSheet(page,true);
}

function migrateSheet(sketch) {
  check(isSheet(sketch)&&Array.isArray(sketch.lines),tr('Unknown sketch'));
  sketch.layers??=[{id:'sketch-main',name:tr('Sketch'),visible:true,locked:false}];
  for(const line of sketch.lines)line.layer??=sketch.layers[0].id;
  return sketch;
}

export function migrateSketch(sketch) {
  migrateSheet(sketch);
  for(const [,page] of otherAngles(sketch.views))migrateSheet(page);
  return sketch;
}

const sheetFor=(sketch,angle)=>angle==='front'?sketch:sketch.views?.[angle]??migrateSheet({lines:[]});
const figureFor=(sketch,page)=>page.figure??(sketch.figure==='custom'?'woman':sketch.figure);

function ink(line) {
  const style={fill:'none',stroke:line.color,'stroke-width':line.width,'stroke-linecap':'round','stroke-linejoin':'round',
    opacity:line.opacity??defaultOpacity(line.tool)};
  const dash=isInk(line)&&strokeDash(line.dash,line.width);
  if(dash)style['stroke-dasharray']=dash;
  if(isStamp(line.tool)) {
    const {path,mirror}=sketchStamp(line.tool,line.stampAngle);
    const shape=svgElement('path',{...style,d:path});
    placeStamp(shape,line,mirror);
    return shape;
  }
  if(isPenPath(line))return svgElement('path',{...style,d:penPath(line)});
  return svgElement('polyline',{...style,points:line.points.join(' ')});
}

function placeStamp(shape,line,mirror) {
  const scale=line.scale??1;
  const rotation=line.rotation?` rotate(${line.rotation})`:'';
  shape.setAttribute('transform',`translate(${line.points[0].join(' ')})${rotation} scale(${mirror?`${-scale} ${scale}`:scale})`);
  shape.setAttribute('stroke-width',line.width/scale);
}

function drawSketch(svg,page,figure,angle) {
  svg.append(svgElement('rect',{width:sheet[2],height:sheet[3],fill:'white',class:'sketch-paper'}));
  if(figure==='custom')svg.append(svgElement('image',{href:page.image,width:sheet[2],height:sheet[3]}));
  else if(Object.hasOwn(figures,figure)) {
    const body=sketchFigure(figure,angle);
    body.dataset.sketchFigure=angle;
    svg.append(body);
  }
  const groups=new Map(page.layers.map(layer=>{
    const group=svgElement('g',{'data-sketch-layer':layer.id,display:layer.visible?'inline':'none'});
    svg.append(group);return [layer.id,group];
  }));
  const strokes=page.lines.map((line,index)=>{
    const stroke=ink(line);
    stroke.dataset.strokeIndex=index;
    groups.get(line.layer).append(stroke);
    return stroke;
  });
  return {groups,strokes};
}

function renderedSheet(sketch,angle,attrs={}) {
  const svg=svgElement('svg',{viewBox:sheet.join(' '),width:sheet[2],height:sheet[3],
    'data-sketch-view':angle,...attrs});
  const page=sheetFor(sketch,angle);
  drawSketch(svg,page,figureFor(sketch,page),angle);
  return svg;
}

function fourViewSheet(sketch) {
  const gap=24,heading=64,[,,w,h]=sheet;
  const keys=Object.keys(sketchAngles);
  const width=keys.length*w+(keys.length+1)*gap,height=heading+h+gap;
  const svg=svgElement('svg',{viewBox:`0 0 ${width} ${height}`,width,height,
    role:'img','aria-label':tr('Four-view sketch sheet')});
  svg.append(svgElement('rect',{width,height,fill:'#f1f5f9'}));
  for(const [i,angle] of keys.entries()) {
    const x=gap+i*(w+gap);
    svg.append(svgElement('text',{x:x+w/2,y:42,fill:'#172033','font-family':'sans-serif',
      'text-anchor':'middle','font-size':28,'font-weight':600},tr(sketchAngles[angle])));
    svg.append(renderedSheet(sketch,angle,{x,y:heading,overflow:'hidden'}));
  }
  return new XMLSerializer().serializeToString(svg);
}

function drawingCursor(icon) {
  const image=`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6h10M6 1v10" stroke="white" stroke-width="3"/><path d="M1 6h10M6 1v10" stroke="#172033" stroke-width="1.3"/><g transform="translate(9 9) scale(.8)"><path d="${icon}" stroke="white" stroke-width="4"/><path d="${icon}" stroke="#172033" stroke-width="2"/></g></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(image)}") 6 6, crosshair`;
}

export function sketchView(root,{view,sidebar,controls,change,render,download,navigate,importPattern,canEdit,canExport}) {
  view.className='sketch-workspace';
  const angle=controls.angle??'front';
  const boxes=controls.boxes??={};
  let book=migrateSketch(root.studio.sketch??{figure:'woman',lines:[]});
  let sketch=sheetFor(book,angle);
  const edit=(fn,refresh=true)=>{
    let updated;
    change(s=>{
      updated=s.sketch??=structuredClone(book);
      const current=angle==='front'?updated:((updated.views??={})[angle]??=structuredClone(sketch));
      fn(current,updated);
    },refresh);
    book=updated;
    sketch=sheetFor(book,angle);
  };
  const toolbar=el('div',null,view,'sketch-toolbar');
  toolbar.setAttribute('role','group');
  toolbar.setAttribute('aria-label',tr('Sketch tools'));
  const heading=el('div',null,toolbar,'sketch-heading');
  const intro=el('div',null,heading);
  el('h2',tr('Fashion sketch'),intro);
  el('p',tr('Start with an outline or draw your own.'),intro);
  const views=el('div',null,toolbar,'sketch-view-picker');
  views.setAttribute('role','group');
  views.setAttribute('aria-label',tr('Sketch views'));
  const nav=el('div',null,views,'sketch-view-buttons');
  function switchAngle(next) {
    if(next===angle)return;
    check(!pen?.pending(),tr('Finish or cancel the current pen path first.'));
    controls.angle=next;
    render();
    view.scrollTop=0;
    view.querySelector(`[data-angle="${next}"]`).focus({preventScroll:true});
  }
  for(const [key,label] of Object.entries(sketchAngles)) {
    const choice=button(tr(label),()=>switchAngle(key),nav);
    choice.dataset.angle=key;
    choice.setAttribute('aria-pressed',String(key===angle));
    const miniature=svgElement('svg',{viewBox:'145 0 310 840','aria-hidden':'true'});
    const page=sheetFor(book,key),figure=figureFor(book,page);
    if(figure==='custom')miniature.append(svgElement('image',{href:page.image,width:sheet[2],height:sheet[3]}));
    else if(Object.hasOwn(figures,figure))miniature.append(sketchFigure(figure,key));
    choice.prepend(miniature);
  }
  const overview=button(tr('Four-view sketch sheet'),()=>{
    check(!pen?.pending(),tr('Finish or cancel the current pen path first.'));
    const dialog=el('dialog',null,view,'sketch-overview');
    dialog.setAttribute('aria-label',tr('Four-view sketch sheet'));
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    const head=el('div',null,dialog,'sketch-overview-header');
    el('h2',tr('Four-view sketch sheet'),head);
    const exportAll=button(tr('Export all four views as SVG'),
      ()=>download(tr('Four-view sketch.svg'),fourViewSheet(book)),head);
    iconLabel(exportAll,'save-project',tr('Export all four views as SVG'));
    exportAll.disabled=!canExport;
    button(tr('Close'),()=>dialog.close(),head);
    const cards=el('div',null,dialog,'sketch-overview-grid');
    for(const [key,label] of Object.entries(sketchAngles)) {
      const card=button(tr(label),()=>{
        dialog.close();
        switchAngle(key);
      },cards);
      card.prepend(renderedSheet(book,key,{'aria-hidden':'true'}));
    }
    dialog.showModal();
  },heading);
  iconLabel(overview,'Project',tr('Four-view sketch sheet'));
  const row=el('div',null,toolbar,'sketch-tool-row');
  const styleTools=el('div',null,toolbar,'sketch-tool-row');
  const drawerHost=el('div',null,toolbar,'sketch-drawers');
  const stage=el('div',null,view,'sketch-stage');
  const svg=svgElement('svg',{viewBox:(boxes[angle]??sheet).join(' '),class:'croquis',width:sheet[2],height:sheet[3],
    role:'img','aria-label':`${tr('Sketch')} · ${tr(sketchAngles[angle])}`,'data-sketch-view':angle,tabindex:0});
  stage.append(svg);
  let pen;
  const setBox=box=>{boxes[angle]=box;svg.setAttribute('viewBox',box.join(' '));pen?.render();};

  let tool=canEdit?(controls.tool??'pen'):'pan';
  const drawers=new Map();
  function showDrawer() {
    for(const [id,{panel,toggle}] of drawers) {
      panel.hidden=controls.drawer!==id||(!canEdit&&id==='ink');
      toggle.setAttribute('aria-expanded',String(!panel.hidden));
    }
  }
  function drawer(id,label,icon,cls) {
    const panel=el('div',null,drawerHost,`sketch-drawer ${cls}`);
    panel.id=`sketch-${id}-drawer`;
    const toggle=button(tr(label),()=>{
      controls.drawer=controls.drawer===id?undefined:id;
      showDrawer();
    },styleTools);
    iconLabel(toggle,icon,tr(label));
    toggle.classList.add('sketch-drawer-toggle');
    toggle.setAttribute('aria-controls',panel.id);
    drawers.set(id,{panel,toggle});
    return panel;
  }
  const inkPanel=drawer('ink','Ink','brush','sketch-ink-panel');
  const library=drawer('library','Sketch library','Fabrics','sketch-library');
  drawers.get('ink').toggle.disabled=!canEdit;
  showDrawer();
  const categoryRow=el('div',null,library,'sketch-categories');
  categoryRow.setAttribute('role','group');
  categoryRow.setAttribute('aria-label',tr('Sketch library'));
  const categories=new Map(),cards=new Map();
  let category=controls.category??'garments';
  const grid=el('div',null,library,'sketch-library-grid');
  for(const [id,{label,items}] of Object.entries(sketchGroups)) {
    categories.set(id,button(tr(label),()=>{
      controls.category=category=id;
      showTool();
    },categoryRow));
    for(const [key,[name]] of Object.entries(items)) {
      const card=button(tr(name),()=>{
        chooseTool(key);
        controls.drawer=undefined;
        showDrawer();
        drawers.get('library').toggle.focus({preventScroll:true});
      },grid);
      card.disabled=!canEdit;
      const {path,w,h,mirror}=sketchStamp(key,angle);
      const preview=svgElement('svg',{viewBox:`${-w/2} ${-h/2} ${w} ${h}`,'aria-hidden':'true'});
      preview.append(svgElement('path',{d:path,...(mirror?{transform:'scale(-1 1)'}:{}),fill:'none',stroke:'currentColor','stroke-width':1.5,
        'vector-effect':'non-scaling-stroke','stroke-linejoin':'round','stroke-linecap':'round'}));
      card.prepend(preview);
      cards.set(key,{card,category:id});
    }
  }
  note(tr('Choose a garment outline, a detail or a shape.'),false,library);
  const stampActions=el('div',null,toolbar,'sketch-tool-row sketch-stamp-actions');
  const size=input(tr('Symbol size (%)'),controls.stampSize??100,'number',stampActions);
  size.min=100*stampMin;size.max=100*stampMax;size.step=5;size.disabled=!canEdit;
  size.oninput=()=>{
    const value=size.valueAsNumber;
    if(value>=Number(size.min)&&value<=Number(size.max))controls.stampSize=value;
  };
  const rotation=input(tr('Symbol rotation (°)'),controls.stampRotation??0,'number',stampActions);
  rotation.min=-180;rotation.max=180;rotation.step=1;rotation.disabled=!canEdit;
  rotation.oninput=()=>{
    const value=rotation.valueAsNumber;
    if(value>=-180&&value<=180)controls.stampRotation=value;
  };
  const quarterTurn=button(tr('Rotate 90°'),()=>{
    const angle=number(rotation.valueAsNumber,tr('Symbol rotation (°)'),-180,180)+90;
    rotation.value=String(angle>180?angle-360:angle);
    rotation.oninput();
  },stampActions);
  iconLabel(quarterTurn,'rotate',tr('Rotate 90°'));
  quarterTurn.disabled=!canEdit;
  const center=button(tr('Insert selected shape'),()=>{
    const next=newStroke([sheet[2]/2,sketchStamps[tool][4]??sheet[3]/2]);
    const shape=ink(next);
    groups.get(next.layer).append(shape);
    saveStroke(next,shape);
  },stampActions);
  const hint=el('small',null,stampActions);
  hint.setAttribute('aria-live','polite');
  const instruments=new Map();
  const cursors=new Map();
  const toolButton=(id,key,label)=>{
    const control=button(tr(label),()=>chooseTool(id),row);
    iconLabel(control,key,tr(label));
    control.title=tr(label);
    control.disabled=!canEdit&&id!=='pan';
    instruments.set(id,control);
    if(id!=='pan'&&id!=='moveInk')cursors.set(id,drawingCursor(icons[key]));
  };
  toolButton('pen','Styling','Pen');
  toolButton('anchors','select','Edit pen points');
  toolButton('pencil','pencil','Pencil');
  toolButton('brush','brush','Brush');
  toolButton('eraser','eraser','Eraser');
  toolButton('moveInk','move','Move drawing element');
  toolButton('pan','pan','Pan');
  const stampCursor=drawingCursor(icons.rectangle);
  function showTool() {
    for(const [id,control] of instruments) {
      control.classList.toggle('active',id===tool);
      control.setAttribute('aria-pressed',String(id===tool));
    }
    for(const [id,control] of categories)control.setAttribute('aria-pressed',String(id===category));
    for(const [key,{card,category:id}] of cards) {
      card.hidden=id!==category;
      card.setAttribute('aria-pressed',String(key===tool));
    }
    stampActions.hidden=!isStamp(tool);
    center.disabled=!canEdit;
    opacity.parentElement.hidden=dashStyles.hidden=!inkTools.has(tool);
    straight.parentElement.hidden=!isFreehand(tool);
    opacity.value=controls.opacity?.[tool]??Math.round(defaultOpacity(tool)*100);
    eraserSize.parentElement.hidden=tool!=='eraser';
    if(tool!=='eraser')eraserRing?.setAttribute('display','none');
    hint.textContent=isStamp(tool)?tr('{0}: click to place, or drag to resize.',tr(sketchStamps[tool][0])):'';
    svg.dataset.tool=tool;
    svg.style.setProperty('--sketch-cursor',isStamp(tool)?stampCursor:inkTools.has(tool)?'none':cursors.get(tool)??'crosshair');
    showInkCursor(cursorAt);
  }
  function chooseTool(id) {
    check(id===tool||!pen?.pending(),tr('Finish or cancel the current pen path first.'));
    if(canEdit)controls.tool=id;
    if(tool!==id)pen?.mode(id);
    tool=id;
    if(controls.drawer==='ink'&&['eraser','pan','anchors','moveInk'].includes(id)) {
      controls.drawer=undefined;
      showDrawer();
    }
    showTool();
  }
  const inkSettings=el('div',null,inkPanel,'sketch-actions sketch-ink-settings');
  const color=input(tr('Ink'),controls.color??'#172033','color',inkSettings);
  const palette=color.parentElement.nextElementSibling;
  inkPanel.append(palette);
  const chip=el('span',null,drawers.get('ink').toggle,'sketch-ink-chip');
  chip.setAttribute('aria-hidden','true');
  const updateInk=()=>{controls.color=color.value;chip.style.backgroundColor=color.value;};
  color.addEventListener('input',updateInk);
  updateInk();
  const width=input(tr('Stroke width'),controls.width??2,'number',inkSettings);
  width.min=.1;width.max=10;width.step=.1;width.disabled=!canEdit;
  if(canEdit) {
    const presets=el('div',null,inkSettings,'sketch-width-presets');
    presets.setAttribute('role','group');
    presets.setAttribute('aria-label',tr('Stroke width presets'));
    const weights=[1,2,4,8].map(value=>{
      const preset=button('',()=>{
        width.value=String(value);updateWidth();
      },presets);
      preset.setAttribute('aria-label',tr('Stroke width: {0}',value));
      preset.title=preset.getAttribute('aria-label');
      const line=el('span',null,preset);
      line.style.setProperty('--stroke-width',`${value}px`);
      return [preset,value];
    });
    function updateWidth() {
      controls.width=width.value;
      for(const [preset,value] of weights)preset.setAttribute('aria-pressed',String(value===width.valueAsNumber));
    }
    width.oninput=updateWidth;
    updateWidth();
  }
  const opacity=input(tr('Stroke opacity (%)'),100,'number',inkSettings);
  opacity.min=5;opacity.max=100;opacity.step=1;
  opacity.oninput=()=>{
    const value=opacity.valueAsNumber;
    if(value>=5&&value<=100)(controls.opacity??={})[tool]=value;
  };
  const dashStyles=el('div',null,inkSettings,'sketch-dash-styles');
  dashStyles.setAttribute('role','group');
  dashStyles.setAttribute('aria-label',tr('Stroke style'));
  const dashButtons=Object.entries(strokeStyles).map(([key,label])=>{
    const choice=button('',()=>{controls.dash=key;showDash();},dashStyles);
    choice.setAttribute('aria-label',tr(label));
    choice.title=tr(label);
    choice.disabled=!canEdit;
    const sample=svgElement('svg',{viewBox:'0 0 30 8','aria-hidden':'true'});
    const dash=strokeDash(key,2);
    sample.append(svgElement('path',{d:'M3 4H27',fill:'none',stroke:'currentColor','stroke-width':2,
      'stroke-linecap':'round',...(dash?{'stroke-dasharray':dash}:{})}));
    choice.append(sample);
    return [choice,key];
  });
  function showDash() {
    for(const [choice,key] of dashButtons)choice.setAttribute('aria-pressed',String(key===(controls.dash??'solid')));
  }
  showDash();
  const straight=input(tr('Straight stroke'),controls.straight??false,'checkbox',inkSettings);
  straight.onchange=()=>{controls.straight=straight.checked;};
  const eraserSize=input(tr('Eraser radius'),controls.eraserRadius??14,'number',styleTools);
  eraserSize.min=4;eraserSize.max=60;eraserSize.step=1;
  eraserSize.oninput=()=>{
    const value=eraserSize.valueAsNumber;
    if(value>=4&&value<=60)controls.eraserRadius=value;
  };

  const activeLayers=controls.layers??={};
  const activeLayer=select(tr('Drawing layer'),choices(sketch.layers),
    sketch.layers.find(layer=>layer.id===activeLayers[angle])?.id??sketch.layers[0].id,
    id=>{activeLayers[angle]=id;},styleTools);
  activeLayer.disabled=!canEdit;
  const viewTools=el('div',null,styleTools,'sketch-view-tools');
  const zoom=input(tr('Sketch zoom'),1,'range',viewTools);
  zoom.min=.5;zoom.max=3;zoom.step=.1;
  zoom.value=sheet[2]/(boxes[angle]??sheet)[2];
  const zoomLevel=el('span',null,viewTools,'sketch-zoom-level');
  const updateZoom=()=>{zoomLevel.textContent=`${Math.round(zoom.valueAsNumber*100)}%`;};
  const fit=button(tr('Fit sketch'),()=>{
    zoom.value=1;setBox(sheet);updateZoom();
  },viewTools);
  iconLabel(fit,'fitView',tr('Fit sketch'));
  zoom.oninput=()=>{
    const [x,y,w,h]=boxes[angle]??sheet,scale=zoom.valueAsNumber;
    const width=sheet[2]/scale,height=sheet[3]/scale;
    setBox([x+(w-width)/2,y+(h-height)/2,width,height]);
    updateZoom();
  };
  updateZoom();

  const backdrop=el('div',null,sidebar,'sketch-inspector');
  el('h3',tr('Silhouette'),backdrop);
  const preset=Object.fromEntries(Object.entries(figures).map(([key,[name]])=>[key,tr(name)]));
  const backgrounds={...(angle==='front'?{}:{'':tr('Use front silhouette preset')}),...preset,
    blank:tr('No background'),...(sketch.image?{custom:tr('Custom silhouette')}:{})};
  // Built-in silhouettes apply to all four views; only an imported image stays specific to its view.
  const shown=sketch.figure??(book.figure==='custom'?'':book.figure);
  const silhouette=select(tr('Silhouette'),backgrounds,shown,value=>edit((data,all)=>{
    if(!value)delete data.figure;
    else if(value==='custom')data.figure=value;
    else {
      all.figure=value;
      for(const page of Object.values(all.views??{}))delete page.figure;
    }
  }),backdrop);
  silhouette.disabled=!canEdit;
  for(const [group,label] of Object.entries(figureGroups)) {
    const options=document.createElement('optgroup');
    options.label=tr(label);
    options.append(...[...silhouette.options].filter(option=>figures[option.value]?.[2]===group));
    silhouette.insertBefore(options,silhouette.querySelector(':scope > option[value="blank"]'));
  }
  silhouette.value=shown;
  upload(tr('Your silhouette'),'image/png,image/jpeg,image/svg+xml,image/webp',async file=>{
    const image=await thumbnail(file);
    check(svg.isConnected,tr('Sketch changed. Reload the silhouette.'));
    edit(data=>{data.image=image;data.figure='custom';});
  },backdrop).disabled=!canEdit;
  const layers=el('div',null,sidebar,'sketch-inspector');
  el('h3',tr('Layers'),layers);
  const layerRows=sketch.layers.map(layer=>{
    const row=el('div',null,layers,'sketch-layer');
    const title=input(tr('Layer name'),layer.name,'text',row);
    const flags=el('div',null,row,'sketch-layer-flags');
    const visible=input(tr('Layer visible'),layer.visible,'checkbox',flags);
    const locked=input(tr('Layer locked'),layer.locked,'checkbox',flags);
    title.disabled=visible.disabled=locked.disabled=!canEdit;
    return {title,visible,locked};
  });
  const layerActions=el('div',null,layers,'sketch-actions');
  button(tr('Save sketch layers'),()=>edit(data=>{
    for(const [index,row] of layerRows.entries()) {
      data.layers[index].name=text(row.title.value.trim(),tr('Layer name'));
      data.layers[index].visible=row.visible.checked;
      data.layers[index].locked=row.locked.checked;
    }
    unique(data.layers,'name');
  }),layerActions).disabled=!canEdit;
  button(tr('Add sketch layer'),()=>edit(data=>{
    check(data.layers.length<64,tr('Invalid sketch layers'));
    let index=data.layers.length+1,name=tr('Sketch layer {0}',index);
    while(data.layers.some(layer=>layer.name===name))name=tr('Sketch layer {0}',++index);
    const layer={id:crypto.randomUUID(),name,visible:true,locked:false};
    data.layers.push(layer);
    activeLayers[angle]=layer.id;
  }),layerActions).disabled=!canEdit||sketch.layers.length>=64;
  if(sketch.layers.length>1)button(tr('Remove drawing layer'),()=>edit(data=>{
    const index=data.layers.findIndex(layer=>layer.id===activeLayer.value);
    check(index>=0&&data.layers.length>1,tr('Invalid sketch layers'));
    const [removed]=data.layers.splice(index,1),fallback=data.layers[0].id;
    for(const line of data.lines)if(line.layer===removed.id)line.layer=fallback;
    activeLayers[angle]=fallback;
  }),layerActions).disabled=!canEdit;
  const clear=button(tr('Clear strokes'),()=>edit(data=>{data.lines=[];}),layers);
  clear.disabled=!canEdit||!sketch.lines.length;
  const {groups,strokes}=drawSketch(svg,sketch,figureFor(book,sketch),angle);
  const pointer=(e,transform)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(transform);
  const position=e=>{
    const {x,y}=pointer(e,svg.getScreenCTM().inverse());
    return [Math.round(x*10)/10,Math.round(y*10)/10];
  };
  function hitStroke([x,y],matches=()=>true,reach=14) {
    let nearest=-1,distance=reach;
    const toSketch=svg.getScreenCTM().inverse();
    for(let index=sketch.lines.length-1;index>=0;index--) {
      const line=sketch.lines[index],layer=sketch.layers.find(item=>item.id===line.layer);
      if(!layer.visible||layer.locked||!matches(line,index))continue;
      if(isStamp(line.tool)||isPenPath(line)) {
        const shape=strokes[index],matrix=toSketch.multiply(shape.getScreenCTM());
        const length=shape.getTotalLength();
        const segments=Math.max(16,Math.ceil(length*(line.scale??1)/4));
        for(let step=0;step<=segments;step++) {
          const point=shape.getPointAtLength(length*step/segments);
          const sample=new DOMPoint(point.x,point.y).matrixTransform(matrix);
          const d=Math.hypot(x-sample.x,y-sample.y);
          if(d<distance){distance=d;nearest=index;}
        }
        continue;
      }
      const points=line.points;
      for(let i=1;i<points.length;i++) {
        const [ax,ay]=points[i-1],[bx,by]=points[i],dx=bx-ax,dy=by-ay;
        const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
        const d=Math.hypot(x-(ax+t*dx),y-(ay+t*dy));
        if(d<distance){distance=d;nearest=index;}
      }
    }
    return nearest;
  }
  function newStroke(origin) {
    const layer=sketch.layers.find(layer=>layer.id===activeLayer.value);
    check(!layer.locked,tr('Drawing layer is locked'));
    check(layer.visible,tr('Drawing layer is hidden'));
    const thickness=number(width.valueAsNumber,tr('Thickness'),.1,10);
    const next={tool,layer:layer.id,width:thickness*(tool==='brush'?3:1),color:color.value,points:[origin]};
    if(isStamp(tool)) {
      const {angle:stampAngle}=sketchStamp(tool,angle);
      if(stampAngle)next.stampAngle=stampAngle;
      next.scale=number(size.valueAsNumber,tr('Symbol size (%)'),100*stampMin,100*stampMax)/100;
      const degrees=number(rotation.valueAsNumber,tr('Symbol rotation (°)'),-180,180);
      if(degrees)next.rotation=degrees;
    }
    if(isFreehand(tool)||tool==='pen')next.opacity=number(opacity.valueAsNumber,tr('Stroke opacity (%)'),5,100)/100;
    if(inkTools.has(tool)&&controls.dash&&controls.dash!=='solid')next.dash=controls.dash;
    return next;
  }
  function saveStroke(next,shape) {
    try {edit(data=>data.lines.push(next),false);}
    catch(error){shape.remove();throw error;}
    shape.dataset.strokeIndex=strokes.length;
    strokes.push(shape);
    clear.disabled=false;
  }
  const clamp=coords=>coords.map((value,i)=>Math.max(0,Math.min(sheet[i+2],value)));
  const eraserRing=svgElement('circle',{class:'sketch-eraser-ring',display:'none','aria-hidden':'true'});
  svg.append(eraserRing);
  // Live ink cursor: the tip shows the real width, colour and opacity, the sample the stroke style.
  const inkCursor=svgElement('g',{class:'sketch-ink-cursor',display:'none','aria-hidden':'true'});
  let cursorAt;
  function showInkCursor(at) {
    cursorAt=at;
    if(!at||!canEdit||!inkTools.has(tool)||!Number.isFinite(width.valueAsNumber)){inkCursor.setAttribute('display','none');return;}
    const px=1/(svg.getScreenCTM()?.a||1),[x,y]=at;
    const stroke=width.valueAsNumber*(tool==='brush'?3:1),radius=stroke/2;
    const alpha=Math.max(5,Math.min(100,opacity.valueAsNumber||100))/100;
    const dash=strokeDash(controls.dash,stroke),reach=Math.max(radius,3*px)+7*px;
    inkCursor.dataset.tool=tool;
    inkCursor.dataset.dash=controls.dash??'solid';
    inkCursor.replaceChildren(
      svgElement('circle',{cx:x,cy:y,r:radius,fill:color.value,opacity:alpha,class:'sketch-ink-tip'}),
      svgElement('circle',{cx:x,cy:y,r:Math.max(radius,3*px),class:'sketch-ink-ring'}),
      svgElement('path',{class:'sketch-ink-cross',d:`M${x-reach-6*px} ${y}h${6*px}M${x+reach} ${y}h${6*px}`+
        `M${x} ${y-reach-6*px}v${6*px}M${x} ${y+reach}v${6*px}`}),
      svgElement('path',{class:'sketch-ink-sample',d:`M${x+reach+4*px} ${y+reach+4*px}h${Math.max(34*px,stroke*10)}`,
        stroke:color.value,'stroke-width':stroke,opacity:alpha,...(dash?{'stroke-dasharray':dash}:{})}));
    inkCursor.setAttribute('display','inline');
  }
  showTool();
  pen=sketchPen(svg,toolbar,{clamp,hit:hitStroke,read:index=>sketch.lines[index],
    newLine:origin=>({...newStroke(origin),tool:'bezier',points:[],handles:[],closed:false}),
    save:next=>{
      const shape=ink(next);groups.get(next.layer).append(shape);
      saveStroke(next,shape);
    },
    replace:(index,next)=>{
      edit(data=>{data.lines[index]=next;},false);
      strokes[index].setAttribute('d',penPath(next));
    },canEdit});
  pen.mode(tool);
  svg.append(inkCursor);
  const penTool=()=>tool==='pen'||tool==='anchors';
  let line,stroke,panning,moving,erasing,straightGesture;
  function showEraser([x,y],radius) {
    const valid=radius>=4&&radius<=60;
    eraserRing.setAttribute('display',valid?'inline':'none');
    if(!valid)return;
    eraserRing.setAttribute('cx',x);
    eraserRing.setAttribute('cy',y);
    eraserRing.setAttribute('r',radius);
  }
  function eraseTo(origin) {
    const [x,y]=origin,[startX,startY]=erasing.last,dx=x-startX,dy=y-startY;
    const {radius,indices,boxes}=erasing;
    const steps=Math.max(1,Math.min(64,Math.ceil(Math.hypot(dx,dy)/radius)));
    for(let i=1;i<=steps;i++) {
      const a=startX+dx*i/steps,b=startY+dy*i/steps;
      const index=hitStroke([a,b],(line,index)=>{
        const [left,top,right,bottom]=boxes[index];
        return !indices.has(index)&&a>=left-radius&&a<=right+radius&&b>=top-radius&&b<=bottom+radius;
      },radius);
      if(index<0)continue;
      indices.add(index);
      strokes[index].classList.add('sketch-erasing');
    }
    erasing.last=origin;
  }
  svg.onpointerdown=guard(e=>{
    if(!e.isPrimary||e.button!==0)return;
    if(tool==='pan') {
      const transform=svg.getScreenCTM().inverse();
      panning={origin:pointer(e,transform),box:boxes[angle]??sheet,transform};
      svg.setPointerCapture(e.pointerId);svg.classList.add('sketch-dragging');
      return;
    }
    const origin=position(e),[x,y]=origin;
    if(!e.target.closest('[data-anchor-index]')&&(x<0||y<0||x>sheet[2]||y>sheet[3]))return;
    if(penTool()){pen.down(e,origin);return;}
    if(tool==='eraser') {
      const radius=number(eraserSize.valueAsNumber,tr('Eraser radius'),4,60);
      const matrix=svg.getScreenCTM().inverse();
      const boxes=strokes.map(shape=>{
        const box=shape.getBoundingClientRect();
        const start=pointer({clientX:box.left,clientY:box.top},matrix);
        const end=pointer({clientX:box.right,clientY:box.bottom},matrix);
        return [start.x,start.y,end.x,end.y];
      });
      erasing={last:origin,radius,indices:new Set(),boxes};
      svg.setPointerCapture(e.pointerId);
      showEraser(origin,radius);
      eraseTo(origin);
      return;
    }
    if(tool==='moveInk') {
      const index=hitStroke(origin);
      if(index<0)return;
      const shape=strokes[index],points=sketch.lines[index].points;
      const bounds=[0,1].map(axis=>{
        const coordinates=points.map(point=>point[axis]);
        return [Math.min(0,-Math.min(...coordinates)),Math.max(0,sheet[axis+2]-Math.max(...coordinates))];
      });
      moving={index,origin,shape,bounds,offset:[0,0],transform:shape.getAttribute('transform')};
      svg.setPointerCapture(e.pointerId);svg.classList.add('sketch-dragging');
      return;
    }
    line=newStroke(origin);
    straightGesture=isFreehand(tool)&&(straight.checked||e.shiftKey);
    stroke=ink(line);groups.get(activeLayer.value).append(stroke);svg.setPointerCapture(e.pointerId);
  });
  svg.onpointermove=guard(e=>{
    if(!e.isPrimary)return;
    showInkCursor(e.pointerType==='touch'?undefined:position(e));
    if(penTool()){pen.move(e,position(e));return;}
    if(tool==='eraser') {
      const origin=position(e);
      showEraser(origin,erasing?.radius??eraserSize.valueAsNumber);
      if(erasing&&svg.hasPointerCapture(e.pointerId))eraseTo(origin);
      return;
    }
    if(panning&&svg.hasPointerCapture(e.pointerId)) {
      const {x,y}=pointer(e,panning.transform),[left,top,w,h]=panning.box;
      setBox([left+panning.origin.x-x,top+panning.origin.y-y,w,h]);
      return;
    }
    if(!svg.hasPointerCapture(e.pointerId))return;
    if(moving) {
      moving.offset=position(e).map((value,axis)=>{
        const [min,max]=moving.bounds[axis];
        return Math.max(min,Math.min(max,value-moving.origin[axis]));
      });
      if(e.shiftKey) {
        const [dx,dy]=moving.offset;
        moving.offset=Math.abs(dx)>=Math.abs(dy)?[dx,0]:[0,dy];
      }
      moving.shape.setAttribute('transform',`translate(${moving.offset.join(' ')}) ${moving.transform??''}`);
      return;
    }
    if(!line||line.points.length>=8192)return;
    const [x,y]=position(e);
    if(isStamp(line.tool)) {
      const {w,h,mirror}=sketchStamp(line.tool,line.stampAngle),[[left,top]]=line.points;
      const radius=Math.hypot(x-left,y-top);
      if(radius<3)return;
      line.scale=Math.max(stampMin,Math.min(stampMax,Math.round(200*radius/Math.max(w,h))/100));
      placeStamp(stroke,line,mirror);
      return;
    }
    if(straightGesture)line.points[1]=clamp([x,y]);
    else line.points.push(clamp([x,y]));
    stroke.setAttribute('points',line.points.join(' '));
  });
  const endDrag=()=>{
    if(moving) {
      if(moving.transform===null)moving.shape.removeAttribute('transform');
      else moving.shape.setAttribute('transform',moving.transform);
    }
    if(erasing)for(const index of erasing.indices)strokes[index].classList.remove('sketch-erasing');
    panning=moving=erasing=undefined;
    svg.classList.remove('sketch-dragging');
  };
  svg.onlostpointercapture=()=>{
    pen.lost();
    if(line){line=null;stroke.remove();}
    endDrag();
  };
  svg.onpointerleave=()=>{
    pen.leave();
    eraserRing.setAttribute('display','none');
    showInkCursor();
  };
  svg.onpointerup=guard(e=>{
    if(!svg.hasPointerCapture(e.pointerId))return;
    if(penTool()){pen.up();return;}
    if(erasing) {
      const {indices}=erasing;
      endDrag();
      if(indices.size)edit(data=>{data.lines=data.lines.filter((_,index)=>!indices.has(index));});
      return;
    }
    if(panning){endDrag();return;}
    if(moving) {
      const {index,offset:[dx,dy]}=moving;
      endDrag();
      if(dx||dy)edit(data=>{
        data.lines[index].points=data.lines[index].points.map(([x,y])=>[x+dx,y+dy]);
      });
      return;
    }
    if(!line)return;
    const next=line;line=null;
    if(!isStamp(next.tool)&&next.points.length===1){stroke.remove();return;}
    saveStroke(next,stroke);
  });
  const footer=el('div',null,view,'sketch-footer');
  note(tr('Use the pencil or brush for freehand strokes.'),false,footer);
  const actions=el('div',null,footer,'sketch-actions');
  const serialize=()=>new XMLSerializer().serializeToString(renderedSheet(book,angle));
  const exportSketch=button(tr('Export sketch as SVG'),()=>download(
    angle==='front'?tr('Sketch.svg'):tr('Sketch - {0}.svg',tr(sketchAngles[angle])),serialize()),actions);
  iconLabel(exportSketch,'save-project',tr('Export sketch as SVG'));
  exportSketch.disabled=!canExport;
  const pin=button(tr('Pin to moodboard'),async()=>{
    const image=await thumbnail(new Blob([serialize()],{type:'image/svg+xml'}));
    check(svg.isConnected,tr('The project has changed'));
    const name=angle==='front'?tr('Sketch'):`${tr('Sketch')} · ${tr(sketchAngles[angle])}`;
    change(s=>activeProject(s.workshop).board.push({id:crypto.randomUUID(),kind:'image',name,note:'',image}));
    navigate('Workshop','Moodboard');
  },actions);
  iconLabel(pin,'Workshop',tr('Pin to moodboard'));
  pin.disabled=!canEdit;
  const providers=canEdit&&canExport;
  for(const [key,name] of Object.entries({sketchToPattern:tr('Pattern from sketch'),texture:tr('Generate texture'),
    embroidery:tr('Generate embroidery'),render:tr('Render sketch')}))if(providers&&available(key))button(name,async()=>{
    const result=await provide(key,{svg:serialize()});
    check(svg.isConnected,tr('Project changed since the request'));
    if(key==='sketchToPattern')return importPattern(result);
    validateImage(result);await decoded(result);
    change(s=>activeProject(s.workshop).board.push({id:crypto.randomUUID(),kind:'image',name,note:'',image:result}));
  },actions);
}

export function boardBeside(root,svg,change) {
  const w=root.studio.workshop,project=activeProject(w);
  const owners=[project,...w.collections.filter(c=>c.id===project.collectionId)];
  if(!owners.some(o=>o.board.length))return;
  const list=Object.fromEntries(owners.map(o=>[o.id,o.name]));
  const owner=owners.find(o=>o.id===root.studio.boardBeside);
  select(tr('Side-by-side moodboard'),{'':tr('Hidden'),...list},owner?.id??'',id=>change(s=>{s.boardBeside=id;}));
  if(!owner)return;
  const row=el('div',null,svg.parentElement,'side-board');
  svg.before(row);row.append(svg);
  const cards=el('div',null,row,'inspirations');
  for(const entry of owner.board) {
    const box=el('article',null,cards,'atelier-card');
    if(entry.kind==='image'){const image=el('img',null,box);image.src=entry.image;image.alt=entry.name;}
    if(entry.kind==='color')el('div',null,box,'swatch').style.backgroundColor=entry.color;
    el('strong',entry.name,box);note(entry.note,false,box);
  }
}
