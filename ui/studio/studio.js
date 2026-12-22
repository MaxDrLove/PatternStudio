import {tr,localized,setLocale} from './i18n.js';
import {check,number,text,units,nativeFields,fields,unique,validateCatalog,convertSize,
  applyRow,migrateModel,validateModel,lengths} from './library.js';
import {point,command,piece,end,arc,contour,bounds,constrain,validatePieces,validateMarkings,removePiece} from './geometry.js';
import {draft,templates,options,dimensions,rotate,construct,pack,relativeMark,retainFinishes,defaultsFor,circumferenceKeys} from './construction.js';
import {gradedRows,baseSizeRow,pomTable,patternSource,geometryKey,reconcileNative,freeDesign,nativeEase,garmentMeasures,measurePiece,customMeasureSegment} from './grading.js';
import {builder} from './builder.js';
import {sampleFabric,materials,materialKey,fabricStructures,validateFabric,calculateFabricCalibration,nest,nestInWorker,checkLayout,fabricMeters,cutSpec} from './cutting.js';
import {mannequinMesh,staticMesh,importMesh,disposeObject} from './mannequin.js';
import {mannequinEditor} from './mannequinView.js';
import {mountScene} from './scene.js';
import {fit,mapColors,renderFit,validateFitSettings} from './fitting.js';
import {workerTask} from './workerTask.js';
import {readDxf,exportSvg,importSvg,drawing,drawMeasurements,svgElement,pathData} from './exchange.js';
import {evaluatedMarkings} from './exchangeData.js';
import {exportDxf,layers as dxfLayers} from './dxf.js';
import {exportPlt,readPlt} from './plotter.js';
import {showPrint} from './printing.js';
import {showWorkshopPack} from './workshopPack.js';
import {addFittingNote,fittingNotes,removeFittingNote} from './fittingNotes.js';
import {csv,guides,knownMeasurements,validateDefinitions,definitionsCsv,readDefinitions,standardCsv,readStandard} from './measurements.js';
import {clientPanel} from './clients.js';
import {thumbnail} from './media.js';
import {activeProject,openProject,createProject,addExamples,invalidateFabricLayouts,
  saveVersion,restoreVersion,compareVersion,removeProject} from './workshop.js';
import {workshopSection,workshopView,dashboardView} from './workshopView.js';
import {productionCutting} from './productionCutting.js';
import {sketchView,boardBeside} from './styling.js';
import {cadTools,foldout} from './cad.js';
import {seamEditor,sewingGuidePage,notchCheckSection} from './sewing.js';
import {threadPage,colorField,projectThread,threadCatalog,threadSpecification} from './threads.js';
import {embroideryPage,digitizeEmbroidery,embroideryOverlay,embroideryPlacementLimit} from './embroidery.js';
import {overlockerPage} from './overlocker.js';
import {fabricTypes,fabricGroups,fabricStyleOptions,fabricColors,fabricWeaves,catalogFabric,savedFabricType,savedFabricPreview,
 fabricPattern,fabricStructureAllowed,fabricTexture,yardRows,yards} from './textileLibrary.js';
import {openProjector} from './projector.js';
import {appearance,colorways,drapeEmbroidery,surfaceControls} from './surface.js';
import {available,allowed,roles,roleOf} from './providers.js';
import {collaborationPage} from './collaboration.js';
import {techPage} from './techpack.js';
import {prepareProject,projectLocale,serializeProject,validateProject} from './projectCore.js';
import {starterProject} from './starter.js';
import {refreshNotches} from './formula.js';
import {$,pretty,pairs,choices,status,guard,el,note,button,input,lengthInput,changeLengthUnit,select,editor,table,upload,configureMenus,iconLabel} from './controls.js';

const side=$('aside'), view=$('section'), bridge=window.chrome?.webview;
const workspace=$('main'),splitter=$('#sidebar-resizer');
const mobileWorkspace=matchMedia('(max-width:670px)');
const sidebarSizes={x:0,y:0};
const tabs={'Dashboard':dashboardPage,
  'Project':projectPage,'Workshop':managementPage,'Sizing':standardsPage,'Measurements':modelsPage,'2D pattern':patternPage,
  'Grading':gradePage,'Fabrics':fabricPage,'Threads':threadsPage,'3D mannequin':mannequinPage,'Fitting':fitPage,
  'Cutting':cutPage,'Validation':validationPage,'Sewing':sewingPage,'Styling':stylingPage,
  'Embroidery':embroideryDesigner,'Overlocker':overlockerDesigner,
  'Tech pack':()=>techPage(project,{change,download,view,navigate,displayUnits,
    allowExport:allowed(studio(),'export'),canEdit:allowed(studio(),'edit')}),
  'Revisions':revisionsPage};
const navSections={
  Home:['Dashboard'],
  Design:['Project','Measurements','Sizing','2D pattern','Fabrics','Threads','Styling','Embroidery'],
  Fit:['3D mannequin','Fitting','Validation'],
  Production:['Grading','Cutting','Sewing','Overlocker','Tech pack','Workshop','Revisions']
};
const advancedTabs=new Set(['Grading','Cutting','Tech pack']);
const session=crypto.randomUUID();
let project, tab='Dashboard', selection, tableId, sizingLabel, activeView, currentGrades=[],fitComparison,fitRevisionComparison;
let projectRevision=0,cutTask,cutSelection,pendingGradeEdit,disposeRollComparison;
let systemPrint=false,nativeHost=false,openingRevision;
const printPattern=()=>systemPrint?bridge.postMessage('print-pattern'):window.print();
const past=[],future=[];
const draftViewports=new Map();
const cuttingDrafts=new Map();
let sketchSession;
let catalogPick,catalogVariant={},savedFabricDraft,libraryCategory='mine',libraryQuery='';
let textilePreview={};
const solvedFits=new Map();
const solvedGrades=new Map();
function gradingInput(doc,grade=doc.studio.grade,rules=doc.studio.rules,customMeasures=doc.studio.customMeasures??[]) {
  const {studio:s,pieces,ease,locale}=doc;
  const {client,mesh,...body}=s.models.find(item=>item.id===s.modelId);
  return {pieces,ease,locale,studio:{grade,rules,modelId:s.modelId,models:[body],
    catalog:{standards:s.catalog.standards.filter(chart=>chart.id===grade?.chart)},
    resolved:s.resolved,design:s.design,seams:s.seams,markings:s.markings,customMeasures}};
}
function requestGrades(input,key=JSON.stringify(input)) {
  const cached=solvedGrades.get(key);
  if(cached)return {promise:Promise.resolve(cached),cancel:()=>{}};
  const task=workerTask(new Worker(new URL('./cutting.worker.js',import.meta.url),{type:'module'}),
    {grade:input,locale:input.locale});
  return {cancel:task.cancel,promise:task.promise.then(rows=>{
    solvedGrades.set(key,rows);
    if(solvedGrades.size>4)solvedGrades.delete(solvedGrades.keys().next().value);
    return rows;
  })};
}
function requestLayout(doc,graded,fabric,quantity,options,onProgress) {
  let task,cancelled=false;
  const promise=(async()=>{
    let rows;
    if(graded) {
      task=requestGrades(gradingInput(doc));
      rows=await task.promise;
    } else rows=[{pieces:doc.pieces,markings:doc.studio.markings,label:doc.garment_name}];
    if(cancelled)throw new DOMException('Cancelled','AbortError');
    check(rows.length,tr('Generate the batch grading first.'));
    task=nestInWorker(rows.map(row=>({...row,quantity})),fabric,options,onProgress,doc.locale);
    return task.promise;
  })();
  return {promise,cancel(){cancelled=true;task?.cancel();}};
}
const unitLabels=localized(()=>({cm:'cm',mm:'mm',in:tr('inches')}));
const measureOptions=localized(()=>({edges:tr('Segment arrows'),dimensions:tr('Width × height'),perimeter:tr('Perimeter'),
  allowances:tr('Seam allowances'),selected_only:tr('Selected only')}));
let measureOptionsOpen=true;
const studio=()=>project.studio;
const model=()=>studio().models.find(m=>m.id===studio().modelId);
const fabric=()=>studio().fabrics.find(f=>f.id===studio().fabricId);
function selectFabric(state,id) {
  if(state.fabricId!==id){state.fabricId=id;state.layout=null;}
  state.variantId='';state.simulation.map='fabric';
}
function clearFabricDraft() {
  catalogPick=undefined;catalogVariant={};savedFabricDraft=undefined;
  delete textilePreview.fabric;
  textilePreview.map='fabric';
}
function chooseProjectFabric(id) {
  clearFabricDraft();
  const s=studio();
  if(allowed(s,'edit')&&(id!==s.fabricId||s.variantId||s.simulation.map&&s.simulation.map!=='fabric'))
    change(state=>selectFabric(state,id));
  else render();
}
function previewThreadColor(color) {
  textilePreview.threadColor=color;
  textilePreview.map='fabric';
}
const displayLength=mm=>+(mm/(10*units[project.unit])).toFixed(4);
function markProjectChanged() {
  projectRevision++;
  cutTask?.cancel();
  cutTask=null;
  bridge?.postMessage('studio-dirty');
}
let refreshUnits,prepareUnits;
function displayUnits(draw) {
  refreshUnits=draw;
  draw();
}
function workspaceAxis(){return mobileWorkspace.matches?'y':'x';}
function setSidebarSize(size,remember=true) {
  const axis=workspaceAxis(),minimum=axis==='x'?240:160;
  const maximum=Math.max(minimum,Math.min(axis==='x'?640:520,
    axis==='x'?workspace.clientWidth-328:workspace.clientHeight-128));
  const clamped=Math.round(Math.max(minimum,Math.min(maximum,size)));
  if(remember)sidebarSizes[axis]=clamped;
  workspace.style.setProperty(axis==='x'?'--sidebar-width':'--sidebar-height',`${clamped}px`);
  splitter.setAttribute('aria-orientation',axis==='x'?'vertical':'horizontal');
  splitter.setAttribute('aria-valuemin',minimum);
  splitter.setAttribute('aria-valuemax',maximum);
  splitter.setAttribute('aria-valuenow',clamped);
}
function refreshSplitter() {
  const axis=workspaceAxis();
  const compact=tab==='Dashboard'||tab==='Styling',length=axis==='x'?workspace.clientWidth:workspace.clientHeight;
  setSidebarSize(sidebarSizes[axis]||(compact?(axis==='x'?Math.min(length*.24,310):160):length*.3),false);
}
splitter.onpointerdown=event=>{
  if(!event.isPrimary||event.button!==0)return;
  splitter.setPointerCapture(event.pointerId);
  document.body.classList.add('resizing-sidebar');
  event.preventDefault();
};
splitter.onpointermove=event=>{
  if(!splitter.hasPointerCapture(event.pointerId))return;
  const bounds=workspace.getBoundingClientRect();
  setSidebarSize(workspaceAxis()==='x'?event.clientX-bounds.left:event.clientY-bounds.top);
};
for(const name of ['pointerup','pointercancel','lostpointercapture'])
  splitter.addEventListener(name,()=>document.body.classList.remove('resizing-sidebar'));
splitter.onkeydown=event=>{
  const axis=workspaceAxis(),step=event.shiftKey?64:24;
  const size=Number(splitter.getAttribute('aria-valuenow'));
  if(event.key==='Home')setSidebarSize(0);
  else if(event.key==='End')setSidebarSize(Number(splitter.getAttribute('aria-valuemax')));
  else if(axis==='x'&&event.key==='ArrowLeft')setSidebarSize(size-step);
  else if(axis==='x'&&event.key==='ArrowRight')setSidebarSize(size+step);
  else if(axis==='y'&&event.key==='ArrowUp')setSidebarSize(size-step);
  else if(axis==='y'&&event.key==='ArrowDown')setSidebarSize(size+step);
  else return;
  event.preventDefault();
};
mobileWorkspace.addEventListener('change',refreshSplitter);
window.addEventListener('resize',refreshSplitter);
refreshSplitter();
// Convert the mounted fields, not the project geometry or unsaved drafting program.
function changeUnit(unit) {
  try {
    check(Object.hasOwn(units,unit),tr('Unknown unit'));
    if(unit===project.unit)return;
    const pending=prepareUnits?.();
    changeLengthUnit(side,unit);
    project.unit=unit;
    markProjectChanged();
    refreshUnits?.(pending);
  } finally {
    for(const field of document.querySelectorAll('#units,[data-unit-selector]'))field.value=project.unit;
  }
}
const provenance=record=>`${record.name||''} · ${record.version} · ${record.source} · `+
  ({estimated:tr('ESTIMATE'),custom:tr('Custom'),licensed:tr('License declared · not verified')})[record.status];
function download(name,contents) {
  check(allowed(studio(),'export'),tr('Export not allowed for this block or role'));
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([contents],{type:'application/octet-stream'}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
const validateWorkspace=(inactive=false)=>validateProject(project,inactive);
function change(action,refresh=true,permission='edit') {
  check(allowed(studio(),permission),tr('Your role does not allow this change. Check Revisions.'));
  const before=project,oldSelection=selection,oldTable=tableId;
  project=structuredClone(before);
  let fabricChanged=false,threadChanged=false;
  try {
    action(studio(),project);
    const s=studio();
    const same=before.studio.workshop.activeId===s.workshop.activeId;
    if(same&&s.embroideryPlacements?.length) {
      const pieceIds=new Set(project.pieces.map(piece=>piece.id));
      const removed=new Set(before.pieces.filter(piece=>!pieceIds.has(piece.id)).map(piece=>piece.id));
      if(removed.size)s.embroideryPlacements=s.embroideryPlacements.filter(placement=>!removed.has(placement.piece));
    }
    fabricChanged=same&&before.studio.fabricId!==s.fabricId;
    threadChanged=same&&(before.studio.threadId!==s.threadId||
      s.threadId?.startsWith('custom-')&&projectThread(before.studio)?.color!==projectThread(s)?.color);
    if(threadChanged)s.simulation.map='fabric';
    if(same&&(s.layout||s.layouts?.length)&&
      (before.studio.fabricId!==s.fabricId||geometryKey(before)!==geometryKey(project)||
      JSON.stringify([before.studio.grade,before.studio.rules,before.studio.markings,before.studio.catalog])!==
        JSON.stringify([s.grade,s.rules,s.markings,s.catalog]))) {
      s.layout=null;s.layouts=[];
    }
    const versions=activeProject(s.workshop).versions??[];
    if(same&&permission==='edit'&&versions[0]?.id===activeProject(before.studio.workshop).versions?.[0]?.id&&
      !versions.some(v=>v.session===session)&&compareVersion(before,project).length)
      saveVersion(project,tr('Session start'),before,session);
    validateWorkspace();
  } catch(error) { project=before;selection=oldSelection;tableId=oldTable;throw error; }
  if(fabricChanged)clearFabricDraft();
  if(threadChanged)previewThreadColor(undefined);
  markProjectChanged();
  past.push({project:before,permission}); if(past.length>20) past.shift();future.length=0;
  currentGrades=[];
  if(refresh) render();
  else {$('#undo').disabled=false;$('#redo').disabled=true;}
}
function history(from,to) {
  if(!from.length)return;
  const {permission}=from.at(-1);
  check(allowed(studio(),permission),tr('Your role cannot modify history'));
  const {measurement_display,unit,locale}=project,id=studio().workshop.activeId;
  const {preferences,role,managed}=studio().workshop;
  to.push({project,permission});project=from.pop().project;
  if(id!==studio().workshop.activeId)selection=tableId=undefined;
  clearFabricDraft();previewThreadColor(undefined);
  Object.assign(studio().workshop,{preferences,role,managed});
  Object.assign(project,{measurement_display,unit,locale});
  currentGrades=[];markProjectChanged();render();
}
function deleteSelectedPiece() {
  const id=selection;
  check(project.pieces.some(item=>item.id===id),tr('Piece not found'));
  if(!confirm(tr('Delete this piece and its linked seams, markings and grading rules?')))return;
  change((state,doc)=>{
    doc.pieces=removePiece(doc.pieces,id);
    state.seams=state.seams.filter(seam=>seam.a?.[0]!==id&&seam.b?.[0]!==id);
    state.markings=state.markings.filter(mark=>mark.piece!==id);
    state.rules=state.rules.filter(rule=>rule.piece!==id);
    if(state.design?.constraints)delete state.design.constraints[id];
    for(const [name,ids] of Object.entries(state.groups??{}))
      state.groups[name]=ids.filter(pieceId=>pieceId!==id);
    selection=doc.pieces[0].id;
    state.layout=null;state.layouts=[];
  });
}
function render(start) {
  disposeRollComparison?.();disposeRollComparison=undefined;
  const previous=activeView?.cameraState?.(),sceneKey=activeView?.key;
  activeView?.dispose();activeView=null;
  refreshUnits=prepareUnits=undefined;
  const scroll=side.scrollTop;
  side.replaceChildren();view.replaceChildren();view.className='';
  const s=studio(),w=s.workshop;
  if(textilePreview.projectId!==w.activeId) {
    textilePreview={projectId:w.activeId};
    clearFabricDraft();
  }
  configureMenus({...w.preferences,locale:project.locale},(key,value)=>{
    const preferences=studio().workshop.preferences??={};
    preferences[key]=value;
    if(key==='locale') {
      project.locale=value;
      if(nativeHost)bridge.postMessage(`locale:${value}`);
    }
    markProjectChanged();
    if(key==='theme'){document.body.dataset.theme=value;activeView?.theme?.();}
    else render();
  });
  splitter.setAttribute('aria-label',tr('Resize sidebar'));
  const beginner=w.preferences?.mode==='beginner';
  if(beginner&&advancedTabs.has(tab))tab='Project';
  refreshSplitter();
  const unit=$('#units');
  unit.setAttribute('aria-label',tr('Display units'));
  unit.replaceChildren();
  for(const key of Object.keys(units))el('option',tr(key),unit).value=key;
  unit.value=project.unit;
  unit.onchange=guard(()=>changeUnit(unit.value));
  $('#role').textContent=roles[roleOf(s)];
  const title=$('#title');
  title.title=title.textContent=[...new Set([activeProject(w).name,project.garment_name,model().name])].join(' · ');
  $('#print').disabled=!allowed(s,'export');
  $('#undo').disabled=!past.length||!allowed(s,past.at(-1).permission);
  $('#redo').disabled=!future.length||!allowed(s,future.at(-1).permission);
  for(const group of $('nav').querySelectorAll('.nav-group')) {
    const name=group.dataset.section;
    group.setAttribute('aria-label',tr(`${name} navigation`));
    group.querySelector('.nav-group-label').textContent=tr(name);
    group.hidden=!group.querySelector('button[data-page]:not([hidden])');
  }
  for(const b of $('nav').querySelectorAll('button[data-page]')) {
    const name=b.dataset.page;
    b.hidden=beginner&&advancedTabs.has(name);
    const label=tr(name);
    iconLabel(b,name,label);b.title=label;b.setAttribute('aria-label',label);
    b.classList.toggle('active',name===tab);
    if(name===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  }
  if(tab!=='Embroidery')el('h2',tr(tab));
  status(tr('Save project writes changes to disk. Apply to pattern keeps them in this session.'));
  if(!allowed(s,'edit')&&tab!=='Revisions'&&tab!=='Embroidery')
    note(tr('Read-only design. See Revisions for permissions and comments.'));
  function restoreScene() {
    if(activeView?.cameraState) {
      activeView.key=JSON.stringify([w.activeId,tab,activeView.key]);
      if(previous&&activeView.key===sceneKey)activeView.restore(previous);
    }
    side.scrollTop=scroll;
  }
  if(tab==='Fitting')fitPage(restoreScene);
  else {tabs[tab](start);restoreScene();}
}
function navigate(name,section) {
  if(section)workshopSection(section);
  if(name!=='Fitting'){fitComparison=undefined;fitRevisionComparison=undefined;armEmbroidery=false;}
  tab=name;side.scrollTop=view.scrollTop=0;render();
}
function sewingPage() {
  sewingGuidePage(project,{view,sidebar:side,change,navigate,displayUnits,allowExport:allowed(studio(),'export')});
}
let embroideryWorkspace,armEmbroidery=false;
function embroideryDesigner() {
  const s=studio(),thread=projectThread(s),id=s.workshop.activeId;
  if(embroideryWorkspace?.id!==id)embroideryWorkspace={id};
  embroideryPage({view,workspace:embroideryWorkspace,design:s.embroidery,threadColor:thread?.color,download,
    fabricName:fabric().name,threadDescription:thread&&threadSpecification(thread),
    editable:allowed(s,'edit'),canExport:allowed(s,'export'),
    place:()=>{armEmbroidery=true;navigate('Fitting');},
    save:(design,selected=embroideryWorkspace.selected)=>{
      digitizeEmbroidery(design);
      change(state=>{state.embroidery=design;},false);
      embroideryWorkspace.selected=selected;
      const scroll=view.scrollTop;
      render();view.scrollTop=scroll;
    }});
}
function overlockerDesigner() {
  const s=studio();
  showTextileSelection(projectThread(s));
  overlockerPage({side,view,setup:s.overlocker,download,editable:allowed(s,'edit'),canExport:allowed(s,'export'),
    save:setup=>change(state=>{state.overlocker=setup;})});
}
function showTextileSelection(thread) {
  note(tr('Selected fabric: {0}',fabric().name),false,side);
  if(thread)note(`${tr('Selected thread')}: ${threadSpecification(thread)}`,false,side);
}
function init({project:incoming,estimates,start,selectedIndex,target,systemPrint:canSystemPrint},snapshot=false) {
  const previous={project,selection,tab,systemPrint,cutSelection};
  const previousLocale=project?.locale??'en-US';
  let documentText;
  try {
    setLocale(projectLocale(incoming));
    prepareProject(incoming,estimates);
    const piece=incoming.pieces[selectedIndex]?.id??incoming.studio.selectedPiece;
    if(snapshot)documentText=serializeProject(incoming,piece);
    textilePreview={};
    clearFabricDraft();
    project=incoming;selection=piece;tab='Dashboard';systemPrint=canSystemPrint===true;cutSelection=undefined;
    if(!start)render();
  } catch(error) {
    setLocale(previousLocale);
    if(project===incoming&&project!==previous.project) {
      ({project,selection,tab,systemPrint,cutSelection}=previous);
      if(project)render();
    }
    throw error;
  }
  cutTask?.cancel();cutTask=null;disposeRollComparison?.();disposeRollComparison=undefined;
  for(const rows of [past,future,currentGrades])rows.length=0;
  solvedGrades.clear();solvedFits.clear();draftViewports.clear();
  sketchSession=undefined;
  armEmbroidery=false;
  fitComparison=fitRevisionComparison=tableId=sizingLabel=undefined;
  pendingGradeEdit=undefined;$('#apply').disabled=false;
  $('#undo').disabled=$('#redo').disabled=true;
  side.scrollTop=view.scrollTop=0;projectRevision++;
  document.documentElement.lang=project.locale;
  if(nativeHost)bridge.postMessage(`locale:${project.locale}`);
  if(!start)return documentText;
  const s=studio();
  if(start==='resize'||start==='seam') {
    render();
    change(state=>{
      if(start==='seam') {
        const edge=project.pieces[selectedIndex]?.seams[target.index];
        check(Number.isInteger(target.index)&&edge,tr('Seam allowance edge not found'));
        state.geometry=geometryKey(project);
        edge.millimeters=number(target.millimeters,tr('Allowance (mm)'),0,1000);
        reconcileNative(project);
        return;
      }
      if(nativeFields.some(key=>model().measurements[key]!==target[key]))delete model().designation;
      for(const key of nativeFields)model().measurements[key]=number(target[key],key,.001,2000);
      syncModel(state,target.ease,target.overrideEase);
    });
    commit();
    return;
  }
  if(start==='workshop')tab='Workshop';
  if(start==='fitting')tab='Fitting';
  if(start==='mannequin')tab='3D mannequin';
  if(['draft','nodes','dart','spread','pencil','curve'].includes(start))tab='2D pattern';
  if(start==='print'&&!allowed(s,'export')) {
    render();status(tr('Printing not allowed for this block or role'),true);
  } else if(start==='print') {
    const dismissPrint=showPrint(project,selection,()=>bridge.postMessage('cancel'),null,printPattern);
    if(allowed(s,'export'))button(tr('Workshop PDF pack'),()=>{
      dismissPrint?.();showWorkshopPack(project,printPattern);
    },$('.print-header'));
  }
  else render(start);
}
function projectSnapshot() {
  if(available('permissions'))Object.assign(studio().workshop,{managed:true,role:roleOf(studio())});
  check(bridge,tr('Open the studio from PatternStudio'));
  return serializeProject(project,selection);
}
function commit() {
  const text=projectSnapshot();
  bridge.postMessage(text);
  status(tr('Changes applied to pattern. Save the project to keep them.'));
}
const applyProject=guard(async()=>{
  if(pendingGradeEdit)await pendingGradeEdit;
  commit();
});
$('#apply').onclick=applyProject;
const openProjectButton=$('#open-project');
function finishOpen() {
  openingRevision=undefined;
  openProjectButton.disabled=false;
}
openProjectButton.onclick=guard(()=>{
  check(project,tr('Open the studio from PatternStudio'));
  if(nativeHost) {
    openingRevision=projectRevision;
    openProjectButton.disabled=true;
  }
  bridge.postMessage('open-project');
});
const saveButtons=[$('#save-project'),$('#save-project-as')];
function setSaving(saving) {
  for(const button of saveButtons)button.disabled=saving;
}
function requestSave(copy) {
  return guard(async()=>{
    check(project,tr('Open the studio from PatternStudio'));
    setSaving(true);
    try {
      if(pendingGradeEdit)await pendingGradeEdit;
      const doc=projectSnapshot();
      bridge.postMessage(`${copy?'save-project-as':'save-project'}:${doc}`);
    } catch(error) {
      setSaving(false);
      throw error;
    }
  });
}
saveButtons[0].onclick=requestSave(false);
saveButtons[1].onclick=requestSave(true);
function openPrint() {
  check(allowed(studio(),'export'),tr('Printing not allowed for this block or role'));
  const dismissPrint=showPrint(project,selection,null,null,printPattern);
  const header=$('.print-header');
  if(header&&allowed(studio(),'export'))
    button(tr('Workshop PDF pack'),()=>{dismissPrint?.();showWorkshopPack(project,printPattern);},header);
}
$('#print').onclick=guard(openPrint);
document.addEventListener('keydown',event=>{
  const key=event.key.toLowerCase(),modifier=event.ctrlKey||event.metaKey;
  const target=event.target;
  const editing=target instanceof HTMLElement&&
    (target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(target.tagName));
  if(modifier&&key==='s') {
    event.preventDefault();
    if(project)saveButtons[event.shiftKey?1:0].click();
    return;
  }
  if(modifier&&key==='o'&&!event.shiftKey) {
    event.preventDefault();
    if(project)openProjectButton.click();
    return;
  }
  if(modifier&&key==='z'&&!event.shiftKey&&!editing) {
    event.preventDefault();guard(()=>history(past,future))();return;
  }
  if(modifier&&(key==='y'||key==='z'&&event.shiftKey)&&!editing) {
    event.preventDefault();guard(()=>history(future,past))();return;
  }
  if(event.key==='Delete'&&!editing&&tab==='2D pattern'&&project?.pieces.length>1) {
    event.preventDefault();guard(deleteSelectedPiece)();return;
  }
  if(event.ctrlKey&&event.key.toLowerCase()==='p'&&(!project||!allowed(studio(),'export'))) {
    event.preventDefault();status(tr('Printing not allowed for this block or role'),true);return;
  }
  if(event.ctrlKey && event.key.toLowerCase()==='p' && !$('.print-view,.presentation,.print-report')) {
    event.preventDefault();$('#print').click();
  }
});
$('#cancel').onclick=()=>bridge?.postMessage('discard-changes');
$('#undo').onclick=guard(()=>history(past,future));
$('#redo').onclick=guard(()=>history(future,past));
for(const [section,names] of Object.entries(navSections)) {
  const group=el('div',null,$('nav'),'nav-group');
  group.dataset.section=section;
  group.setAttribute('role','group');
  group.setAttribute('aria-label',tr(`${section} navigation`));
  el('span',tr(section),group,'nav-group-label');
  const links=el('div',null,group,'nav-group-links');
  for(const name of names)button(name,()=>navigate(name),links).dataset.page=name;
}

function revisionsPage() {
  collaborationPage(project,{view,change,
    restore:id=>change(()=>{
      project=restoreVersion(project,id);
      selection=tableId=undefined;
    }),
    setRole:role=>{
      check(!available('permissions')&&!studio().workshop.managed&&Object.hasOwn(roles,role),tr('Role managed by the team'));
      studio().workshop.role=role;
      render();
    },
    duplicate:(name,collection,due)=>change(()=>{
      project=createProject(project,name,collection,due);
      selection=tableId=undefined;
    })
  });
}

function managementPage() {
  workshopView(project,{
    update:(fn,permission)=>change(s=>fn(s.workshop),true,permission),
    open:switchProject,
    create:(name,collectionId,due,kind)=>change(()=>{
      project=createProject(project,name,collectionId,due);
      if(kind!=='custom') {
        Object.assign(studio(),{rules:[],groups:{},grade:null,notes:'',simulation:{steps:18,gravity:1},restricted:false,
          variants:[],variantId:'',sketch:null,embroidery:undefined,overlocker:undefined,layouts:[],tech:null});
        project.reference_image='';
        delete studio().trace;
        generate(studio(),{kind,options:defaultsFor(kind)});
        project.layers.find(l=>l.id==='fabric').visible=true;
      }
      selection=tableId=undefined;
    }),
    render,navigate,download,allowExport:allowed(studio(),'export')
  });
}

function switchProject(id,refresh=true) {
  change(()=>{
    project=openProject(project,id);
    selection=tableId=sizingLabel=undefined;
  },refresh,'open');
}

function stylingPage() {
  const projectId=studio().workshop.activeId;
  if(sketchSession?.projectId!==projectId)sketchSession={projectId,controls:{}};
  sketchView(project,{view,sidebar:side,controls:sketchSession.controls,change,render,download,navigate,
    canEdit:allowed(studio(),'edit'),canExport:allowed(studio(),'export'),
    importPattern:data=>replacePattern(data,tr('Sketch'))});
}

function niceGridStep(value) {
  const magnitude=10**Math.floor(Math.log10(Math.max(value,.001))),scaled=value/magnitude;
  return magnitude*(scaled<=1?1:scaled<=2?2:scaled<=5?5:10);
}
function drawPatternGrid(svg) {
  const box=svg.viewBox.baseVal;
  if(!box.width||!box.height)return;
  const scale=svg.getCTM()?.a||1,minor=niceGridStep(14/scale),major=minor*5,id=`grid-${crypto.randomUUID()}`;
  const layer=svgElement('g',{class:'pattern-grid','pointer-events':'none'});
  const defs=svgElement('defs');
  for(const [name,step] of [['minor',minor],['major',major]]) {
    const pattern=svgElement('pattern',{id:`${id}-${name}`,width:step,height:step,patternUnits:'userSpaceOnUse'});
    pattern.append(svgElement('path',{d:`M ${step} 0 H 0 V ${step}`,class:`grid-${name}`}));
    defs.append(pattern);
  }
  layer.append(defs);
  layer.append(svgElement('rect',{x:box.x,y:box.y,width:box.width,height:box.height,
    fill:`url(#${id}-minor)`}));
  layer.append(svgElement('rect',{x:box.x,y:box.y,width:box.width,height:box.height,
    fill:`url(#${id}-major)`}));
  svg.insertBefore(layer,svg.firstChild);
}
function drawDraftRulers(svg) {
  const matrix=svg.getCTM(),width=svg.clientWidth,height=svg.clientHeight;
  if(!matrix?.a||!width||!height)return;
  const scale=Math.abs(matrix.a),step=niceGridStep(48/scale),minor=step/5;
  const {e,f}=matrix,left=42,top=24;
  const layer=svgElement('g',{class:'draft-rulers','pointer-events':'none',
    transform:`translate(${-e/scale} ${-f/scale}) scale(${1/scale})`});
  layer.append(svgElement('rect',{x:0,y:0,width,height:top,class:'ruler-base'}));
  layer.append(svgElement('rect',{x:0,y:top,width:left,height:Math.max(0,height-top),class:'ruler-base'}));
  layer.append(svgElement('line',{x1:left,y1:0,x2:left,y2:height,class:'ruler-edge'}));
  layer.append(svgElement('line',{x1:left,y1:top,x2:width,y2:top,class:'ruler-edge'}));
  layer.append(svgElement('text',{x:5,y:16,class:'ruler-label'},project.unit));
  const firstX=Math.ceil(((left-e)/scale)/minor)*minor,lastX=(width-e)/scale;
  for(let value=firstX;value<=lastX;value+=minor) {
    const x=value*scale+e,major=Math.abs(value/step-Math.round(value/step))<.00001;
    layer.append(svgElement('line',{x1:x,y1:top,x2:x,y2:major?12:19,class:'ruler-tick'}));
    if(major)layer.append(svgElement('text',{x:x+2,y:10,class:'ruler-label'},
      String(+displayLength(value).toFixed(2))));
  }
  const firstY=Math.ceil(((top-f)/scale)/minor)*minor,lastY=(height-f)/scale;
  for(let value=firstY;value<=lastY;value+=minor) {
    const y=value*scale+f,major=Math.abs(value/step-Math.round(value/step))<.00001;
    layer.append(svgElement('line',{x1:left,y1:y,x2:major?32:38,y2:y,class:'ruler-tick'}));
    if(major)layer.append(svgElement('text',{x:3,y:y-2,class:'ruler-label'},
      String(+displayLength(value).toFixed(2))));
  }
  svg.append(layer);
}
function patternPreview({refreshTargets,viewport,canvas=view,inspector=side,onSelect,expanded=false}={}) {
  const display=project.measurement_display;
  const pieces=project.pieces.filter(p=>project.layers.find(l=>l.id===p.layer)?.visible!==false);
  const svg=drawing(pieces,studio().markings,selection);
  const patternCanvas=tab==='2D pattern';
  svg.classList.toggle('pattern-canvas',patternCanvas);
  if(viewport)svg.setAttribute('viewBox',viewport);
  for(const path of svg.querySelectorAll('path[data-piece]')) path.append(svgElement('title',{},path.dataset.name));
  canvas.append(svg);
  if(expanded&&!pieces.length) {
    svg.setAttribute('hidden','');
    note(tr('No visible pattern pieces'),false,canvas);
  }
  const details=el('details',null,canvas,'segment-list');
  details.open=expanded||patternCanvas;
  function redraw() {
    drawOverlays();
    const rows=drawMeasurements(svg,pieces,selection,display,project.unit);
    details.hidden=!rows.length;
    details.replaceChildren();
    if(rows.length) {
      el('summary',`${tr('Segments')} · ${pieces.find(p=>p.id===selection).name}`,details);
      table([tr('Segment'),tr('Measurement')],rows,details);
    }
  }
  function selectPiece(id) {
    if(!id || id===selection)return;
    selection=id;
    if(tab==='2D pattern') {render();return;}
    for(const path of svg.querySelectorAll('path[data-piece]')) {
      path.setAttribute('fill',path.dataset.piece===id?'#dbeafe':'transparent');
      path.setAttribute('data-selected',String(path.dataset.piece===id));
    }
    onSelect?.(id);
    redraw();
  }
  svg.onclick=guard(e=>selectPiece(e.target.closest('[data-layer]')?.querySelector('path[data-piece]')?.dataset.piece));
  const panel=el('div',null,inspector,'measure-options');
  const row=el('div',null,panel);
  if(patternCanvas) {
    const overlay=el('div',null,panel);
    const grid=input(tr('Show grid'),display.grid,'checkbox',overlay);
    const rulers=input(tr('Show rulers'),display.rulers,'checkbox',overlay);
    grid.onchange=()=>{display.grid=grid.checked;redraw();};
    rulers.onchange=()=>{display.rulers=rulers.checked;redraw();};
    const legend=el('div',null,panel,'pattern-legend');
    el('strong',tr('Line legend'),legend);
    for(const [kind,label] of [['seam','Pattern seam'],['cut','Cut line'],['fold','Fold line']]) {
      const item=el('div',null,legend,`pattern-legend-item ${kind}`);
      el('span',null,item,'pattern-legend-swatch');
      el('span',tr(label),item);
    }
  }
  const visible=input(tr('Show measurements'),display.visible,'checkbox',row);
  const options=el('fieldset',null,panel);
  if(!expanded) {
    const toggle=button(tr('Options'),()=>{
      measureOptionsOpen=!measureOptionsOpen;
      options.hidden=!measureOptionsOpen;
      toggle.setAttribute('aria-expanded',measureOptionsOpen);
    },row);
    toggle.setAttribute('aria-label',tr('Measurement options'));
    toggle.setAttribute('aria-expanded',measureOptionsOpen);
    options.hidden=!measureOptionsOpen;
  }
  options.disabled=!display.visible;
  function drawOverlays() {
    svg.querySelector('.pattern-grid')?.remove();
    svg.querySelector('.draft-rulers')?.remove();
    if(!patternCanvas)return;
    if(display.grid)drawPatternGrid(svg);
    if(display.rulers)drawDraftRulers(svg);
  }
  visible.onchange=guard(()=>{
    display.visible=visible.checked;options.disabled=!display.visible;redraw();
  });
  for(const [key,name] of Object.entries(measureOptions)) {
    const control=input(name,display[key],'checkbox',options);
    control.onchange=guard(()=>{display[key]=control.checked;redraw();});
  }
  select(tr('Dimension units'),unitLabels,project.unit,changeUnit,options).dataset.unitSelector='';
  refreshUnits=()=>{
    refreshTargets?.();
    redraw();
  };
  note(tr('Outline without allowances. P: perimeter · M: allowance. Select a piece to see every segment below the drawing.'),false,options);
  const observer=new ResizeObserver(guard(redraw));
  activeView={dispose:()=>observer.disconnect()};
  observer.observe(svg);
  redraw();
  return {svg,redraw,selectPiece};
}

function replacePattern(data,name) {
  validatePieces(data.pieces);
  change(state=>{
    project.pieces=data.pieces;project.annotations=data.annotations||[];
    project.layers=data.layers||[...new Set(data.pieces.map(p=>p.layer))].map(id=>({id,name:id,visible:true,color:'#1e293b'}));
    project.garment_name=data.garment_name||name;
    Object.assign(state,{markings:data.markings??[],design:null,seams:data.seams??[],layout:null,layouts:[],rules:[],
      grade:null,groups:{},restricted:false,nativeEdits:false,resolved:null,patternSize:data.designation??null,watermark:data.watermark??''});
    selection=undefined;
  });
  if(data.warnings?.length)status(tr('Imported · ')+data.warnings.join(' · '));
}

function dashboardPage(start) {
  function importExamples(example,id,fit) {
    change(()=>{
      project=addExamples(project,example,id);
      selection=tableId=undefined;
      validateWorkspace(true);
    },false);
    if(id)navigate(fit?'Fitting':'2D pattern');else navigate('Workshop','Projects');
  }
  const beginner=studio().workshop.preferences?.mode==='beginner';
  const sections=Object.entries(navSections).filter(([name])=>name!=='Home').map(([name,pages])=>
    [name,pages.filter(page=>!beginner||!advancedTabs.has(page))]);
  function openCalendar() {
    navigate('Measurements');
    const calendar=view.querySelector('.fitting-calendar');
    calendar.tabIndex=-1;
    calendar.focus();
    calendar.scrollIntoView({block:'start'});
  }
  dashboardView(project,{navigate,open:switchProject,importExamples,sections,openCalendar,appointments:model().client?.appointments,
    showExamples:start==='examples'});
}

function projectPage() {
  const s=studio();
  const canExport=allowed(s,'export'),canEdit=allowed(s,'edit');
  view.classList.add('project-workspace');
  const links=el('div',null,side,'project-actions');
  const action=(parent,label,icon,run,{primary=false,enabled=true}={})=>{
    const text=tr(label),control=button(text,run,parent);
    iconLabel(control,icon,text);
    control.classList.toggle('active',primary);
    control.disabled=!enabled;
    return control;
  };
  const panel=(parent,label,icon)=>{
    const card=el('div',null,parent,'project-panel');
    const heading=el('h3',null,card,'project-panel-title');
    iconLabel(heading,icon,tr(label));
    if(parent===view) {
      heading.tabIndex=-1;
      action(links,label,icon,()=>{
        heading.focus({preventScroll:true});
        heading.scrollIntoView({block:'start'});
      });
    }
    return card;
  };
  const details=panel(side,'Project details','Project');
  if(s.nativeEdits)note(tr('The outline was edited manually. Links to replaced edges were removed. Check seams, notches and grading before cutting.'),true,details);
  const name=input(tr('Garment'),project.garment_name,'text',details);
  const notes=editor(tr('Manufacturing notes'),s.notes,details);
  name.disabled=notes.disabled=!canEdit;
  action(details,'Update','save-project',()=>change(state=>{
    project.garment_name=text(name.value,tr('Garment'));state.notes=notes.value;
  }),{primary:true,enabled:canEdit});
  const inspector=panel(side,'Measurement options','Measurements');

  const preview=panel(view,'Pattern preview','2D pattern');
  const previewActions=el('div',null,preview,'project-actions');
  action(previewActions,'View pattern','2D pattern',()=>navigate('2D pattern'),{primary:true});
  action(previewActions,'Print pattern','print',openPrint,{enabled:canExport});
  action(previewActions,'Enhanced SVG · mm','save-project',()=>download(tr('Pattern.svg'),exportSvg(project)),{enabled:canExport});
  const layerById=new Map(project.layers.map(layer=>[layer.id,layer]));
  const pieceCounts=new Map();
  const pieceButtons=new Map();
  el('h3',tr('Pattern pieces'),preview);
  const pieceCards=el('div',null,preview,'project-piece-grid');
  const {selectPiece}=patternPreview({canvas:preview,inspector,expanded:true,onSelect:id=>{
    for(const [pieceId,control] of pieceButtons)control.setAttribute('aria-pressed',String(pieceId===id));
  }});
  for(const p of project.pieces) {
    const layer=layerById.get(p.layer);
    pieceCounts.set(p.layer,(pieceCounts.get(p.layer)??0)+1);
    const control=button('',()=>selectPiece(p.id),pieceCards);
    control.className='project-piece-card';
    control.disabled=layer?.visible===false;
    control.setAttribute('aria-pressed',String(!control.disabled&&p.id===selection));
    control.style.setProperty('--piece-color',layer?.color??p.stroke);
    el('strong',p.name,control);
    el('small',`${layer?.name??p.layer} · ${tr('Identifier')}: ${p.id}`,control);
    el('small',`${tr('Cutting')}: ${p.cut_instruction||'—'}`,control);
    if(control.disabled)el('small',tr('Hidden'),control);
    pieceButtons.set(p.id,control);
  }

  const layers=panel(view,'Layers','Fabrics');
  const layerCards=el('div',null,layers,'project-layer-grid');
  const layerRows=project.layers.map(layer=>{
    const card=el('fieldset',null,layerCards,'project-layer-card');
    card.disabled=!canEdit;
    const legend=el('legend',null,card);
    const swatch=el('span',null,legend,'project-layer-swatch');
    swatch.style.backgroundColor=layer.color;
    el('span',layer.name,legend);
    const count=pieceCounts.get(layer.id)??0;
    el('small',count===1?tr('1 piece'):tr('{0} pieces',count),card);
    const title=input(tr('Layer name'),layer.name,'text',card);
    const visible=input(tr('{0} · visible',layer.name),layer.visible,'checkbox',card);
    const color=input(tr('Color'),layer.color,'color',card);
    color.addEventListener('input',()=>{swatch.style.backgroundColor=color.value;});
    return {id:layer.id,title,visible,color};
  });
  action(layers,'Save layers','save-project',()=>change((_,document)=>{
    const rowsById=new Map(document.layers.map(layer=>[layer.id,layer]));
    for(const {id,title,visible,color} of layerRows) {
      const layer=rowsById.get(id);
      check(layer,tr('Layer not found'));
      layer.name=text(title.value.trim(),tr('Layer name'));
      layer.visible=visible.checked;
      check(/^#[\da-f]{6}$/i.test(color.value),tr('Invalid color'));
      layer.color=color.value;
    }
    unique(document.layers,'name');
  }),{primary:true,enabled:canEdit});

  const beginner=s.workshop.preferences?.mode==='beginner';
  const outputs=panel(beginner?side:view,'Cutting, projection and industrial exchange','Cutting');
  outputs.hidden=beginner;
  const watermark=input(tr('Project watermark'),s.watermark??'','text',outputs);
  watermark.disabled=!canEdit;
  action(outputs,'Apply watermark','apply',()=>change(state=>{state.watermark=watermark.value.trim();}),{enabled:canEdit});
  const labels=input(tr('Single-line lettering'),true,'checkbox',outputs);
  const formats=el('div',null,outputs,'project-format-grid');
  const svgOptions=foldout('SVG',formats),plotter=foldout('HP-GL / PLT',formats),dxf=foldout('DXF',formats);
  const allSizes=input(tr('Graded sizes as layers'),!!s.grade,'checkbox',svgOptions);
  const layered=projection=>exportSvg(project,{projection,grades:allSizes.checked?gradedRows(project):[],strokeLabels:labels.checked});
  action(svgOptions,'Layered SVG','save-project',()=>download(tr('Layers.svg'),layered(false)),{enabled:canExport});
  action(svgOptions,'Projection / AR SVG','save-project',()=>download('Projection.svg',layered(true)),{enabled:canExport});
  button(tr('Open calibrated projector'),()=>openProjector(project),outputs).disabled=!canExport;
  const width=select(tr('Plotter'),{'0':tr('Unlimited'),'609.6':tr('24 inches'),'914.4':tr('36 inches')},'0',null,plotter);
  const grid=input(tr('PLT projection grid'),false,'checkbox',plotter);
  const metadata=input(tr('HP-GL/2 metadata (CO)'),true,'checkbox',plotter);
  note(tr('Turn off for older HP-GL plotters. Identifiers and text cannot be recovered without comments.'),false,plotter);
  action(plotter,'Export HP-GL / PLT','save-project',()=>download(tr('Pattern.plt'),exportPlt(project,{width:+width.value,
    labels:labels.checked,grid:grid.checked,metadata:metadata.checked})),{enabled:canExport});
  const dialect=select(tr('DXF profile'),{DXF:tr('Standard DXF'),AAMA:tr('AAMA · subset'),ASTM:tr('ASTM · subset')},'DXF',null,dxf);
  const rules=editor(tr('AAMA / ASTM layers'),dxfLayers,dxf);
  const map=()=>dialect.value==='DXF'?undefined:JSON.parse(rules.value);
  note(tr('Configurable partial profiles, not certified. Confirm the layer mapping with your manufacturer. External rule files are not read.'),true,dxf);
  action(dxf,'Export DXF','save-project',async()=>{
    check(allowed(studio(),'export'),tr('Export not allowed for this block or role'));
    const profile=dialect.value,contents=await exportDxf(project,profile,map());
    check(name.isConnected,tr('Project changed since the request'));
    download(tr('Pattern-{0}.dxf',profile),contents);
  },{enabled:canExport});
  upload(tr('Import DXF / SVG / PLT'),'.dxf,.svg,.plt,.hpgl',async file=>{
    check(allowed(studio(),'edit'),tr('Only editors can import'));
    const ext=file.name.toLowerCase().split('.').at(-1),source=await file.text();
    const data=ext==='svg'?importSvg(source):ext==='dxf'?await readDxf(source,dialect.value==='DXF'?undefined:dialect.value,map()):readPlt(source);
    check(name.isConnected,tr('Project changed. Import the file again.'));
    const panel=el('div',null,view,'import-preview');
    el('h2',tr('Preview · {0}',file.name),panel);
    note(`${data.profile??ext.toUpperCase()} · ${data.sourceUnit??'mm'} → mm`,false,panel);
    for(const message of data.warnings??[])note(message,true,panel);
    const sizes=data.sizes??[];
    const choice=select(tr('Size to import'),{'':tr('Base pattern'),...pairs(sizes.map(row=>row.label))},'',null,panel);
    choice.parentElement.hidden=!sizes.length;
    const selected=()=>sizes.find(row=>row.label===choice.value)??data;
    const actions=el('div',null,panel,'bar');
    const replace=button(tr('Replace with imported pattern'),()=>replacePattern({...data,...selected()},file.name),actions);
    button(tr('Cancel import'),()=>{panel.remove();status(tr('Import canceled · pattern unchanged.'));},actions);
    const preview=el('div',null,panel);
    choice.onchange=guard(()=>{
      replace.disabled=true;preview.replaceChildren();
      const row=selected();validatePieces(row.pieces);
      validateMarkings(row.pieces,row.markings??[]);
      const size=row.designation;
      note(tr('{0} piece(s)',row.pieces.length)+(size?` · ${size.id} · ${size.label} · v${size.version}`:''),false,preview);
      preview.append(drawing(row.pieces,row.markings));
      table([tr('Piece'),tr('Identifier'),tr('Drawing layer'),tr('Dimensions without allowances (mm)')],row.pieces.map(p=>{
        const b=bounds(contour(p,.005));
        return [p.name,p.id,p.layer,`${b.w.toFixed(2)} × ${b.h.toFixed(2)}`];
      }),preview);
      replace.disabled=false;
      status(tr('Check the size, pieces and warnings before replacing the pattern.'));
    });
    await choice.onchange();
    panel.scrollIntoView();panel.querySelector('button:not(:disabled)').focus();
  },outputs).disabled=!canEdit;
  const library=panel(view,'Library','Workshop');
  const clients=input(tr('Include private client records'),false,'checkbox',library);
  clients.disabled=!canExport||!canEdit;
  action(library,'Export library','save-project',()=>download(tr('Library.json'),pretty({
    schema:1,models:clients.checked?s.models:s.models.map(({client,...m})=>m),fabrics:s.fabrics,catalog:s.catalog
  })),{enabled:canExport&&canEdit});
  upload(tr('JSON library'),'.json',async file=>{
    const data=JSON.parse(await file.text());
    check(data.schema===1,tr('Invalid library version'));
    change(state=>{
      state.models=data.models;state.fabrics=data.fabrics;state.catalog=data.catalog;
      state.fabricId=state.fabrics[0]?.id;state.modelId=state.models[0]?.id;
      invalidateFabricLayouts(state);
      syncModel(state);
    });
  },library).disabled=!canEdit;
  note(tr('The library contains measurements and imported data. Check permissions before sharing.'),true,library);
  action(library,'Privacy and licenses','Project',()=>{
    const dialog=el('dialog',null,side,'notices');
    dialog.onclose=()=>dialog.remove();
    const privacy=`Privacy.language-${project.locale}.txt`;
    const documents=[privacy,'WebView2.LICENSE.txt','WebView2.NOTICE.txt','WindowsAppSDK.license.txt',
      'WindowsAppSDK.NOTICE.txt','CppWinRT.LICENSE.txt','three.LICENSE.txt','dxf-parser.LICENSE.txt',
      'loglevel.LICENSE.txt','studio.js.LEGAL.txt'];
    const header=el('div',null,dialog,'bar');
    const file=select(tr('Document'),{...pairs(documents),[privacy]:tr('Privacy notice')},privacy,null,header);
    button(tr('Close'),()=>dialog.close(),header);
    const output=el('p','',dialog);
    file.onchange=guard(async()=>{
      const current=file.value;
      check(documents.includes(current),tr('Document not found.'));
      output.textContent='';
      try {
        const response=await fetch(current);
        const content=response.ok?await response.text():'';
        if(file.value===current)output.textContent=content;
      } finally {
        if(file.value===current&&!output.textContent)output.textContent=tr('Document not found.');
      }
    });
    dialog.showModal();
    file.onchange();
  });
}

function standardsPage() {
  const db=studio().catalog;
  const canEdit=allowed(studio(),'edit'),canExport=allowed(studio(),'export');
  view.classList.add('sizing-workspace');
  const panel=(parent,label,icon)=>{
    const box=el('div',null,parent,'sizing-panel');
    iconLabel(el('h3',null,box,'sizing-panel-title'),icon,tr(label));
    return box;
  };
  const action=(parent,label,icon,run,{primary=false,enabled=true}={})=>{
    const text=tr(label),control=button(text,run,parent);
    iconLabel(control,icon,text);
    control.classList.toggle('active',primary);
    control.disabled=!enabled;
    return control;
  };
  const standard=db.standards.find(d=>d.id===tableId)||db.standards[0];
  check(standard,tr('Empty catalog'));
  tableId=standard.id;
  const setup=panel(side,'Size selection','Sizing');
  select(tr('Standard'),choices(db.standards),tableId,id=>{tableId=id;sizingLabel=undefined;render();},setup);
  const chart=el('div',null,view,'sizing-chart');
  el('h2',standard.name,chart);
  note(`${standard.family} · ${standard.region} · ${standard.population} · ${tr(standard.unit)}`,false,chart);
  note(provenance(standard),false,chart);
  note(tr('Labels apply only to the selected standard. No official tables are included.'),false,chart);
  const bodyRows=standard.rows.filter(row=>row.body);
  const active=model(),formatter=new Intl.NumberFormat(project.locale,{maximumFractionDigits:2});
  note(tr('Active model: {0}',active.name),false,setup);
  const definitionByKey=new Map(standard.definitions.map(definition=>[definition.key,definition]));
  const targets=standard.primary.map(key=>({
    definition:definitionByKey.get(key),value:active.measurements[key]/units[standard.unit]
  }));
  const canRecommend=targets.every(target=>Number.isFinite(target.value));
  const closest=canRecommend?bodyRows.reduce((best,row)=>{
    const score=targets.reduce((sum,{definition,value})=>
      sum+((row.body[definition.key]-value)/Math.max(Math.abs(value),1))**2,0);
    return !best||score<best.score?{row,score}:best;
  },null)?.row:null;
  const designation=active.designation;
  const selectedLabel=bodyRows.some(row=>row.label===sizingLabel)?sizingLabel:
    designation?.id===standard.id&&bodyRows.some(row=>row.label===designation.label)?designation.label:
      closest?.label??bodyRows[0]?.label;
  sizingLabel=selectedLabel;
  const size=select(tr('Size'),pairs(bodyRows.map(row=>row.label)),selectedLabel,chooseSize,setup);
  size.disabled=!bodyRows.length;
  const conversions=panel(side,'Size conversion','Sizing');
  const destination=select(tr('To'),choices(db.standards),db.standards.at(-1).id,null,conversions);
  const conversionResult=el('p',null,conversions,'sizing-conversion-result');
  conversionResult.setAttribute('role','status');
  const findConversion=action(conversions,'Find conversion','Sizing',()=>{
    const row=convertSize(db,tableId,size.value,destination.value);
    const result=`${size.value} → ${row.to.label} · ${provenance(row)}`;
    conversionResult.textContent=result;
    conversionResult.hidden=false;
    status(result);
  });
  function updateConversion() {
    findConversion.disabled=!db.conversions.some(row=>
      row.from.id===tableId&&row.from.label===size.value&&row.to.id===destination.value);
    conversionResult.textContent=findConversion.disabled?tr('No explicit conversion. Size labels are not universal.'):'';
    conversionResult.hidden=!findConversion.disabled;
  }
  destination.onchange=updateConversion;
  updateConversion();
  const tools=panel(side,'Catalog tools','Workshop');
  upload(tr('JSON catalog'),'.json',async file=>{
    const data=validateCatalog(JSON.parse(await file.text()));
    change(s=>{s.catalog=data;});
  },tools).disabled=!canEdit;
  action(tools,'Export catalog','save-project',()=>download(tr('Sizes.json'),pretty(db)),{enabled:canExport});
  action(tools,'Export this chart as CSV','save-project',()=>download(tr('Chart.csv'),standardCsv(standard)),{enabled:canExport});
  const documents=[project,...studio().workshop.projects.map(item=>item.document).filter(Boolean)];
  const referenced=documents.some(doc=>doc.studio.grade?.chart===standard.id||
    doc.studio.models.some(item=>item.designation?.id===standard.id)||
    doc.studio.catalog.conversions.some(row=>row.from.id===standard.id||row.to.id===standard.id));
  if(db.standards.length>1&&!referenced) {
    action(tools,'Delete size chart','eraser',()=>{
      if(!confirm(tr('Delete this size chart? This cannot be undone.')))return;
      tableId=sizingLabel=undefined;
      change(state=>{
        state.catalog.standards=state.catalog.standards.filter(item=>item.id!==standard.id);
        state.catalog.conversions=state.catalog.conversions.filter(row=>row.from.id!==standard.id&&row.to.id!==standard.id);
      });
    },{enabled:canEdit});
  }
  upload(tr('Add chart from CSV'),'.csv',async file=>{
    const next=readStandard(await file.text());
    change(s=>{s.catalog.standards.push(next);},false);
    tableId=next.id;render();
  },tools).disabled=!canEdit;
  const known=db.known??knownMeasurements;
  action(tools,'Export definitions as CSV','save-project',()=>download('Definitions.csv',definitionsCsv(known)),{enabled:canExport});
  upload(tr('Measurement definitions CSV'),'.csv',async file=>{
    const next=readDefinitions(await file.text());
    change(s=>{s.catalog.known=next;});
  },tools).disabled=!canEdit;
  note(tr('Use one standard per CSV file and separate body and garment rows. Regional conversions stay in the JSON catalog.'),false,tools);
  const create=panel(side,'New size chart','Sizing');
  const custom=input(tr('New chart name'),'','text',create);
  custom.disabled=!canEdit;
  action(create,'Create from active model','apply',()=>{
    const definitions=known.filter(d=>Object.hasOwn(model().measurements,d.key));
    check(definitions.length,tr('No definitions match the current model'));
    const id=crypto.randomUUID(),body=Object.fromEntries(definitions.map(d=>[d.key,model().measurements[d.key]/units[project.unit]]));
    change(s=>s.catalog.standards.push({id,name:custom.value.trim(),family:'Custom',unit:project.unit,version:'1',
      region:'Local',population:model().age,source:model().name,status:'custom',definitions:structuredClone(definitions),
      primary:[definitions[0].key],rows:[{label:'Base',body}]}),false);
    tableId=id;render();
  },{enabled:canEdit});
  const sizeButtons=el('div',null,chart,'sizing-choices');
  sizeButtons.setAttribute('role','group');
  sizeButtons.setAttribute('aria-label',tr('Size selection'));
  const choicesBySize=new Map(bodyRows.map(row=>{
    const control=button(row.label,()=>chooseSize(row.label),sizeButtons);
    return [row.label,control];
  }));
  sizeButtons.hidden=!bodyRows.length;
  action(chart,'Apply to model','apply',()=>change(s=>{
    const i=s.models.findIndex(m=>m.id===s.modelId);
    s.models[i]=applyRow(s.models[i],standard,size.value);syncModel(s);
  }),{primary:true,enabled:canEdit&&bodyRows.length>0});
  const card=el('div',null,view,'sizing-recommendation sizing-panel');
  card.setAttribute('role','region');
  card.setAttribute('aria-label',tr('Closest size based on key measurements'));
  iconLabel(el('h3',null,card,'sizing-panel-title'),'Measurements',tr('Closest size based on key measurements'));
  let useClosest;
  if(closest) {
    el('strong',tr('Closest size: {0}',closest.label),card,'sizing-recommendation-value');
    note(tr('Key measurements: {0}',standard.primary.map(key=>
      definitionByKey.get(key).name).join(', ')),false,card);
    note(tr('Size match is a guide only; verify the full chart and garment ease.'),false,card);
    useClosest=action(card,'Use closest size','apply',()=>chooseSize(closest.label));
  } else {
    note(tr(bodyRows.length?'Some key measurements are missing from the active model.':
      'No body-size rows are available in this chart.'),true,card);
  }
  const comparisonTitle=el('h3',null,card,'sizing-comparison-title');
  comparisonTitle.setAttribute('aria-live','polite');
  const comparison=el('div',null,card,'sizing-visual-comparison');
  const bodyByLabel=new Map(bodyRows.map(row=>[row.label,row.body]));
  function drawComparison() {
    const body=bodyByLabel.get(size.value);
    comparisonTitle.hidden=!body;
    comparisonTitle.textContent=body?tr('Comparison with size {0}',size.value):'';
    comparison.replaceChildren();
    if(!body)return;
    const measurements=targets.filter(target=>Number.isFinite(target.value)).map(({definition,value})=>({
      definition,currentValue:value,target:body[definition.key],difference:value-body[definition.key]
    }));
    const scale=Math.max(1,...measurements.map(item=>Math.abs(item.difference)));
    for(const item of measurements) {
      const row=el('div',null,comparison,'sizing-visual-row');
      const heading=el('div',null,row,'sizing-visual-heading');
      el('strong',item.definition.name,heading);
      el('span',`${formatter.format(item.currentValue)} → ${formatter.format(item.target)} ${tr(standard.unit)}`,heading);
      el('small',`${tr('Difference')}: ${item.difference>0?'+':''}${formatter.format(item.difference)} ${tr(standard.unit)}`,row);
      const track=el('div',null,row,'sizing-difference-track');
      track.setAttribute('aria-hidden','true');
      el('span',null,track,'sizing-difference-zero');
      const bar=el('span',null,track,`sizing-difference-bar ${item.difference<0?'negative':'positive'}`);
      const width=Math.abs(item.difference)/scale*50;
      bar.style.left=item.difference<0?`${50-width}%`:'50%';
      bar.style.width=`${width}%`;
    }
  }
  const measurementsPanel=panel(view,'Measurement table','Measurements');
  const filters=el('div',null,measurementsPanel,'sizing-filters');
  const filter=input(tr('Filter sizes and measurements'),'','search',filters);
  filter.id='sizing-filter';
  const type=select(tr('Type'),{'':tr('All measurement types'),body:tr('Body'),garment:tr('Finished garment')},'',null,filters);
  const reset=action(filters,'Clear filters','eraser',()=>{
    filter.value=type.value='';filterRows();filter.focus();
  });
  const resultCount=el('p',null,measurementsPanel,'sizing-result-count');
  resultCount.setAttribute('role','status');
  const grid=el('div',null,measurementsPanel,'sizing-table-wrap');
  grid.tabIndex=0;
  grid.setAttribute('role','region');
  grid.setAttribute('aria-label',tr('Measurement table'));
  const sizeTable=el('table',null,grid,'sizing-table');
  sizeTable.id='sizing-table';
  const head=el('tr',null,el('thead',null,sizeTable));
  for(const heading of [tr('Size'),tr('Type'),...standard.definitions.map(d=>d.name)])
    el('th',heading,head).scope='col';
  const body=el('tbody',null,sizeTable);
  const displayed=[];
  for(const row of standard.rows)for(const kind of ['body','garment'])if(row[kind]) {
    const line=el('tr',null,body);
    line.dataset.sizeRow=row.label;line.dataset.measurementKind=kind;
    if(row.label===closest?.label&&kind==='body')line.classList.add('sizing-recommended-row');
    const values=[row.label,kind==='body'?tr('Body'):tr('Finished garment'),
      ...standard.definitions.map(({key})=>row[kind][key]===undefined?'—':formatter.format(row[kind][key]))];
    for(const value of values)el('td',value,line);
    displayed.push(line);
  }
  const noMatches=note(tr('No matching sizes.'),false,measurementsPanel);
  function filterRows() {
    const query=filter.value.trim().toLocaleLowerCase(project.locale);
    let visible=0;
    for(const row of displayed) {
      row.hidden=(!!type.value&&type.value!==row.dataset.measurementKind)||
        !row.textContent.toLocaleLowerCase(project.locale).includes(query);
      if(!row.hidden)visible++;
    }
    noMatches.hidden=visible!==0;
    grid.hidden=visible===0;
    reset.disabled=!filter.value&&!type.value;
    resultCount.textContent=tr('Showing {0} of {1} rows',formatter.format(visible),formatter.format(displayed.length));
  }
  filter.oninput=type.onchange=filterRows;
  filterRows();
  function chooseSize(label) {
    size.value=label;
    sizingLabel=label;
    for(const [key,control] of choicesBySize)control.setAttribute('aria-pressed',String(key===label));
    for(const row of displayed)row.classList.toggle('sizing-selected-row',
      row.dataset.sizeRow===label&&row.dataset.measurementKind==='body');
    if(useClosest)useClosest.disabled=label===closest.label;
    updateConversion();
    drawComparison();
  }
  chooseSize(size.value);
  const definitions=panel(view,'Measurement definitions','Measurements');
  const definitionTable=el('div',null,definitions,'sizing-definitions');
  table([tr('Identifier'),tr('Measurement'),tr('Method')],standard.definitions.map(d=>[d.key,d.name,d.method]),definitionTable);
  const dictionary=editor(tr('Reusable measurement dictionary'),known,definitions);
  dictionary.readOnly=!canEdit;
  action(definitions,'Save dictionary','save-project',
    ()=>change(s=>{s.catalog.known=validateDefinitions(JSON.parse(dictionary.value));}),{enabled:canEdit});
  const data=panel(view,'Catalog tools','Workshop');
  const json=editor(tr('Standards, definitions and conversions · JSON'),db,data);
  json.readOnly=!canEdit;
  action(data,'Validate and replace catalog','apply',
    ()=>change(s=>{s.catalog=validateCatalog(JSON.parse(json.value));}),{enabled:canEdit});
}

function measurementGuide(parent,key,known) {
  const def=known.get(key);
  const guide=guides[def?.guide||key.replace(/_(left|right)$/,'')];
  const item=el('details',null,parent,'measure-guide');
  item.open=true;
  el('summary',def?.name??fields[key]??key,item);
  const content=el('div',null,item,'measure-guide-content');
  if(guide) {
    const svg=svgElement('svg',{viewBox:'0 0 116 194','aria-label':tr('Guide: {0}',def?.name??fields[key]??key),role:'img'});
    svg.append(svgElement('path',{fill:'#e2e8f0',stroke:'#475569',
      d:'M48 30V26C36 0 80 0 68 26V30L84 37L96 69L108 108L99 111L82 57L75 82Q88 98 78 144L76 188H63L58 111L53 188H40L38 144Q28 98 41 82L34 57L17 111L8 108L20 69L32 37Z'}),
      svgElement('path',{d:guide[0],fill:'none',stroke:'#be123c','stroke-width':3,'stroke-linecap':'round'}));
    content.append(svg);
  }
  note(def?.method??guide?.[1]??tr('Custom measurement: describe the method in the dictionary.'),false,content);
}

function syncModel(s,ease=project.ease,overrideEase=ease!==project.ease) {
  const current=validateModel(migrateModel(model()));
  for(const key of nativeFields)project.measurements[key+'_cm']=current.measurements[key];
  check(Object.hasOwn(nativeEase,ease),tr('Invalid ease'));
  if(s.design) {
    if(overrideEase) {
      check(s.design.script?.parameters?.ease===undefined,tr('Ease is set by a formula. Edit it in 2D pattern.'));
      s.design.options.ease=nativeEase[ease];
    }
    const name=project.garment_name;
    generate(s,s.design);
    project.garment_name=name;
  }
  else {
    const previous=s.baseMeasurements;
    if(previous && (overrideEase||Object.keys(previous).some(k=>current.measurements[k]!==previous[k]))) {
      delete s.patternSize;
      const source=customSource(s,previous);
      if(overrideEase)source.options.ease=nativeEase[ease];
      const result=draft(current,'custom',source.options,source);
      refreshNotches(result.pieces,result.markings,current);
      project.pieces=result.pieces;s.markings=result.markings;pack(project.pieces);
      if(s.resolved)s.resolved.ease=source.options.ease;
    }
    project.ease=ease;
  }
  s.baseMeasurements=structuredClone(current.measurements);s.layout=null;s.layouts=[];
}
function modelsPage() {
  const s=studio(),m=model();
  view.classList.add('measure-workspace');
  const links=el('div',null,side,'measure-actions');
  const action=(parent,label,icon,run,primary=false)=>{
    const text=tr(label),control=button(text,run,parent);
    iconLabel(control,icon,text);
    control.classList.toggle('active',primary);
    return control;
  };
  const panel=(parent,label,icon)=>{
    const box=el('div',null,parent,'measure-panel');
    const heading=el(parent===view?'h2':'h3',null,box,'measure-panel-title');
    iconLabel(heading,icon,tr(label));
    if(parent===view)shortcut(label,icon,heading);
    return box;
  };
  function shortcut(label,icon,target) {
    target.tabIndex=-1;
    action(links,label,icon,()=>{
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'start'});
    });
  }
  const profile=panel(side,'Measurement profile','3D mannequin');
  select(tr('Assigned model'),choices(s.models),m.id,id=>change(state=>{state.modelId=id;syncModel(state);}),profile);
  const name=input(tr('Name'),m.name,'text',profile),library=input(tr('Library'),m.library,'text',profile);
  const age=select(tr('Category'),{adult:tr('Adult'),child:tr('Child'),custom:tr('Other')},m.age,null,profile);
  action(profile,'Mannequin library','3D mannequin',()=>navigate('3D mannequin'));
  const display=panel(side,'Measurement options','Measurements');
  const unit=select(tr('Unit'),unitLabels,project.unit,changeUnit,display);
  unit.dataset.unitSelector='';
  const other=select(tr('Compare to'),choices(s.models),s.compare||m.id,id=>{
    studio().compare=id;markProjectChanged();refreshComparison();
  },display);
  if(!other.value)other.value=m.id;
  note(tr('Difference = comparison profile minus the displayed measurement.'),false,display);
  const bodyPanel=panel(view,'Body measurements','Measurements');
  if(m.designation)note(`${m.designation.id} · ${m.designation.label} · ${provenance(m.designation)}`,false,bodyPanel);
  const tools=el('div',null,bodyPanel,'measure-tools');
  const filter=input(tr('Find a measurement'),'','search',tools);
  const saveButton=action(tools,'Save measurements','save-project',()=>save(false),true);
  saveButton.disabled=!allowed(s,'edit');
  const noMatches=note(tr('No matching measurements'),false,bodyPanel);
  noMatches.hidden=true;
  const grid=el('div',null,bodyPanel,'measure-card-grid');
  const extras=panel(view,'Additional measurements','Measurements');
  const extraFields=Object.entries(m.measurements).filter(([k])=>!Object.hasOwn(fields,k));
  let exactExtras=Object.fromEntries(extraFields);
  const displayExtras=values=>Object.fromEntries(Object.entries(values).map(([key,cm])=>[key,cm/units[project.unit]]));
  const custom=editor(tr('Additional measurements · {0}',unit.value),displayExtras(exactExtras),extras);
  note(tr('For asymmetric measurements, use arm_length_left and arm_length_right. Initial additional measurements are estimates.'),false,extras);
  action(extras,'Preview additional measurements','Measurements',()=>{
    refreshExtraCards(extraValues());
    refreshMeasurements(extraControls);
  });
  const extraGrid=el('div',null,extras,'measure-card-grid');
  const edits={};
  const sourceEdits={};
  const sourceOptions={measured:tr('Measured'),imported:tr('Imported'),estimated:tr('Estimated')};
  const known=new Map((s.catalog.known??knownMeasurements).map(def=>[def.key,def]));
  const valueFormat=new Intl.NumberFormat(project.locale,{maximumFractionDigits:4});
  const deltaFormat=new Intl.NumberFormat(project.locale,{maximumFractionDigits:2,signDisplay:'exceptZero'});
  const coreControls=[];
  let extraControls=[];
  function drawDifference(control) {
    const target=s.models.find(item=>item.id===other.value)?.measurements[control.key];
    const value=control.value(),factor=units[project.unit];
    const delta=Number.isFinite(target)&&Number.isFinite(value)?(target-value)/factor:null;
    control.delta.textContent=`${tr('Difference')}: ${delta===null?'—':`${deltaFormat.format(delta)} ${tr(project.unit)}`}`;
    control.delta.dataset.direction=delta===null||delta===0?'neutral':delta<0?'negative':'positive';
  }
  function measurementCard(parent,key,title,value,editable) {
    const box=el('div',null,parent,'measure-card');
    measurementGuide(box,key,known);
    const reading=el('div',null,box,'measure-reading');
    const field=editable?el('input',null,reading):el('strong',null,reading);
    const unitText=el('span',null,reading);
    const delta=el('small',null,box,'measure-delta');
    const cm=value();
    const source=select(`${tr('Data source')}: ${title}`,sourceOptions,
      sourceEdits[key]??(cm!==m.measurements[key]?'measured':m.measurement_sources[key]??'measured'),
      next=>{sourceEdits[key]=next;},box);
    source.parentElement.firstChild.textContent=tr('Data source');
    const control={key,title,box,value,field,unitText,delta};
    if(editable) {
      field.type='number';field.step='any';field.setAttribute('aria-label',title);
      field.oninput=()=>{
        edits[key]=field.valueAsNumber*units[project.unit];
        if(Number.isFinite(edits[key])&&!Object.hasOwn(sourceEdits,key))source.value='measured';
        drawDifference(control);
      };
    }
    return control;
  }
  for(const [key,title] of Object.entries(fields))
    coreControls.push(measurementCard(grid,key,title,()=>edits[key]??m.measurements[key],true));
  filter.oninput=()=>{
    const query=filter.value.trim().toLocaleLowerCase(project.locale);
    for(const {box,title} of coreControls)box.hidden=!title.toLocaleLowerCase(project.locale).includes(query);
    noMatches.hidden=coreControls.some(({box})=>!box.hidden);
  };
  function refreshExtraCards(values) {
    extraGrid.replaceChildren();
    extraControls=Object.entries(values).map(([key,value])=>measurementCard(extraGrid,key,key,()=>value,false));
    if(!extraControls.length)note(tr('No additional measurements'),false,extraGrid);
  }
  function refreshComparison() {
    for(const control of [...coreControls,...extraControls])drawDifference(control);
  }
  function refreshMeasurements(controls=[...coreControls,...extraControls]) {
    for(const control of controls) {
      const displayed=control.value()/units[project.unit];
      control.unitText.textContent=tr(project.unit);
      if(control.field instanceof HTMLInputElement)control.field.value=Number.isFinite(displayed)?+displayed.toFixed(4):'';
      else control.field.textContent=valueFormat.format(displayed);
      drawDifference(control);
    }
  }
  refreshExtraCards(exactExtras);
  refreshMeasurements();
  prepareUnits=()=>{
    check(Object.values(edits).every(Number.isFinite),tr('Finish editing measurements before switching units'));
    return extraValues();
  };
  refreshUnits=values=>{
    exactExtras=values;
    custom.previousElementSibling.textContent=tr('Additional measurements · {0}',project.unit);
    custom.setAttribute('aria-label',custom.previousElementSibling.textContent);
    custom.value=pretty(displayExtras(values));
    refreshExtraCards(values);
    refreshMeasurements();
  };
  function extraValues() {
    const extra=JSON.parse(custom.value);
    check(extra&&typeof extra==='object'&&!Array.isArray(extra)&&!Object.keys(extra).some(k=>Object.hasOwn(fields,k)),
      tr('Enter additional measurements as an object without repeating keys from the table'));
    const values=Object.keys(extra).length?lengths(extra,project.unit):{};
    for(const [key,value] of Object.entries(exactExtras))if(extra[key]===value/units[project.unit])values[key]=value;
    return values;
  }
  function save(duplicate) {
    const next=structuredClone(m),values=extraValues();
    next.measurements={...Object.fromEntries(Object.keys(fields).map(k=>[k,m.measurements[k]])),...edits,...values};
    next.measurement_sources={...m.measurement_sources,...sourceEdits};
    for(const key of Object.keys(edits))
      if(!Object.hasOwn(sourceEdits,key))next.measurement_sources[key]='measured';
    for(const key of Object.keys(values))
      if(values[key]!==m.measurements[key]&&!Object.hasOwn(sourceEdits,key))
        next.measurement_sources[key]='measured';
    for(const key of Object.keys(next.measurements))next.measurement_sources[key]??='measured';
    for(const key of Object.keys(next.measurement_sources))
      if(!Object.hasOwn(next.measurements,key))delete next.measurement_sources[key];
    if(Object.keys(edits).length||Object.keys(values).length!==extraFields.length||
      extraFields.some(([key,value])=>values[key]!==value))delete next.designation;
    Object.assign(next,{name:name.value,library:library.value,age:age.value});
    if(duplicate) {next.id=crypto.randomUUID();delete next.client;if(next.name===m.name)next.name+=tr(' · copy');}
    change(state=>{
      if(duplicate) state.models.push(next);
      else state.models[state.models.findIndex(x=>x.id===m.id)]=next;
      state.modelId=next.id;syncModel(state);
    });
  }
  const actions=panel(side,'Profile actions','3D mannequin');
  action(actions,'Create model from fields','apply',()=>save(true));
  if(s.models.length>1) {
    const remove=action(actions,'Delete mannequin','eraser',()=>{
      if(!confirm(tr('Delete this mannequin? This cannot be undone.')))return;
      change(state=>{
        state.models=state.models.filter(item=>item.id!==m.id);
        state.modelId=state.models[0].id;
        if(state.compare===m.id)state.compare=state.modelId;
        syncModel(state);
      });
    });
    remove.disabled=!allowed(s,'edit');
  }
  action(actions,'Duplicate','save-project-as',()=>change(state=>{
    const copy=structuredClone(m);copy.id=crypto.randomUUID();copy.name+=tr(' · copy');
    delete copy.client;
    state.models.push(copy);state.modelId=copy.id;
  }));
  const client=clientPanel(view,m,fn=>change(()=>fn(model())),download);
  shortcut('Client record','Fitting',client.firstElementChild);
}

  function customSource(s,measurements=model().measurements) {
    return patternSource({...project,studio:s},measurements);
  }
  function generate(s,design) {
    const result=construct(model(),design);
    pack(result.pieces);
    delete s.patternSize;
    project.pieces=result.pieces;project.garment_name=templates[design.kind];
    project.annotations=[];s.design=design;s.markings=result.markings;s.seams=result.seams;
    s.resolved=result.resolved;s.layout=null;s.nativeEdits=false;
    const preset=Object.keys(nativeEase).find(key=>nativeEase[key]===result.resolved.ease);
    if(preset)project.ease=preset;
    if(!project.layers.some(l=>l.id==='fabric'))
      project.layers.push({id:'fabric',name:tr('Main fabric'),visible:true,color:'#1E293B'});
  }
  function selected() {
    const item=project.pieces.find(p=>p.id===selection)||project.pieces[0];
    selection=item.id;return item;
  }
  function patternPage(start) {
    check(project.pieces.length,tr('Import or draw a piece in the native editor first'));
    const s=studio(),p=selected();
    const canEdit=allowed(s,'edit');
    let targets;
    function showTargets() {
      if(!s.design)return;
      const kind=s.design.kind,dim=dimensions(model(),s.resolved?.ease??s.design.options.ease??options.ease,kind);
      targets.replaceChildren();
      const keys=circumferenceKeys(kind);
      if(keys.length)table([tr('Circumferences ({0})',project.unit),tr('Body'),tr('Target with ease')],keys.map(k=>
        [fields[k]??tr('Head circumference'),model().measurements[k]===undefined?tr('ESTIMATE'):
          displayLength(model().measurements[k]*10),displayLength(dim[k])]),targets);
    }
    const layers=new Map(project.layers.map(layer=>[layer.id,layer]));
    const pieceColor=piece=>layers.get(piece.layer)?.color??piece.stroke??'#1e293b';
    const pieceStrip=el('div',null,view,'draft-piece-strip');
    const pieceBrowser=el('div',null,pieceStrip,'draft-piece-browser');
    const stripHead=el('div',null,pieceBrowser,'draft-strip-head');
    el('h3',tr('Pattern pieces'),stripHead);
    el('span',String(project.pieces.length),stripHead,'draft-count');
    const pieces=el('div',null,pieceBrowser,'draft-piece-choices');
    const cardSizes=[];
    for(const piece of project.pieces) {
      const layer=layers.get(piece.layer),color=pieceColor(piece);
      const pick=button('',()=>selectPiece(piece.id),pieces);
      pick.setAttribute('aria-pressed',String(piece.id===p.id));
      pick.title=layer?.visible===false?`${piece.name} · ${tr('Hidden')}`:piece.name;
      pick.style.setProperty('--piece-color',color);
      if(layer?.visible===false)pick.dataset.hidden='true';
      const box=bounds(contour(piece)),pad=Math.max(box.w,box.h)*.08||1;
      const thumb=svgElement('svg',{class:'draft-piece-thumb','aria-hidden':'true',
        viewBox:`${box.x-pad} ${box.y-pad} ${box.w+2*pad} ${box.h+2*pad}`});
      thumb.append(svgElement('path',{d:pathData(piece),fill:color,'fill-opacity':.15,stroke:color,
        'stroke-width':2,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'}));
      if(piece.grain_start&&piece.grain_end)thumb.append(svgElement('line',{x1:piece.grain_start[0],y1:piece.grain_start[1],
        x2:piece.grain_end[0],y2:piece.grain_end[1],stroke:color,'stroke-width':1.2,'stroke-dasharray':'3 2',
        'vector-effect':'non-scaling-stroke'}));
      pick.append(thumb);
      const label=el('span',null,pick,'draft-piece-text');
      el('strong',piece.name,label);
      cardSizes.push([piece,el('small',null,label)]);
      if(layer?.visible===false)el('small',tr('Hidden'),label);
    }
    const summary=el('div',null,pieceStrip,'draft-piece-summary');
    summary.style.setProperty('--piece-color',pieceColor(p));
    const summaryTitle=el('h3',null,summary);
    el('span',null,summaryTitle,'draft-piece-swatch').style.backgroundColor=pieceColor(p);
    el('span',p.name,summaryTitle);
    el('small',`${layers.get(p.layer)?.name??p.layer} · ${p.cut_instruction||'—'}`,summaryTitle);
    const summaryMetrics=el('dl',null,summary,'review-metrics');
    const summaryValues=Object.fromEntries(['Width','Height','Perimeter','Area','Segments'].map(label=>{
      const item=el('div',null,summaryMetrics);
      el('dt',tr(label),item);
      return [label,el('dd',null,item)];
    }));
    const quickActions=el('div',null,summary,'draft-action-row');
    function drawSizes() {
      const unit=tr(project.unit),format=new Intl.NumberFormat(project.locale,{maximumFractionDigits:2});
      for(const [piece,size] of cardSizes) {
        const {width,height}=measurePiece(piece,project.unit);
        size.textContent=`${format.format(width)} × ${format.format(height)} ${unit}`;
      }
      const current=measurePiece(p,project.unit);
      summaryValues.Width.textContent=`${format.format(current.width)} ${unit}`;
      summaryValues.Height.textContent=`${format.format(current.height)} ${unit}`;
      summaryValues.Perimeter.textContent=`${format.format(current.perimeter)} ${unit}`;
      summaryValues.Area.textContent=`${format.format(current.area)} ${unit}²`;
      summaryValues.Segments.textContent=String(current.segments.length);
    }
    drawSizes();
    const viewportKey=JSON.stringify([s.workshop.activeId,project.garment_name,p.id]);
    const {svg,redraw,selectPiece}=patternPreview({
      refreshTargets:()=>{drawSizes();showTargets();refreshTools();},viewport:draftViewports.get(viewportKey)
    });
    const rememberViewport=()=>{
      draftViewports.delete(viewportKey);
      draftViewports.set(viewportKey,svg.getAttribute('viewBox'));
      if(draftViewports.size>64)draftViewports.delete(draftViewports.keys().next().value);
    };
    boardBeside(project,svg,change);
    const layerOptions=foldout(tr('Layers'));
    for(const layer of project.layers) {
      const visible=input(`${layer.name} · visible`,layer.visible,'checkbox',layerOptions);
      visible.onchange=guard(()=>change(()=>{project.layers.find(item=>item.id===layer.id).visible=visible.checked;}));
    }
    builder(project,{change,model,source:customSource,generate,selected:p.id,start,download});
    const transform=foldout(tr('Position and orientation'));
    select(tr('Piece'),choices(project.pieces),selection,selectPiece,transform);
    if(s.design) {
      targets=el('div',null,view);
      showTargets();
    }
    const angle=input(tr('Rotation (°)'),90,'number',transform);
    const align=select(tr('Align to'),choices(project.pieces),project.pieces[0].id,null,transform);
    const axis=select(tr('Reference'),{0:tr('Left'),1:tr('Top')},'0',null,transform);
    const projectBefore=project.pieces;
    const modify=(fn,id=p.id)=>change(state=>{
      selection=id;
      const current=selected();
      const before=projectBefore.find(item=>item.id===id);
      fn(current,state,project);
      constrain(current,state.design?.constraints?.[current.id]??[]);
      const boundary=marks=>marks.find(m=>m.piece===id&&m.boundary);
      const cut=boundary(s.markings);
      if(cut&&JSON.stringify(cut.points)===JSON.stringify(boundary(state.markings)?.points))
        check(JSON.stringify([before.commands,before.seams])===JSON.stringify([current.commands,current.seams]),
          tr('Imported cutting line: redefine allowances before editing the outline.'));
      refreshNotches(project.pieces,state.markings,model(),state.design?.script);
      validatePieces([current]);state.layout=null;
      if(s.design&&retainFinishes(state.design,before,current,s.markings,state.markings))return;
      state.design={...freeDesign(project),constraints:state.design?.constraints||{}};
    });
    function create(commands,packSheet=false,name=tr('Freehand piece')) {
      change(state=>{
        const item=piece(crypto.randomUUID(),name,commands);
        const {x,y,w,h}=bounds(contour(item));
        item.grain_start=[x+w/2,y+.25*h];item.grain_end=[x+w/2,y+.75*h];
        validatePieces([item]);project.pieces.push(item);selection=item.id;
        if(packSheet)pack(project.pieces);
        if(state.design)state.design=freeDesign(project);
        state.layout=null;
      });
    }
    const refreshTools=cadTools(project,svg,p,{change,modify,create,model,start,redraw,rememberViewport});
    for(const [label,icon,run] of [
      ['Rotate 90°','rotate',()=>modify((item,state)=>rotate(item,90,false,state.markings))],
      ['Mirror piece','mirror',()=>modify((item,state)=>rotate(item,0,true,state.markings))]
    ]) {
      const quick=button('',run,quickActions);
      iconLabel(quick,icon,tr(label));
      quick.disabled=!canEdit;
    }
    iconLabel(button('',()=>navigate('Validation'),quickActions),'Validation',tr('Edit seams'));
    const transformTools=el('div',null,transform,'draft-action-row');
    const rotateButton=button(tr('Rotate'),()=>modify((item,state)=>rotate(item,number(angle.valueAsNumber,'Angle',-360,360),false,state.markings)),transformTools);
    iconLabel(rotateButton,'rotate',tr('Rotate'));
    const mirrorButton=button(tr('Mirror'),()=>modify((item,state)=>rotate(item,0,true,state.markings)),transformTools);
    iconLabel(mirrorButton,'mirror',tr('Mirror'));
    button(tr('Align'),()=>modify(item=>{
      const ref=project.pieces.find(a=>a.id===align.value);
      const k=Number(axis.value),key=k?'y':'x';
      item.position[k]=ref.position[k]+bounds(contour(ref))[key]-bounds(contour(item))[key];
    }),transformTools);
    if(s.workshop.preferences?.mode==='beginner') {
      note(tr('Switch to Studio mode for detailed properties, formulas and groups.'));
      return;
    }
    const inspector=foldout(tr('Piece properties'));
    const props=editor(tr('Inspector · points in mm, L, Q, C, Z, seams and hems'),p,inspector);
    const constraints=editor(tr('Constraints · from, to, kind, value'),s.design?.constraints?.[p.id]||[],inspector);
    const marks=editor(tr('Internal lines and darts'),s.markings.filter(m=>m.piece===p.id),inspector);
    note(tr('Constraints: horizontal, vertical, distance. Lines: fold, dart, pleat, construction or stitch. See the guide for examples.'),false,inspector);
    button(tr('Apply properties'),()=>modify((current,state)=>{
      const edited=JSON.parse(props.value),rules=JSON.parse(constraints.value),next=JSON.parse(marks.value);
      check(edited.id===current.id,tr('Piece identifiers cannot be changed'));
      const topology=item=>item.commands.map(c=>c.type).join('');
      if(topology(edited)!==topology(current)) {
        check(!state.seams.some(({a,b})=>a[0]===current.id||b[0]===current.id)&&
          !state.rules.some(rule=>rule.piece===current.id)&&!next.some(mark=>mark.spec),
          tr('Detach indexed seams, grading rules and notches before replacing segments.'));
      }
      constrain(edited,rules);
      Object.assign(current,edited);
      if(JSON.stringify(next)!==JSON.stringify(state.markings.filter(m=>m.piece===current.id)))
        state.markings=[...state.markings.filter(m=>m.piece!==current.id),...next];
      state.design??={};state.design.constraints??={};state.design.constraints[current.id]=rules;
      if(!project.layers.some(l=>l.id===edited.layer))project.layers.push({id:edited.layer,name:edited.layer,color:'#1E293B',visible:true});
    }),inspector);
    const marking=foldout(tr('Marking'));
    const label=input(tr('Label · use {size} for the size'),`${p.name} · {size}`,'text',marking);
    button(tr('Place label'),()=>modify((item,state)=>{
      const b=bounds(contour(item)),x=b.x+b.w*.25,y=b.y+b.h*.5;
      state.markings.push({piece:item.id,kind:'label',text:label.value,points:[[x,y],[x,y-8]]});
    }),marking);
    const markingKinds={dart:'Dart',pleat:'Pleat',fold:'Fold',construction:'Construction line',stitch:'Stitch',
      cut:'Cut',grain:'Grainline',notch:'Notch',drill:'Drill point',assembly:'Assembly',match:'Match'};
    const mark=select(tr('Marking'),Object.fromEntries(Object.entries(markingKinds).map(([key,label])=>[key,tr(label)])),'dart',null,marking);
    const markPts=editor(tr('Local points [x,y]'),[[60,0],[70,120],[80,0]],marking);
    button(tr('Add marking'),()=>modify((item,state)=>{
      const points=JSON.parse(markPts.value).map(point);
      check(points.length>0,tr('Points required'));
      if(mark.value==='notch') item.notches.push({position:points[0],type:'v',label:tr('Assembly')});
      else if(mark.value==='grain') {
        check(points.length===2,tr('Two points required'));
        [item.grain_start,item.grain_end]=points;
      } else state.markings.push({piece:item.id,kind:mark.value,points});
    }),marking);
    const pieceTools=foldout(tr('Pattern pieces'));
    const path=editor(tr('New piece · JSON path'),[['M',0,0],['L',100,0],['A',100,50,180],['L',0,100],['Z']],pieceTools);
    button(tr('Create piece'),()=>{
      const commands=[];
      for(const [kind,...v] of JSON.parse(path.value)) {
        if(kind==='A')commands.push(...arc(end(commands.at(-1)),point(v.slice(0,2)),v[2]));
        else {
          check(v.length===({M:2,L:2,C:6,Q:4,Z:0})[kind],tr('Invalid path parameters'));
          commands.push(command(kind,...Array.from({length:v.length/2},(_,i)=>point(v.slice(2*i,2*i+2)))));
        }
      }
      create(commands,true);
    },pieceTools);
    if(project.pieces.length>1)button(tr('Delete piece'),deleteSelectedPiece,pieceTools).disabled=!canEdit;
    const groupTools=foldout(tr('Groups'));
    const groups=editor(tr('Groups · name → piece IDs'),s.groups||{},groupTools);
    button(tr('Save groups'),()=>change(state=>{
      const value=JSON.parse(groups.value);
      for(const ids of Object.values(value)) check(Array.isArray(ids)&&ids.every(id=>project.pieces.some(i=>i.id===id)),tr('Invalid group'));
      state.groups=value;
    }),groupTools);
  }

  function gradePage() {
    const s=studio(),db=s.catalog;
    view.classList.add('grading-workspace');
    const chart=db.standards.find(c=>c.id===(tableId||s.grade?.chart))||db.standards[0];
    const saved=s.grade?.chart===chart.id&&(!s.grade.version||s.grade.version===chart.version)?s.grade:null;
    if(!saved)currentGrades=[];
    const setup=foldout(tr('Size chart'));
    select(tr('Size chart'),choices(db.standards),chart.id,id=>{tableId=id;render();},setup);
    note(provenance(chart),false,setup);
    if(s.grade&&!saved)note(tr('Different chart selected. Overlay sizes to replace the saved grading.'),true,setup);
    const sizing=foldout(tr('Sizing'));
    const sizeActions=el('div',null,sizing,'draft-action-row');
    const sizeChoices=el('div',null,sizing,'grading-size-choices');
    const availableLabels=chart.rows.filter(row=>row.body);
    const selectedLabels=new Set(saved?.labels??availableLabels.map(r=>r.label));
    const labelControls=availableLabels.map(row=>
      input(row.label,selectedLabels.has(row.label),'checkbox',sizeChoices));
    const sizeCount=el('p',null,sizing);
    function countSizes() {
      sizeCount.textContent=tr('Selected sizes: {0} / {1}',labelControls.filter(field=>field.checked).length,labelControls.length);
    }
    for(const [text,checked] of [['Select all',true],['Clear selection',false]]) {
      button(tr(text),()=>{
        for(const field of labelControls)field.checked=checked;
        countSizes();
      },sizeActions).disabled=!labelControls.length;
    }
    for(const field of labelControls)field.onchange=countSizes;
    countSizes();
    const dimensions=foldout(tr('Independent dimensions'));
    const selectedDims=new Set(saved?.dims??chart.definitions.map(d=>d.key));
    const dimensionControls=chart.definitions.map(def=>
      input(fields[def.key]??def.name,selectedDims.has(def.key),'checkbox',dimensions));
    let offsetRows=structuredClone(saved?s.rules:[]),offsetControls=[],selectedOffsetIndex=0;
    const rulePanel=foldout(tr('Point rules'));
    const offsetEditor=el('div',null,rulePanel,'point-offset-editor');
    const anchorMap=drawing(project.pieces,s.markings);
    anchorMap.classList.add('grading-anchor-map');
    anchorMap.setAttribute('role','group');
    anchorMap.setAttribute('aria-label',tr('Select grading rule'));
    const anchors=[];
    function buildAnchorPoints() {
      const box=anchorMap.viewBox.baseVal,radius=Math.max(box.width,box.height)*.008;
      for(const source of project.pieces)for(const [index,point] of source.commands.entries()) {
        if(point.type==='Z')continue;
        const endpoint=point.type==='C'?point.p3:point.type==='Q'?point.p2:point.p1;
        if(!endpoint)continue;
        const anchor=svgElement('circle',{cx:endpoint[0]+source.position[0],
          cy:endpoint[1]+source.position[1],r:radius,class:'grading-anchor-point',tabindex:0,role:'button',
          'aria-label':`${source.name} · ${tr('Point index')} ${index+1}`});
        anchors.push({anchor,id:source.id,index,nodeId:point.nodeId});
        const choosePoint=()=>{
          const rule=offsetControls[selectedOffsetIndex];
          if(!rule)return;
          rule.piece.value=source.id;
          rule.index.value=String(index);
          rule.index.max=String(source.commands.length-1);
          rule.nodeId=undefined;
          refreshAnchors();
        };
        anchor.onclick=event=>{event.stopPropagation();choosePoint();};
        anchor.onkeydown=event=>{
          if(event.key==='Enter'||event.key===' ') {
            event.preventDefault();choosePoint();
          }
        };
        anchorMap.append(anchor);
      }
    }
    function refreshAnchors() {
      const rule=offsetControls[selectedOffsetIndex];
      for(const {anchor,id,index,nodeId} of anchors) {
        const active=rule?.piece.value===id&&(rule.nodeId?rule.nodeId===nodeId:Number(rule.index.value)===index);
        if(active)anchor.setAttribute('data-selected','true');
        else anchor.removeAttribute('data-selected');
        anchor.setAttribute('aria-pressed',String(active));
        anchor.setAttribute('tabindex',rule?'0':'-1');
      }
    }
    buildAnchorPoints();
    function readOffsets() {
      return offsetControls.map(row=>{
        const index=row.index.valueAsNumber;
        return {piece:row.piece.value,index,nodeId:row.nodeId,
          dx:row.dx.valueAsNumber,dy:row.dy.valueAsNumber,label:row.label.value.trim()};
      });
    }
    function drawOffsets() {
      offsetEditor.replaceChildren();offsetControls=[];
      if(offsetRows.some(rule=>rule.nodeId&&!project.pieces.find(p=>p.id===rule.piece)?.commands
        .some(command=>command.nodeId===rule.nodeId)))
        note(tr('A grading anchor no longer exists. Choose a new point index to reassign the rule.'),true,offsetEditor);
      const grid=el('div',null,offsetEditor,'point-offset-grid');
      for(const [i,rule] of offsetRows.entries()) {
        const row=el('div',null,grid,'point-offset-row');
        const source=project.pieces.find(p=>p.id===(rule.piece??project.pieces[0].id));
        const anchoredIndex=rule.nodeId?source?.commands.findIndex(command=>command.nodeId===rule.nodeId):-1;
        const controls={
          piece:select(tr('Piece'),choices(project.pieces),rule.piece??project.pieces[0].id,undefined,row),
          index:input(tr('Point index'),anchoredIndex>=0?anchoredIndex:rule.index??0,'number',row),
          dx:input(tr('Horizontal offset (mm)'),rule.dx??0,'number',row),
          dy:input(tr('Vertical offset (mm)'),rule.dy??0,'number',row),
          label:input(tr('Size label'),rule.label??'','text',row)
        };
        controls.nodeId=rule.nodeId;
        controls.index.min=0;controls.index.max=project.pieces.find(p=>p.id===controls.piece.value).commands.length-1;
        controls.index.step=1;
        controls.piece.onchange=()=>{
          controls.nodeId=undefined;
          controls.index.max=project.pieces.find(p=>p.id===controls.piece.value).commands.length-1;
          refreshAnchors();
        };
        controls.index.oninput=()=>{controls.nodeId=undefined;refreshAnchors();};
        controls.label.oninput=()=>{
          const option=ruleSelector?.options[i];
          if(option)option.textContent=controls.label.value.trim()||`${tr('Point index')} ${controls.index.valueAsNumber+1}`;
        };
        offsetControls.push(controls);
        button(tr('Remove rule'),()=>{offsetRows=readOffsets();offsetRows.splice(i,1);drawOffsets();},row);
      }
      selectedOffsetIndex=Math.min(selectedOffsetIndex,offsetControls.length-1);
      const ruleSelector=select(tr('Select grading rule'),
        Object.fromEntries(offsetControls.map((row,index)=>[index,
          row.label.value.trim()||`${tr('Point index')} ${row.index.valueAsNumber+1}`])),
        offsetControls.length?String(selectedOffsetIndex):'',undefined,offsetEditor);
      ruleSelector.disabled=!offsetControls.length;
      ruleSelector.onchange=()=>{selectedOffsetIndex=Number(ruleSelector.value);refreshAnchors();};
      refreshAnchors();
    }
    drawOffsets();
    const addRule=button('',()=>{
      offsetRows=readOffsets();
      offsetRows.push({piece:project.pieces[0].id,index:0,dx:0,dy:0,label:''});
      selectedOffsetIndex=offsetRows.length-1;
      drawOffsets();
    },rulePanel);
    iconLabel(addRule,'nodes',tr('Add point rule'));
    rulePanel.prepend(addRule);
    const customPanel=foldout(tr('Custom measurements'));
    const customEditor=el('div',null,customPanel,'point-offset-editor');
    let customRows=structuredClone(s.customMeasures??[]),customControls=[];
    const segmentNodes=(source,index)=>{
      const start=source?.commands?.[index];
      const next=source?.commands?.[index+1];
      const end=next?.type==='Z'?source.commands[0]:next;
      return start?.nodeId&&end?.nodeId?{startNodeId:start.nodeId,endNodeId:end.nodeId}:null;
    };
    function readCustomMeasures() {
      return customControls.map(control=>{
        const definition=control.definition,pieceId=control.piece.value,index=control.segment.value;
        const source=project.pieces.find(item=>item.id===pieceId);
        const nodes=index!==''&&source?segmentNodes(source,Number(index)):null;
        return {...definition,name:control.name.value.trim(),piece:pieceId,
          startNodeId:nodes?.startNodeId??(pieceId===control.initialPiece?definition.startNodeId:undefined),
          endNodeId:nodes?.endNodeId??(pieceId===control.initialPiece?definition.endNodeId:undefined)};
      });
    }
    function drawCustomMeasures() {
      customEditor.replaceChildren();customControls=[];
      for(const [i,definition] of customRows.entries()) {
        const row=el('div',null,customEditor,'point-offset-row');
        const source=project.pieces.find(item=>item.id===definition.piece);
        const pieceChoices=choices(project.pieces);
        if(definition.piece&&!source)pieceChoices[definition.piece]=tr('Missing piece: {0}',definition.piece);
        const piece=select(tr('Piece'),pieceChoices,definition.piece??project.pieces[0]?.id,undefined,row);
        const name=input(tr('Measurement name'),definition.name??'', 'text',row);
        name.maxLength=80;
        const anchorIndex=source?customMeasureSegment(source,definition):-1;
        const segment=select(tr('Segment'),{'':tr('Choose segment')},
          anchorIndex>=0?String(anchorIndex):'',undefined,row);
        const controls={definition,initialPiece:definition.piece,piece,name,segment};
        const fillSegments=(selected='')=>{
          const current=project.pieces.find(item=>item.id===piece.value);
          const options={'':tr('Choose segment')};
          for(let index=0;index<Math.max(0,(current?.commands?.length??1)-1);index++)
            options[index]=tr('Segment {0}',index+1);
          segment.replaceChildren(...Object.entries(options).map(([value,label])=>{
            const option=document.createElement('option');
            option.value=value;option.textContent=label;return option;
          }));
          segment.value=selected;
        };
        fillSegments(anchorIndex>=0?String(anchorIndex):'');
        piece.onchange=()=>fillSegments('');
        customControls.push(controls);
        button(tr('Remove measurement'),()=>{
          customRows=readCustomMeasures();customRows.splice(i,1);drawCustomMeasures();
        },row).disabled=!allowed(s,'edit');
        if(customMeasureSegment(source,definition)<0)
          note(tr('Custom measurement anchor is stale: {0}. Choose a new segment before relying on its POM value.',
            definition.name||tr('Measurement name')),true,customEditor);
        name.disabled=piece.disabled=segment.disabled=!allowed(s,'edit');
      }
    }
    drawCustomMeasures();
    const addCustomMeasure=button('',()=>{
      const definitions=readCustomMeasures(),name=tr('Custom measurement {0}',definitions.length+1);
      change((state,doc)=>{
        for(const piece of doc.pieces)for(const command of piece.commands)
          command.nodeId??=crypto.randomUUID();
        state.customMeasures=[...definitions,{id:crypto.randomUUID(),name,piece:doc.pieces[0].id}];
      });
    },customPanel);
    iconLabel(addCustomMeasure,'nodes',tr('Add custom measurement'));
    addCustomMeasure.disabled=!allowed(s,'edit')||!project.pieces.length;
    const saveCustomMeasures=button('',()=>{
      const definitions=readCustomMeasures().map(definition=>({
        ...definition,name:text(definition.name,tr('Measurement name'))
      }));
      unique(definitions,'name');
      change(state=>{state.customMeasures=definitions;state.layout=null;});
    },customPanel);
    iconLabel(saveCustomMeasures,'save-project',tr('Save custom measurements'));
    saveCustomMeasures.disabled=!allowed(s,'edit');
    function compute(input,done,edit=false) {
      activeView?.dispose();
      const task=requestGrades(input);
      activeView={dispose(){task.cancel();release();}};
      const pending=activeView;
      status(tr('Calculating sizes…'));
      const finished=task.promise.then(guard(rows=>{
        if(activeView!==pending)return;
        activeView=null;done(rows);
      }),error=>{
        if(activeView!==pending)return;
        activeView=null;status(error.message,true);
      }).finally(release);
      function release() {
        if(pendingGradeEdit!==finished)return;
        pendingGradeEdit=null;$('#apply').disabled=false;
      }
      if(edit){pendingGradeEdit=finished;$('#apply').disabled=true;}
    }
    const applyGrade=button('',()=>{
      const selection={chart:chart.id,version:chart.version,
        labels:labelControls.flatMap((control,i)=>control.checked?[availableLabels[i].label]:[]),
        dims:dimensionControls.flatMap((control,i)=>control.checked?[chart.definitions[i].key]:[])};
      const offsets=readOffsets().filter(rule=>rule.label);
      const customMeasures=readCustomMeasures();
      const revision=projectRevision;
      compute(gradingInput(project,selection,offsets,customMeasures),results=>{
        if(revision!==projectRevision)return;
        change(state=>{state.grade=selection;state.rules=offsets;state.customMeasures=customMeasures;state.layout=null;},false);
        currentGrades=results;render();
      },true);
    },setup);
    iconLabel(applyGrade,'Grading',tr('Overlay sizes'));
    applyGrade.classList.add('active');
    setup.prepend(applyGrade);
    if(!currentGrades.length&&saved) {
      const input=gradingInput(project);
      currentGrades=solvedGrades.get(JSON.stringify(input))??[];
      if(!currentGrades.length)compute(input,results=>{currentGrades=results;render();});
    }
    if(!currentGrades.length) {
      const empty=el('div',null,view,'production-overview');
      el('h2',saved?tr('Calculating sizes…'):tr('No graded sizes yet'),empty);
      note(tr('Choose sizes and dimensions, then overlay them to compare every graded outline.'),false,empty);
      const start=button('',()=>applyGrade.click(),el('div',null,empty,'draft-action-row'));
      iconLabel(start,'Grading',tr('Overlay selected sizes'));
      start.classList.add('active');
      start.disabled=!labelControls.length;
      view.append(anchorMap);return;
    }
    const stacked=[];
    const results=[];
    currentGrades.forEach((result,i)=>{
      const color=`hsl(${(i*137)%360} 75% 42%)`;
      for(const p of result.pieces) {
        const src=project.pieces.find(q=>q.id===p.id);
        stacked.push({...p,position:src.position,seams:[],stroke:color,stroke_width:3});
      }
      results.push({label:result.label,color,issues:result.report.length?result.report.filter(r=>!r.valid).length:null});
    });
    const overlay=drawing(stacked);
    for(const [i,g] of [...overlay.children].entries()) {
      const result=currentGrades[Math.floor(i/project.pieces.length)];
      g.setAttribute('data-size',result.label);
    }
    const summary=el('div',null,view,'production-overview');
    el('h2',tr('Graded size results'),summary);
    const cards=el('div',null,summary,'grading-result-cards');
    const resultActions=el('div',null,summary,'draft-action-row');
    const size=select(tr('Isolate size'),{'':tr('Overlay'),...pairs(currentGrades.map(g=>g.label))},'',isolate);
    const sizeButtons=new Map();
    function isolate(label) {
      size.value=label;
      for(const g of overlay.children)g.style.display=!label||g.dataset.size===label?'':'none';
      for(const [key,control] of sizeButtons)control.setAttribute('aria-pressed',String(key===label));
      create.disabled=!label||!allowed(s,'edit');
    }
    for(const {label,color,issues} of [{label:'',color:null,issues:null},...results]) {
      const control=button('',()=>isolate(label),cards);
      control.setAttribute('aria-pressed',String(!label));
      if(color)el('span',null,control,'draft-piece-swatch').style.backgroundColor=color;
      el('strong',label||tr('Overlay'),control);
      if(label)el('small',issues===null?tr('Seams not checked'):tr('Seams outside tolerance: {0}',issues),control);
      sizeButtons.set(label,control);
    }
    view.append(overlay);
    const create=button('',()=>{
      const row=currentGrades.find(r=>r.label===size.value);
      check(row,tr('Isolate a size to apply'));
      const id=activeProject(s.workshop);
      change(()=>{
        project=createProject(project,`${id.name} · ${row.label}`,id.collectionId,'');
        const next=studio();
        Object.assign(model(),{measurements:structuredClone(row.body),designation:row.designation});
        for(const key of nativeFields)project.measurements[key+'_cm']=row.body[key];
        project.pieces=structuredClone(row.pieces);pack(project.pieces);
        Object.assign(next,{design:null,markings:evaluatedMarkings(row.markings),seams:row.seams,resolved:row.resolved,
          grade:null,rules:[],patternSize:row.designation,
          layout:null,layouts:[],baseMeasurements:structuredClone(row.body)});
        selection=tableId=undefined;
      });
      navigate('2D pattern');
    },resultActions);
    iconLabel(create,'save-project-as',tr('Create project for this size'));
    create.disabled=true;
    const points=foldout(tr('Points of measure · excluding allowances'),view);
    const pointTable=el('div',null,points,'grading-pom-table');
    displayUnits(()=>{
      const [head,...values]=pomTable(currentGrades,project.unit);
      pointTable.replaceChildren();
      table(head,values,pointTable);
    });
    const exportCsv=button('',()=>download('POM.csv',csv(pomTable(currentGrades,project.unit,true))),resultActions);
    iconLabel(exportCsv,'save-project',tr('Export measurements as CSV'));
    view.append(anchorMap);
  }

  function fabricPage() {
    const s=studio(),activeFabric=fabric();
    const pick=fabricTypes.find(type=>type.key===catalogPick);
    if(!pick)catalogPick=undefined;
    const savedType=!pick&&libraryCategory==='mine'?savedFabricType({...activeFabric,category:materialKey(activeFabric.category)}):null;
    if(savedFabricDraft?.id!==activeFabric.id||!savedType)savedFabricDraft=undefined;
    const savedChoices=savedFabricDraft?.choices??{};
    const preview=savedType&&savedFabricPreview(activeFabric,savedType,savedChoices);
    const draft=!!(pick||preview),editable=allowed(s,'edit');
    const f=pick?catalogFabric(pick,catalogVariant):preview??activeFabric;
    textilePreview.fabric=draft?f:undefined;
    textilePreview.map='fabric';
    const assign=id=>{
      libraryCategory='mine';
      chooseProjectFabric(id);
    };
    const actions=el('div',null,side,'draft-action-row');
    const edit=button(tr('Edit fabric'),()=>save(false),actions);
    iconLabel(edit,'save-project',tr('Edit fabric'));
    edit.classList.toggle('active',!draft);edit.disabled=draft||!editable;
    const copy=button(tr('Add as new fabric'),()=>save(true),actions);
    iconLabel(copy,'save-project-as',tr('Add as new fabric'));
    copy.classList.toggle('active',draft);copy.disabled=!editable;
    const identity=foldout(tr('Selected fabric'));
    select(tr('Selected fabric'),choices(s.fabrics),activeFabric.id,assign,identity);
    if(pick)note(tr('Catalogue example: adjust the values, then Add as new fabric.'),true,identity);
    if(preview)note(tr('Variant preview: verify the supplier’s values before saving a new fabric.'),true,identity);
    note(tr('Fabric families have no certified defaults. Enter your supplier’s values.'),true);
    const originalCategory=materialKey(f.category);
    const category=select(tr('Family'),Object.fromEntries(materials.map(key=>[key,tr(key)])),originalCategory,null,identity);
    const structure=select(tr('Fabric structure'),{},'',null,identity);
    const surface=()=>category.value===originalCategory?f.swatch?.pattern:undefined;
    const refreshStructures=value=>{
      structure.replaceChildren();
      el('option',tr('Not specified'),structure).value='';
      for(const [key,label] of Object.entries(fabricStructures))
        if(fabricStructureAllowed(category.value,key,surface()))el('option',tr(label),structure).value=key;
      structure.value=fabricStructureAllowed(category.value,value,surface())?value:'';
    };
    refreshStructures(f.structure??'');
    category.onchange=()=>refreshStructures(structure.value);
    if(f.structure&&structure.value!==f.structure)
      note(tr('The saved structure does not match this family. Choose a compatible structure before saving.'),true,identity);
    const physical=foldout(tr('Physical properties'));
    const performance=foldout(tr('Stretch and drape'));
    const calibration=foldout(tr('Manual fabric stretch test'));
    const appearance=foldout(tr('Fabric appearance'));
    const sourcing=foldout(tr('Fabric sourcing and finish'));
    const previousTest=f.calibration??{gaugeLengthMm:100,holdSeconds:10,warpLoadN:5,warpLoadedMm:120,
      warpRecoveredMm:105,weftLoadN:5,weftLoadedMm:110,weftRecoveredMm:102};
    const testFields=Object.fromEntries([
      ['gaugeLengthMm','Gauge length (mm)',10,1000],
      ['holdSeconds','Hold time (s)',1,300],
      ['warpLoadN','Warp test load (N)',.01,1000],
      ['warpLoadedMm','Warp loaded length (mm)',.01,6000],
      ['warpRecoveredMm','Warp recovered length (mm)',.01,6000],
      ['weftLoadN','Weft test load (N)',.01,1000],
      ['weftLoadedMm','Weft loaded length (mm)',.01,6000],
      ['weftRecoveredMm','Weft recovered length (mm)',.01,6000]
    ].map(([key,label,min,max])=>{
      const field=input(tr(label),previousTest[key],'number',calibration);
      field.min=min;field.max=max;
      return [key,field];
    }));
    const measuredAt=input(tr('Measurement date'),f.calibration?.measuredAt??new Date().toISOString().slice(0,10),
      'date',calibration);
    note(tr('Manual measurements are observations, not a standardized lab test or certified fabric specification.'),true,calibration);
    let calibrationRecord=f.calibration;
    const details=Object.fromEntries(Object.entries({colorCode:tr('Supplier shade code'),reference:tr('Item reference'),
      lot:tr('Dye lot'),finish:tr('Fabric finish')}).map(([key,label])=>{
      const field=input(label,f[key]??'','text',sourcing);
      field.maxLength=key==='finish'?240:120;
      return [key,field];
    }));
    note(tr('Keep the supplier shade code and dye lot separately from the screen color.'),false,sourcing);
    const form={},dimensions={};
    for(const [parent,labels] of [
      [identity,{name:'Name',composition:'Composition'}],
      [physical,{gsm:'Weight (g/m²)',width:'Fabric width',thickness:'Thickness',repeatX:'Weft repeat',repeatY:'Warp repeat',directional:'Directional'}],
      [performance,{warp:'Warp',weft:'Weft',stretchWarp:'Warp stretch (%)',stretchWeft:'Weft stretch (%)',
        shrinkWarp:'Warp shrinkage (%)',shrinkWeft:'Weft shrinkage (%)',bending:'Bending (0–1)',shear:'Shear (0–1)',
        friction:'Friction (0–1)',drape:'Drape (0–1)'}],
      [appearance,{color:'Color',texture:'Texture reference'}],
      [sourcing,{cost:'Price / m',supplier:'Supplier'}]
    ])for(const [k,title] of Object.entries(labels)) {
      if(['width','thickness','repeatX','repeatY'].includes(k))dimensions[k]=lengthInput(tr(title),f[k]??0,project.unit,parent);
      else form[k]=input(tr(title),f[k],k==='color'?'color':k==='directional'?'checkbox':undefined,parent);
    }
    for(const key of ['stretchWarp','stretchWeft'])form[key].oninput=()=>{calibrationRecord=undefined;};
    const applyCalibration=button(tr('Apply measured stretch'),()=>{
      const result=calculateFabricCalibration({
        measuredAt:measuredAt.value,
        ...Object.fromEntries(Object.entries(testFields).map(([key,field])=>[key,field.valueAsNumber]))
      });
      form.stretchWarp.value=result.stretchWarp;
      form.stretchWeft.value=result.stretchWeft;
      calibrationRecord=result.calibration;
      status(tr('Measured stretch calculated. Save fabric to keep it.'));
    },calibration);
    applyCalibration.disabled=!allowed(s,'edit');
    const density=input(tr('Measured density (kg/m³)'),f.density??'','number',physical);
    note(tr('Calculated bulk density: {0} kg/m³. Leave measured density blank if unknown. A repeat of 0 imposes no matching.',(f.gsm/f.thickness).toFixed(2)),false,physical);
    upload(tr('Local texture'),'image/png,image/jpeg,image/webp',async file=>{
      const image=await thumbnail(file);
      check(density.isConnected,tr('Fabric changed. Reload the texture.'));
      if(draft){f.image=image;f.imageColor=f.color;delete f.swatch;hero.querySelector('img').src=image;return;}
      change(state=>{
        Object.assign(fabric(),{image,imageColor:f.color});
        delete fabric().swatch;
        selectFabric(state,f.id);invalidateFabricLayouts(state,f.id);
      });
    },appearance);
    if(f.image&&!draft)button(tr('Remove texture'),()=>change(state=>{
      delete fabric().image;delete fabric().imageColor;delete fabric().swatch;
      selectFabric(state,f.id);invalidateFabricLayouts(state,f.id);
    }),appearance);
    function save(copy) {
      const current={...f,category:category.value};
      if(structure.value)current.structure=structure.value;else delete current.structure;
      for(const [key,field] of Object.entries(details)) {
        const value=field.value.trim();
        if(value)current[key]=value;else delete current[key];
      }
      for(const [key,field] of Object.entries(form))current[key]=field.type==='number'?field.valueAsNumber:
        field.type==='checkbox'?field.checked:field.value;
      for(const [key,field] of Object.entries(dimensions))current[key]=field.mm;
      if(calibrationRecord)current.calibration=calibrationRecord;else delete current.calibration;
      if(density.value==='')delete current.density;else current.density=density.valueAsNumber;
      check(fabricStructureAllowed(current.category,current.structure,surface()),tr('Invalid fabric data'));
      if(current.swatch&&(current.category!==originalCategory||current.structure!==f.structure)) {
        delete current.swatch;delete current.image;delete current.imageColor;
      }
      if(current.swatch&&(copy||current.color!==f.color)) {
        const {pattern,style}=savedFabricType(current);
        if(current.color!==f.color||pattern!==current.swatch.pattern||style!==current.swatch.style) {
          current.swatch={...current.swatch,pattern,style};
          current.image=fabricTexture(pattern,current.color,style);
          current.imageColor=current.color;
        }
      }
      if(current.image&&current.image===f.image&&current.color!==f.color)current.imageColor??=f.color;
      validateFabric(current);
      if(copy){clearFabricDraft();libraryCategory='mine';}
      change(state=>{
        if(copy) {current.id=crypto.randomUUID();state.fabrics.push(current);}
        else {
          state.fabrics[state.fabrics.findIndex(item=>item.id===f.id)]=current;
          invalidateFabricLayouts(state,f.id);
        }
        selectFabric(state,current.id);
      });
      if(pick&&copy)status(tr('{0} added. Replace the indicative values with your supplier’s values.',current.name));
    }
    const fabricDocuments=[project,...s.workshop.projects.map(item=>item.document).filter(Boolean)];
    const fabricUsed=fabricDocuments.some(doc=>doc.studio.fabricId===f.id);
    if(s.fabrics.length>1&&!fabricUsed&&!draft) {
      const remove=button(tr('Delete fabric'),()=>{
        if(!confirm(tr('Delete this fabric? This cannot be undone.')))return;
        change(state=>{
          state.fabrics=state.fabrics.filter(item=>item.id!==f.id);
          state.fabricId=state.fabrics[0].id;
          state.layout=null;state.layouts=[];
        });
      },actions);
      remove.disabled=!allowed(s,'edit');
    }
    view.classList.add('fabric-workspace');
    const hero=el('div',null,view,'fabric-active');
    drawSwatch(hero,f);
    const overview=el('div',null,hero);
    el('small',pick?tr('Catalogue example'):preview?tr('Variant preview'):tr('Selected fabric'),overview);
    el('h2',f.name,overview);
    if(draft) {
      note(tr('Selected fabric: {0}',activeFabric.name),false,overview);
      note(tr('This preview follows you into Fitting without changing the project fabric.'),false,overview);
      const apply=button('',()=>save(true),overview);
      apply.className='fabric-variant-apply';
      iconLabel(apply,'apply',tr('Use this fabric'));apply.disabled=!editable;
    }
    if(f.composition)note(f.composition,false,overview);
    const metrics=el('dl',null,overview,'fabric-metrics');
    const metric=(label,value)=>{
      const box=el('div',null,metrics);
      el('dt',tr(label),box);
      return el('dd',value,box);
    };
    metric('Weight (g/m²)',String(f.gsm));
    const activeWidth=metric('Fabric width','');
    metric('Fabric structure',f.structure?tr(fabricStructures[f.structure]):tr('Not specified'));
    el('h2',tr('Fabric library'),view);
    note(tr('Choose a fabric, then select a color and any compatible style or weave. For a different construction, choose a different fabric. Catalogue values are indicative.'),false,view);
    const rerender=()=>{const top=view.scrollTop;render();view.scrollTop=top;};
    const filter=input(tr('Find a fabric'),libraryQuery,'search',view);
    const searchable=text=>text.toLocaleLowerCase(project.locale).normalize('NFD').replace(/\p{M}/gu,'');
    const categories=el('div',null,view,'fabric-categories');
    categories.setAttribute('role','group');categories.setAttribute('aria-label',tr('Fabric family'));
    const tile=(key,label,image,count)=>{
      const control=button('',()=>{
        if(pick&&pick.group!==key){catalogPick=undefined;catalogVariant={};}
        if(key!=='mine')savedFabricDraft=undefined;
        libraryCategory=key;libraryQuery='';rerender();
      },categories);
      control.className='fabric-category';
      control.setAttribute('aria-pressed',String(key===libraryCategory));
      control.setAttribute('aria-label',label);
      el('img',null,control).src=image;
      el('strong',label,control);
      el('small',String(count),control);
    };
    tile('mine',tr('My fabrics'),activeFabric.image??fabricTexture(fabricPattern(activeFabric),activeFabric.color),s.fabrics.length);
    for(const [key,label] of Object.entries(fabricGroups)) {
      const members=fabricTypes.filter(type=>type.group===key);
      tile(key,label,fabricTexture(members[0].pattern,members[0].color),members.length);
    }
    if(pick)fabricVariants(pick,catalogVariant,(key,value)=>{
      catalogVariant={...catalogVariant,[key]:value};rerender();
    });
    else if(savedType)fabricVariants(savedType,savedChoices,(key,value)=>{
      savedFabricDraft={id:activeFabric.id,choices:{...savedChoices,[key]:value}};rerender();
    });
    const noMatches=note(tr('No matching fabrics'),false,view);
    noMatches.hidden=true;
    const gallery=el('div',null,view,'fabric-visual-gallery');
    function drawSwatch(parent,item) {
      const image=el('img',null,parent,'fabric-visual-sample');
      image.src=item.image??fabricTexture(fabricPattern(item),item.color);
      image.alt='';
    }
    const cards=s.fabrics.map(item=>{
      const selected=!pick&&item.id===activeFabric.id;
      const sample=button('',()=>{
        assign(item.id);
        view.querySelector('.fabric-variants')?.scrollIntoView({block:'nearest'});
      },gallery);
      sample.className='fabric-visual-card';
      sample.setAttribute('aria-pressed',String(selected));
      drawSwatch(sample,item);
      el('strong',item.name,sample);
      const structure=item.structure?tr(fabricStructures[item.structure]):'';
      if(structure)el('span',structure,sample);
      const size=el('span',null,sample);
      if(item.stretchWarp||item.stretchWeft)
        el('small',`${tr('Warp stretch (%)')} ${item.stretchWarp}% · ${tr('Weft stretch (%)')} ${item.stretchWeft}%`,sample);
      if(selected)el('b',tr('Selected fabric'),sample);
      return {sample,item,size,search:searchable([item.name,tr(materialKey(item.category)),item.composition,
        item.supplier,item.colorCode,structure].join(' '))};
    });
    const catalogGallery=el('div',null,view,'fabric-catalog-gallery');
    const catalogCards=fabricTypes.map(type=>{
      const card=button('',()=>{
        catalogPick=type.key;catalogVariant={};savedFabricDraft=undefined;libraryCategory=type.group;libraryQuery='';
        rerender();view.querySelector('.fabric-variants')?.scrollIntoView({block:'nearest'});
      },catalogGallery);
      card.className='fabric-catalog-card';
      card.setAttribute('aria-pressed',String(type.key===catalogPick));
      const image=el('img',null,card,'fabric-catalog-sample');
      image.alt='';
      el('strong',type.label,card);
      el('span',`${tr(type.category)} · ${tr(fabricStructures[type.structure])}`,card);
      el('small',`${type.gsm} g/m² · ${type.composition}`,card);
      return {card,image,type,search:searchable([type.label,tr(type.category),tr(fabricStructures[type.structure]),type.composition,
        fabricGroups[type.group]].join(' '))};
    });
    const applyFilter=()=>{
      libraryQuery=filter.value;
      const query=searchable(filter.value.trim());
      for(const {sample,search} of cards)sample.hidden=query?!search.includes(query):libraryCategory!=='mine';
      for(const {card,image,type,search} of catalogCards) {
        card.hidden=query?!search.includes(query):type.group!==libraryCategory;
        if(!card.hidden&&!image.hasAttribute('src'))image.src=fabricTexture(type.pattern,type.color);
      }
      gallery.hidden=cards.every(({sample})=>sample.hidden);
      catalogGallery.hidden=catalogCards.every(({card})=>card.hidden);
      noMatches.hidden=!gallery.hidden||!catalogGallery.hidden;
    };
    filter.oninput=applyFilter;
    applyFilter();    const summary=el('div',null,view,'fabric-table-wrap');
    displayUnits(()=>{
      activeWidth.textContent=`${displayLength(f.width)} ${tr(project.unit)}`;
      for(const {item,size} of cards)size.textContent=`${item.gsm} g/m² · ${displayLength(item.width)} ${tr(project.unit)}`;
      summary.replaceChildren();
      table([tr('Name'),tr('Fabric structure'),tr('Composition'),tr('Color'),tr('Supplier shade code'),
        'g/m²',tr('Fabric width ({0})',project.unit),tr('Supplier')],
        s.fabrics.map(a=>[a.name,a.structure?tr(fabricStructures[a.structure]):'',a.composition,a.color,
          a.colorCode??'',a.gsm,displayLength(a.width),a.supplier]),summary);
      for(const [index,row] of [...summary.querySelectorAll('tr')].slice(1).entries()) {
        const swatch=el('span',null,row.cells[3],'fabric-table-swatch');
        swatch.style.backgroundColor=s.fabrics[index].color;
        swatch.setAttribute('aria-hidden','true');
        row.cells[3].prepend(swatch);
      }
    });
    yardageConversion();
  }

  function fabricVariants(type,variant,choose) {
    const panel=el('div',null,view,'fabric-variants');
    el('h3',tr('Variants of {0}',type.label),panel);
    const color=variant.color??type.color,style=variant.style??type.style??'solid',weave=variant.weave??type.pattern;
    const row=(title,options,current,key)=>{
      const group=el('div',null,panel,'fabric-variant-row');
      el('h4',title,group);
      const list=el('div',null,group,'fabric-variant-options');
      list.setAttribute('role','group');list.setAttribute('aria-label',title);
      for(const {value,label,image,caption} of options) {
        const option=button('',()=>choose(key,value),list);
        option.className='fabric-variant';
        option.setAttribute('aria-pressed',String(value===current));
        option.setAttribute('aria-label',label);option.title=label;
        el('img',null,option).src=image;
        if(caption)el('small',label,option);
      }
      return list;
    };
    const colors=row(tr('Colors'),[...new Set([type.color,color,...fabricColors])].map(value=>({value,
      label:tr('Fabric color {0}',value),image:fabricTexture(weave,value,style)})),color,'color');
    const custom=colorField(tr('Custom color'),color,colors);
    custom.onchange=()=>choose('color',custom.value);
    const styles=fabricStyleOptions(type,weave),weaves=fabricWeaves(type);
    if(styles.length>1)row(tr('Style'),styles.map(([value,label])=>({value,label,caption:true,
      image:fabricTexture(weave,color,value)})),style,'style');
    if(weaves.length>1)row(tr('Weave'),weaves.map(item=>({value:item.pattern,label:item.label,caption:true,
      image:fabricTexture(item.pattern,color,style)})),weave,'weave');
    if(styles.length===1&&weaves.length===1)
      note(tr('Only color variants are available for this fabric.'),false,panel);
  }
  function yardageConversion() {
    const panel=foldout(tr('Yardage conversion'),view);
    panel.classList.add('yardage-panel');
    const format=digits=>value=>value.toLocaleString(project.locale,{maximumFractionDigits:digits});
    const live=el('div',null,panel,'yardage-converter');
    const yardField=input(tr('Yards'),1,'number',live);
    const meterField=input(tr('Meters'),.9144,'number',live);
    yardField.step=meterField.step=.125;yardField.min=meterField.min=0;
    const result=el('output',null,live,'yardage-result');
    const show=value=>{
      const {inches,centimeters}=yards(value);
      result.textContent=`${format(2)(inches)} ${tr('in')} · ${format(2)(centimeters)} cm`;
    };
    yardField.oninput=()=>{
      if(!(yardField.valueAsNumber>=0))return;
      meterField.value=+yards(yardField.valueAsNumber).meters.toFixed(4);show(yardField.valueAsNumber);
    };
    meterField.oninput=()=>{
      if(!(meterField.valueAsNumber>=0))return;
      const value=meterField.valueAsNumber/.9144;
      yardField.value=+value.toFixed(4);show(value);
    };
    show(1);
    const wrap=el('div',null,panel,'fabric-table-wrap');
    table([tr('Yards'),tr('Inches'),tr('Centimeters'),tr('Meters')],yardRows.map(([label,value])=>{
      const {inches,centimeters,meters}=yards(value);
      return [label,format(2)(inches),format(2)(centimeters),format(3)(meters)];
    }),wrap);
  }

  function threadsPage() {
    const s=studio();
    threadPage({side,view,state:s,fabric:fabric(),change,
      editable:allowed(s,'edit'),locale:project.locale,previewColor:textilePreview.threadColor,previewThreadColor});
  }

    function show3D(items,patternComparison=false) {
      activeView=mountScene(view,items,{change,download,editable:allowed(studio(),'edit'),
        canExport:allowed(studio(),'export'),patternComparison});
      return activeView;
    }
    function mannequinPage() {
      const m=model(),editable=allowed(studio(),'edit');
      select(tr('Assigned model'),choices(studio().models),m.id,id=>change(state=>{
        state.modelId=id;syncModel(state);
      })).disabled=!editable;
      const imports=foldout(tr('Import a static mesh'));
      imports.parentElement.hidden=!editable;
      const scale=input(tr('mm / source unit'),'','number',imports);
      scale.placeholder=tr('Auto');
      note(tr('Automatic scale: meters for glTF and GLB, mm for OBJ and FBX. Enter the conversion factor for other units.'),false,imports);
      upload(tr('Mesh'),'.obj,.glb,.gltf,.fbx',async f=>{
        const mesh=await importMesh(f.name,await f.arrayBuffer(),scale.value===''?undefined:scale.valueAsNumber);
        check(scale.isConnected,tr('Profile changed. Reload the mesh.'));
        change(()=>{model().mesh=mesh;});
      },imports);
      if(m.mesh) {
        const mesh=el('div',null,side,'fit-panel');
        el('strong',tr('Static: {0}',m.mesh.filename),mesh);
        const reset=button('',()=>change(()=>{delete model().mesh;}),mesh);
        iconLabel(reset,'3D mannequin',tr('Return to parametric mannequin'));
        reset.disabled=!editable;
        show3D([{profile:m,body:staticMesh(m.mesh)}]);return;
      }
      mannequinEditor(m,{editable,unit:()=>project.unit,displayUnits,
        show:profile=>show3D([{profile,body:mannequinMesh(profile)}]),
        editMore:()=>navigate('Measurements'),
        save(next,openFit,compare) {
          if(compare&&next.id===m.id) {
            next.id=crypto.randomUUID();delete next.client;
            if(next.name===m.name)next.name+=tr(' · copy');
          }
          change(state=>{
            if(next.id===m.id)state.models[state.models.indexOf(model())]=next;
            else state.models.push(next);
            if(compare){state.compare=next.id;return;}
            state.modelId=next.id;
            if(next.id!==m.id||JSON.stringify(m.measurements)!==JSON.stringify(next.measurements))syncModel(state);
          },!openFit);
          if(openFit){fitComparison=compare?next.id:undefined;fitRevisionComparison=undefined;navigate('Fitting');}
        }
      });
    }

    function fitPage(restoreScene) {
      const s=studio(),m=model(),{fabric:fabricPreview,threadColor:threadPreview}=textilePreview;
      const f=fabricPreview??appearance(s),editable=allowed(s,'edit');
      const local=s.simulation?.solver!=='provider';
      const previewing=!!(fabricPreview||threadPreview);
      let selectedMap=(previewing?textilePreview.map:s.simulation.map)??'fabric';
      const links=el('div',null,side,'fit-links');
      iconLabel(button('',()=>navigate('3D mannequin'),links),'3D mannequin',tr('Edit mannequin'));
      iconLabel(button('',()=>navigate('Validation'),links),'Validation',tr('Edit seams'));
      if(!project.pieces.length) {
        note(tr('Import or draw a piece in the native editor first'),true);
        button(tr('Seasonal examples'),()=>{tab='Dashboard';render('examples');}).disabled=!editable;return;
      }
      const setup=foldout(tr('Fitting setup'));
      select(tr('Assigned model'),choices(s.models),m.id,id=>change(state=>{
        state.modelId=id;syncModel(state);fitComparison=undefined;fitRevisionComparison=undefined;
      }),setup).disabled=!editable;
      select(tr('Selected fabric'),choices(s.fabrics),s.fabricId,chooseProjectFabric,setup).disabled=!editable;
      const threads=threadCatalog(s.workshop.threadCatalog),thread=projectThread(s,threads);
      select(tr('Selected thread'),{'':tr('Not specified'),...Object.fromEntries(
        threads.map(thread=>[thread.id,threadSpecification(thread)]))},thread?.id??'',id=>{
        previewThreadColor(undefined);
        change(state=>{
          if(id)state.threadId=id;else delete state.threadId;
        });
      },setup).disabled=!editable;
      const threadColor=threadPreview??thread?.color;
      const threadPreviewLabel=threadPreview&&tr('Thread color preview: {0}',threadPreview.toUpperCase());
      const fabricInfo=note(tr('Changing the selected fabric also resets the cutting layout and colorway.'),false,setup);
      fabricInfo.className='fabric-help';
      if(fabricPreview||s.variantId) {
        if(fabricPreview)note(tr('Fabric preview: {0}. Cutting uses {1}.',f.name,fabric().name),false,setup);
        else if(f.id!==s.fabricId)note(tr('Colorway preview: {0}. Cutting uses {1}.',f.name,fabric().name),false,setup);
        button(tr('Show selected fabric'),()=>chooseProjectFabric(s.fabricId),setup).disabled=!editable&&!fabricPreview;
      }
      if(threadPreview) {
        note(threadPreviewLabel,false,setup);
        button(tr('Show selected thread'),()=>{previewThreadColor(undefined);render();},setup);
      }
      if(available('cloth'))select(tr('Solver'),{local:tr('Local springs'),provider:tr('External provider')},s.simulation?.solver??'local',
        value=>change(state=>{state.simulation.solver=value;}),setup).disabled=!editable;
      else if(!local) {
        note(tr('The solver selected for this project is not installed.'),true);
        button(tr('Use local estimate'),()=>change(state=>{state.simulation.solver='local';})).disabled=!editable;
        return;
      }
      if(m.mesh&&local) {
        note(tr('Static mesh: return to the parametric mannequin or install a compatible solver.'),true);
        return;
      }
      const placements=s.embroideryPlacements??[],overlay=local?embroideryOverlay(s.embroidery):null;
      const embroideryBudget=200000;
      const overlayTooLarge=overlay&&overlay.segments.length*placements.length>embroideryBudget;
      const anchorFor=(piece,placement)=>{
        const {x,y,w,h}=bounds(contour(piece));
        return [x+placement.anchor[0]*w,y+placement.anchor[1]*h];
      };
      const settingsFor=(source,params={...s.simulation,map:selectedMap})=>({...params,markings:source.studio.markings,
        kind:source.studio.design?.kind,threadColor});
      const others=s.models.filter(p=>p.id!==m.id&&(!local||!p.mesh));
      const other=others.find(p=>p.id===fitComparison);
      const versions=activeProject(s.workshop).versions??[];
      const revision=versions.find(version=>version.id===fitRevisionComparison);
      const sources=revision?[
        {profile:m,document:project,label:tr('Current pattern · {0}',m.name)},
        {profile:m,document:revision.document,label:tr('Saved version · {0}',revision.name)}
      ]:(other?[m,other]:[m]).map(profile=>({profile,document:project,label:profile.name}));
      function showFitError(error) {
        note(error.message,true);status(error.message,true);
        if(other||revision)button(tr('End comparison'),()=>{fitComparison=fitRevisionComparison=undefined;render();});
        button(tr('Reset fitting'),()=>change(state=>{state.simulation={steps:18,gravity:1};})).disabled=!editable;
      }
      function present(solutions) {
        const items=[];
        let scene;
        try {
          const material=local&&!f.image?{...f,image:fabricTexture(fabricPattern(f),'#ffffff')}:f;
          for(const [i,{profile,document:source,label}] of sources.entries()) {
            const settings=settingsFor(source);
            const item={profile,document:source,label,body:profile.mesh?staticMesh(profile.mesh):mannequinMesh(profile)};
            items.push(item);
            item.result=local?renderFit(solutions[i],material,settings):fit(profile,source.pieces,source.studio.seams,f,settings);
            item.embroideryStitches=[];item.missingEmbroidery=0;
            if(overlay&&!overlayTooLarge)for(const placement of placements) {
              const piece=source.pieces.find(piece=>piece.id===placement.piece);
              const mesh=item.result.group.children.find(({userData})=>
                userData.pieceId===placement.piece&&userData.instance===placement.instance);
              const stitch=piece&&mesh&&drapeEmbroidery(mesh,overlay,anchorFor(piece,placement),placement.scale,placement.angle);
              if(stitch) {
                mesh.add(stitch);item.embroideryStitches.push(stitch);
                stitch.visible=selectedMap==='fabric';
              } else item.missingEmbroidery++;
            }
            if(local)item.result.group.addEventListener('texture-error',()=>{
              if(scene&&activeView===scene)status(tr('Invalid embedded WebP image or larger than 8 MB'),true);
            });
          }
        } catch(error) {
          for(const item of items) {
            disposeObject(item.body);
            if(item.result)disposeObject(item.result.group);
          }
          showFitError(error);return;
        }
        showFitting(items);
        scene=activeView;
        restoreScene();
      }
      if(local) {
        const {image,imageColor,swatch,...fabricData}=f;
        const requests=sources.map(({profile,document:source})=>{
          const {client,...model}=profile;
          const {map,threadColor,...settings}=settingsFor(source);
          const data={model,pieces:source.pieces,seams:source.studio.seams,fabric:fabricData,settings};
          return {data,key:JSON.stringify(data)};
        });
        const cached=requests.map(({key})=>solvedFits.get(key));
        const loading=note(tr('Calculating drape…'),false,view);
        loading.className='fit-loading';
        loading.setAttribute('role','status');
        const tasks=[];
        let frame;
        const pending={dispose(){
          cancelAnimationFrame(frame);
          tasks.forEach(task=>task.cancel());
        }};
        activeView=pending;
        const ready=guard(solutions=>{
          if(activeView!==pending)return;
          activeView=null;loading.remove();present(solutions);
        });
        if(cached.every(Boolean)) {
          // Let navigation paint before recreating the WebGL scene.
          frame=requestAnimationFrame(()=>{
            frame=requestAnimationFrame(()=>ready(cached));
          });
        } else Promise.all(requests.map(async({data,key},i)=>{
          if(cached[i])return cached[i];
          const task=workerTask(new Worker(new URL('./fitting.worker.js',import.meta.url),{type:'module'}),
            {...data,locale:project.locale});
          tasks.push(task);
          const solution=await task.promise;
          if(activeView===pending) {
            solvedFits.set(key,solution);
            if(solvedFits.size>4)solvedFits.delete(solvedFits.keys().next().value);
          }
          return solution;
        })).then(ready,error=>{
          if(activeView!==pending)return;
          pending.dispose();activeView=null;
          loading.remove();showFitError(error);
        });
      } else present();

      function showFitting(items) {
      const {result}=items[0];
      const maps=el('fieldset',null,side,'fit-maps');
      el('legend',tr('Fit map'),maps);
      const mapChoices=el('div',null,maps,'fit-map-choices');
      for(const [key,label] of Object.entries({fabric:'Material',strain:'Strain',tension:'Relative tension',contact:'Estimated contact'})) {
        const option=el('label',null,mapChoices);
        const radio=el('input',null,option);
        radio.type='radio';radio.name='fit-map';radio.value=key;
        radio.checked=selectedMap===key;radio.disabled=!local&&!editable;
        el('span',tr(label),option);
        radio.onchange=guard(()=>{
          selectedMap=key;
          if(previewing) {
            textilePreview.map=key;
            if(!local)render();
          } else if(editable)change(state=>{state.simulation.map=key;},!local);
          if(!local)return;
          for(const [i,item] of items.entries()) {
            item.result.showMap(key);
            for(const stitch of item.embroideryStitches)stitch.visible=key==='fabric';
            activeView.cameras[i].draw();
          }
          showLegend();
        });
      }
      const legend=el('div',null,maps,'map-legend');
      function showLegend() {
        legend.replaceChildren();
        if(selectedMap==='fabric') {
          el('span',null,legend,'fabric-dot').style.background=f.color;
          el('span',tr('{0} · {1} g/m²',f.name,f.gsm),legend);
          if(threadColor) {
            el('span',null,legend,'fabric-dot').style.background=threadColor;
            el('span',threadPreviewLabel||threadSpecification(thread),legend);
          }
          return;
        }
        if(!local)return;
        if(selectedMap==='contact') {
          for(const [i,label] of [[0,tr('Clear')],[2,tr('Contact')],[3,tr('Intersection')]]) {
            const key=el('span',label,legend,'contact-key');
            key.style.setProperty('--swatch',mapColors[i]);
          }
          return;
        }
        el('span','0%',legend);
        el('span',null,legend,'map-strip').style.background=`linear-gradient(90deg,${mapColors.join(',')})`;
        el('span',selectedMap==='strain'?'≥ 20%':tr('Stretch limit'),legend);
      }
      showLegend();
      const info=el('div',null,side,'fit-panel');
      const panel=select(tr('Garment panel'),choices(project.pieces),selected().id,null,info);
      const panelNote=note('',false,info);
      const dimensions=note('',false,info);
      function panelSize() {
        const {width,height}=measurePiece(selected(),project.unit);
        dimensions.textContent=tr('Flat piece: {0} × {1} {2} · no allowances',+width.toFixed(3),+height.toFixed(3),tr(project.unit));
      }
      const fittingFolder=foldout(tr('Fitting notes by piece'));
      const iteration=input(tr('Toile iteration'),1,'number',fittingFolder);
      iteration.min=1;iteration.max=1000;iteration.step=1;
      const adjustment=input(tr('Adjustment or alteration'),'','text',fittingFolder);
      adjustment.maxLength=120;
      const fittingNote=editor(tr('Fitting note'),'',
        fittingFolder);
      fittingNote.maxLength=1000;
      for(const field of [iteration,adjustment,fittingNote])field.disabled=!editable;
      const saveFittingNote=button(tr('Save fitting note'),()=>change(state=>{
        addFittingNote(state,panel.value,{iteration:iteration.valueAsNumber,
          adjustment:adjustment.value,note:fittingNote.value},project.pieces);
      }),fittingFolder);
      saveFittingNote.disabled=!editable;
      const fittingList=el('div',null,fittingFolder,'fitting-note-list');
      function renderFittingNotes() {
        fittingList.replaceChildren();
        for(const item of [...fittingNotes(s,panel.value)].reverse()) {
          const entry=el('article',null,fittingList,'fitting-note');
          el('strong',tr('Toile {0} · {1}',item.iteration,item.pieceName),entry);
          if(item.adjustment)el('p',tr('Adjustment: {0}',item.adjustment),entry);
          if(item.note)el('p',item.note,entry);
          el('small',new Date(item.at).toLocaleString(),entry);
          button(tr('Delete fitting note'),()=>change(state=>removeFittingNote(state,item.id)),entry).disabled=!editable;
        }
      }
      renderFittingNotes();
      const actions=el('div',null,info,'fit-links');
      iconLabel(button('',()=>navigate('2D pattern'),actions),'2D pattern',tr('View piece in 2D'));
      if(local)iconLabel(button('',()=>activeView.framePiece(panel.value),actions),'fitView',tr('Frame piece'));
      const highlight=local&&input(tr('Highlight in 3D'),false,'checkbox',info);
      const pending=new Map(Object.entries(s.simulation.placement??{}));
      const form=foldout(tr('Placement and drape'));
      const caption=note('',false,form);
      const axes=[tr('Right (+X)'),tr('Up (+Y)'),tr('Front (+Z)')];
      const positions=axes.map(title=>lengthInput(title,0,project.unit,form));
      function offsets() {
        return positions.map((field,i)=>number(field.mm,axes[i],-999999,999999));
      }
      function updatePanel(id) {
        if(id!==selection)pending.set(selection,offsets());
        selection=panel.value=id;
        renderFittingNotes();
        const values=pending.get(id)??[0,0,0];
        positions.forEach((field,i)=>{field.mm=values[i];});
        panelSize();
        caption.textContent=tr('Starting position · {0}. Seams and contact may move it.',selected().name);
        if(!local){panelNote.textContent=selected().cut_instruction;return;}
        const copies=result.group.children.filter(mesh=>mesh.userData.pieceId===id);
        const peak=Math.max(...copies.map(mesh=>mesh.userData.metrics.peak));
        panelNote.textContent=tr('{0} · {1} surfaces · peak {2}%',selected().cut_instruction,copies.length,(100*peak).toFixed(1));
        if(activeView)activeView.highlight(highlight.checked?id:null);
      }
      function choose(id) {
        if(local)highlight.checked=true;
        try {updatePanel(id);}finally {panel.value=selection;}
      }
      panel.onchange=guard(()=>choose(panel.value));
      if(local)highlight.onchange=guard(()=>activeView.highlight(highlight.checked?panel.value:null));
      updatePanel(panel.value);
      button(tr('Clear offset'),()=>positions.forEach(field=>{field.mm=0;}),form).disabled=!editable;
      const steps=input(tr('Iterations'),s.simulation.steps,'number',form);
      steps.min=1;steps.max=100;steps.step=1;
      const gravity=input(tr('Gravity'),s.simulation.gravity,'number',form);
      gravity.min=0;gravity.max=3;gravity.step=.1;
      const meshDetail=local?select(tr('Mesh detail'),{standard:tr('Standard mesh'),detailed:tr('Detailed mesh')},
        s.simulation.meshDetail??'standard',null,form):null;
      if(meshDetail)meshDetail.disabled=!editable;
      const update=button('',()=>change(state=>{
        pending.set(panel.value,offsets());
        const placement=Object.fromEntries([...pending].filter(([,v])=>v.some(n=>n!==0)));
        check(Number.isInteger(steps.valueAsNumber),tr('Use a whole number of iterations'));
        Object.assign(state.simulation,{placement,steps:number(steps.valueAsNumber,tr('Iterations'),1,100),
          gravity:number(gravity.valueAsNumber,tr('Gravity'),0,3)});
        if(meshDetail)state.simulation.meshDetail=meshDetail.value;
      }),form);
      iconLabel(update,'Fitting',tr('Update fitting'));
      update.classList.add('active');
      update.disabled=!editable;
      const compareForm=foldout(tr('Compare profiles'));
      note(tr('Assigning a model recalculates the pattern. Compare to keep the same garment size.'),false,compareForm);
      if(editable)button(tr('Create another profile'),()=>navigate('3D mannequin'),compareForm);
      if(others.length) {
        const compare=select(tr('Compare to'),choices(others),other?.id??others.find(p=>p.id===s.compare)?.id??others[0].id,null,compareForm);
        button(tr('Compare the same garment'),()=>{fitComparison=compare.value;fitRevisionComparison=undefined;render();},compareForm);
      }
      const versionChoices=Object.fromEntries(versions.map(version=>[version.id,`${version.name} · ${new Date(version.at).toLocaleDateString()}`]));
      if(versions.length) {
        note(tr('Both versions use the current mannequin, fabric and fitting settings.'),false,compareForm);
        const compareVersion=select(tr('Compare pattern version'),{'':tr('Select a version'),...versionChoices},
          revision?.id??'',null,compareForm);
        button(tr('Compare versions on same mannequin'),()=>{
          check(versions.some(version=>version.id===compareVersion.value),tr('Select a version'));
          fitComparison=undefined;fitRevisionComparison=compareVersion.value;render();
        },compareForm);
      } else note(tr('Create a snapshot in Revisions before comparing versions.'),false,compareForm);
      if(other||revision) {
        compareForm.parentElement.open=true;
        button(tr('End comparison'),()=>{fitComparison=fitRevisionComparison=undefined;render();},compareForm);
      }
      const base=baseSizeRow(project);
      const measured=garmentMeasures({...base,body:m.measurements});
      const measurements=Object.keys(measured).length?foldout(tr('Pattern and body measurements')):null;
      displayUnits(()=>{
        panelSize();
        if(!measurements)return;
        measurements.replaceChildren();
        note(tr('Stitching lines before draping, excluding allowances. Ease = pattern minus body.'),false,measurements);
        for(const item of items) {
          const itemBase=baseSizeRow(item.document);
          const itemMeasured=garmentMeasures({...itemBase,body:item.profile.measurements});
          el('strong',item.label,measurements);
          table([tr(project.unit),tr('Body'),tr('Pattern'),tr('Ease')],Object.entries(itemMeasured).map(([key,mm])=>{
            const value=item.profile.measurements[key]*10;
            return [fields[key]??tr('Head circumference'),Number.isFinite(value)?displayLength(value):'—',
              displayLength(mm),Number.isFinite(value)?displayLength(mm-value):'—'];
          }),measurements);
        }
      });
      if(local) {
        note(tr('Click the garment to select a panel. Local fit is an estimate, not a physical validation.'));
        note(tr('Local 3D fitting is an upright drape estimate. Seated poses, cloth self-collision, and pressure are not simulated.'),true);
        if(!s.seams.length)note(tr('No seams linked yet. Check placement and connect edges in Validation.'),true);
        if(result.mismatches)note(tr('{0} seam(s) outside tolerance. Review in Validation.',result.mismatches),true);
        for(const item of items)if(item.result.intersections)
          note(tr('{0}: {1} vertices near sampled body intersections. Check red areas on the contact map.',
            item.label,item.result.intersections),true);
        for(const item of items)if(item.result.selfContacts)
          note(tr('{0}: possible fabric self-contact at {1} vertex pairs. Check folds and layer crossings.',
            item.label,item.result.selfContacts),true);
      }
      const report=foldout(tr('Fit report'));
      const reports=el('div',null,report,'fit-report-list');
      for(const item of items) {
        const r=item.result;
        const card=el('article',null,reports,'fit-panel');
        el('strong',item.label,card);
        note(`${r.source} · ${f.name}`,false,card);
        const metrics=el('dl',null,card,'review-metrics');
        for(const [label,value] of [['Contacts',r.contacts],['Vertices under tension',r.restrictive],['Peak strain',`${(r.peak*100).toFixed(1)}%`]]) {
          const box=el('div',null,metrics);
          el('dt',tr(label),box);
          el('dd',value,box);
        }
        if(local)note(tr('{0} surfaces · {1} stitched samples · {2} vertices',r.group.children.length,r.stitched,r.vertices),false,card);
      }
      if(local)note(tr('The head, torso, arms, legs and feet are sampled at vertices, edge midpoints and face centers. Tight vertices exceed directional stretch by over 2 percentage points. Contact maps include estimated fabric self-contact checks; no pressure measurement.'),false,report);
      if(revision&&items.length===2)
        note(tr('Peak-strain change (current minus saved): {0} percentage points. This is an estimate, not a fit verdict.',
          ((items[0].result.peak-items[1].result.peak)*100).toFixed(1)),false,report);
      if(result.missing)note(tr('{0} trim(s) outside the panel. Projection skipped.',result.missing),true);
      if(editable)colorways(s,action=>{clearFabricDraft();change(action);},foldout(tr('Colorways and trims')));
      if(s.markings.some(mark=>mark.kind==='zip')) {
        const slider=input(tr('Zipper closed (%)'),100*(s.simulation.closure??.5),'range');
        slider.disabled=!editable;
        slider.onchange=guard(()=>change(state=>{state.simulation.closure=slider.valueAsNumber/100;}));
      }
      if(editable&&s.workshop.preferences?.mode!=='beginner') {
        const tools=foldout(tr('Technical settings'));
        const raw=editor(tr('Iterations, gravity, position per piece [x,y,z] mm'),s.simulation,tools);
        button(tr('Apply technical settings'),()=>change(state=>{
          const settings=JSON.parse(raw.value);
          if(local&&settings?.solver!=='provider')validateFitSettings(settings);
          else {
            check(settings&&typeof settings==='object'&&!Array.isArray(settings),tr('Invalid fitting settings'));
            disposeObject(fit(m,project.pieces,s.seams,f,settingsFor(project,settings)).group);
          }
          state.simulation=settings;
        }),tools);
      }
      show3D(items,!!revision);
      const embroideryPanel=foldout(tr('Embroidery on garment'));
      const embroideryActions=el('div',null,embroideryPanel,'production-actions');
      iconLabel(button('',()=>navigate('Embroidery'),embroideryActions),'Embroidery',tr('Open embroidery designer'));
      if(!local)note(tr('Placing embroidery requires the local fitting solver.'),false,embroideryPanel);
      else if(!overlay)note(tr('Add stitches in Embroidery before placing a motif.'),false,embroideryPanel);
      else {
        note(tr('Select Place embroidery, then click inside a garment panel.'),false,embroideryPanel);
        if(overlayTooLarge)note(tr('Too many stitches to preview these placements in 3D.'),true,embroideryPanel);
        if(items.some(item=>item.missingEmbroidery))
          note(tr('Some embroidery placements no longer fit their panels.'),true,embroideryPanel);
      }
      const scale=input(tr('Embroidery scale (%)'),placements.at(-1)?.scale??50,'number',embroideryPanel);
      const angle=input(tr('Embroidery rotation (°)'),placements.at(-1)?.angle??0,'number',embroideryPanel);
      scale.min=10;scale.max=300;angle.min=-180;angle.max=180;
      const atLimit=placements.length>=embroideryPlacementLimit;
      const nextOverBudget=overlay&&overlay.segments.length*(placements.length+1)>embroideryBudget;
      if(atLimit)note(tr('Use at most {0} embroidery placements.',embroideryPlacementLimit),true,embroideryPanel);
      else if(nextOverBudget&&!overlayTooLarge)note(tr('Too many stitches to preview another placement in 3D.'),true,embroideryPanel);
      const canPlace=editable&&overlay&&!atLimit&&!nextOverBudget;
      scale.disabled=angle.disabled=!canPlace;
      const place=canPlace?(mesh,point)=>{
        const piece=project.pieces.find(piece=>piece.id===mesh.userData.pieceId);
        check(piece,tr('Select a garment panel'));
        const {x,y,w,h}=bounds(contour(piece));
        const placement={id:crypto.randomUUID(),piece:piece.id,instance:mesh.userData.instance,
          anchor:[(point[0]-x)/w,(point[1]-y)/h],
          scale:number(scale.valueAsNumber,tr('Embroidery scale (%)'),10,300),
          angle:number(angle.valueAsNumber,tr('Embroidery rotation (°)'),-180,180)};
        const stitch=drapeEmbroidery(mesh,overlay,point,placement.scale,placement.angle);
        check(stitch,tr('The motif must fit inside the panel. Reduce its scale or move it inward.'));
        disposeObject(stitch);
        change(state=>{
          state.embroideryPlacements=[...placements,placement];
          state.simulation.map='fabric';
          if(previewing)textilePreview.map='fabric';
        });
      }:null;
      for(const placement of placements) {
        const piece=project.pieces.find(piece=>piece.id===placement.piece);
        const row=el('div',null,embroideryPanel,'production-actions');
        el('span',tr('{0} · copy {1} · {2}%',piece.name,placement.instance+1,placement.scale),row);
        const remove=button('',()=>change(state=>{
          state.embroideryPlacements=placements.filter(item=>item.id!==placement.id);
        }),row);
        iconLabel(remove,'eraser',tr('Remove embroidery placement'));remove.disabled=!editable;
      }
      const draw=mark=>change(state=>{
        state.markings.push(mark);selection=mark.piece;
        if(state.design) {
          state.design.surface??=[];
          state.design.surface.push(relativeMark(selected(),mark));
        }
      });
      if(local)for(const [i,item] of items.entries()) {
        const mode=surfaceControls(activeView.cameras[i],item.result.group,choose,!i&&editable?draw:null,side,i?null:place);
        if(!i&&place) {
          const arm=()=>{mode.value='embroidery';mode.onchange();};
          iconLabel(button('',arm,embroideryActions),'stitch',tr('Place embroidery'));
          if(armEmbroidery)arm();
        }
      }
      armEmbroidery=false;
      }
    }

    function cutPage() {
      const s=studio(),f=fabric();
      const canProduce=allowed(s,'production'),canExport=allowed(s,'export');
      const place=fn=>change(fn,true,'production');
      const layout=s.layout?checkLayout(structuredClone(s.layout)):null;
      const cutting=structuredClone(s.cutConstraints??{edgeTrim:{left:0,right:0},obstacles:[]});
      const constraintKey=JSON.stringify(cutting);
      const layoutFresh=!layout||layout.constraintKey===constraintKey||
        (!layout.constraintKey&&!cutting.edgeTrim.left&&!cutting.edgeTrim.right&&!cutting.obstacles.length);
      const ownerId=s.workshop.activeId;
      const remembered=cuttingDrafts.get(ownerId)??{
        fold:layout?.fold??true,rotation:layout?.rotation??'fixed',matching:layout?.matching??'none',
        spacing:layout?.spacing??5,quantity:layout?.quantity??1,
        graded:layout?.graded??(currentGrades.length>0||!!s.grade)
      };
      const visibleObstacles=cutting.obstacles.map(zone=>({...zone,
        x:zone.x+(layout?.trimLeft??cutting.edgeTrim.left)}));
      view.className=layout?'cutting-workspace cut-layout':'cutting-workspace';
      const overview=el('div',null,view,'production-overview');
      el('h2',tr(layout?'Cutting layout':'No cutting layout yet'),overview);
      let layoutWidth;
      if(layout) {
        note(f.name,false,overview);
        if(!layoutFresh)note(tr('Fabric restrictions changed. Optimize the layout again before printing or production.'),
          true,overview);
        const meters=fabricMeters(layout,f),metrics=el('dl',null,overview,'cutting-metrics');
        const decimal=(value,digits)=>new Intl.NumberFormat(project.locale,
          {minimumFractionDigits:digits,maximumFractionDigits:digits}).format(value);
        for(const [label,value] of [
          ['Estimated fabric length',`${decimal(meters,3)} m`],
          ['Waste (%)',decimal(layout.waste*100,1)],
          ['Estimated fabric cost',decimal(meters*f.cost,2)]
        ]) {
          const item=el('div',null,metrics);
          el('dt',tr(label),item);el('dd',value,item);
        }
        const item=el('div',null,metrics);
        el('dt',tr('Usable width in the layout'),item);
        layoutWidth=el('dd',null,item);
      } else note(tr('A cutting layout will appear here after optimization.'),false,overview);
      const actions=el('div',null,overview,'production-actions');
      actions.dataset.cutStage='print';
      const workflow=el('nav',null,overview,'cutting-workflow');
      workflow.setAttribute('aria-label',tr('Cutting workflow'));
      const workflowSteps={};
      const stepLabels={prepare:'Review preparation',plan:'Build layout',verify:'Verify and track',print:'Print or export'};
      for(const [key,icon] of [['prepare','Validation'],['plan','Cutting'],['verify','measure'],['print','print']]) {
        const link=button('',()=>{
          const target=[...side.querySelectorAll('[data-cut-stage]'),...view.querySelectorAll('[data-cut-stage]')]
            .find(item=>item.dataset.cutStage===key);
          check(target,tr('This cutting step is not available yet.'));
          if(target instanceof HTMLDetailsElement)target.open=true;
          const focus=target.querySelector(':scope > summary')??target;
          if(focus===target)target.tabIndex=-1;
          focus.focus({preventScroll:true});
          target.scrollIntoView({block:'start'});
        },workflow);
        const title=el('strong',null,link);
        iconLabel(title,icon,tr(stepLabels[key]));
        workflowSteps[key]={link,label:el('small',null,link)};
      }
      function workflowState(key,label,ready=false,disabled=false) {
        const step=workflowSteps[key];
        step.label.textContent=tr(label);
        step.link.dataset.ready=String(ready);
        step.link.disabled=disabled;
      }
      workflowState('prepare','Review',false,true);
      workflowState('plan',layout&&layoutFresh?'Ready':'Optimize required',!!layout&&layoutFresh);
      workflowState('verify','Review',false,true);
      workflowState('print',layout&&layoutFresh&&canExport?'Ready':'Unavailable',!!layout&&layoutFresh&&canExport,
        !layout||!layoutFresh||!canExport);
      const options=el('fieldset',null,side,'cutting-options');
      options.dataset.cutStage='plan';
      el('legend',tr('Layout options'),options);
      const width=note('',false,options);
      displayUnits(()=>{
        width.textContent=tr('{0} · width {1} {2} · {3}',f.name,displayLength(f.width),project.unit,f.directional?tr('directional'):tr('non-directional'));
        if(layoutWidth)layoutWidth.textContent=`${displayLength(layout.usableWidth)} ${tr(project.unit)}`;
      });
      const fold=input(tr('On fold'),remembered.fold,'checkbox',options);
      const rot=select(tr('Rotations'),{fixed:tr('Fixed'),half:'0° / 180°',quarter:tr('90° steps'),step:tr('15° steps'),free:tr('Free · outline axes')},
        remembered.rotation,null,options);
      const matching=select(tr('Pattern matching'),{none:tr('None'),stripes:tr('Vertical stripes'),bands:tr('Horizontal bands'),plaid:tr('Plaid')},
        remembered.matching,null,options);
      const qty=input(tr('Quantity per size'),remembered.quantity,'number',options);
      qty.min=1;qty.step=1;
      const gap=lengthInput(tr('Spacing'),remembered.spacing,project.unit,options);
      const graded=input(tr('Graded batch'),remembered.graded,'checkbox',options);
      const rememberOptions=()=>cuttingDrafts.set(ownerId,{fold:fold.checked,rotation:rot.value,
        matching:matching.value,spacing:gap.mm,quantity:qty.valueAsNumber,graded:graded.checked});
      for(const field of [fold,rot,matching,graded])field.onchange=rememberOptions;
      qty.oninput=rememberOptions;gap.node.oninput=rememberOptions;
      const restrictions=foldout(tr('Fabric restrictions'));
      const restrictionActions=el('div',null,restrictions,'draft-action-row');
      const leftTrim=lengthInput(tr('Left selvedge trim'),cutting.edgeTrim.left,project.unit,restrictions);
      const rightTrim=lengthInput(tr('Right selvedge trim'),cutting.edgeTrim.right,project.unit,restrictions);
      leftTrim.node.disabled=!canProduce||fold.checked;
      rightTrim.node.disabled=!canProduce;
      fold.onchange=()=>{leftTrim.node.disabled=!canProduce||fold.checked;rememberOptions();};
      const defectName=input(tr('Fabric defect name'),tr('Fabric defect {0}',cutting.obstacles.length+1),'text',restrictions);
      const defectWidth=lengthInput(tr('Defect width'),75,project.unit,restrictions);
      const defectHeight=lengthInput(tr('Defect height'),75,project.unit,restrictions);
      const readConstraints=()=>{
        const edgeTrim={left:fold.checked?0:number(leftTrim.mm,tr('Left selvedge trim'),0,100000),
          right:number(rightTrim.mm,tr('Right selvedge trim'),0,100000)};
        const usable=f.width*(1-f.shrinkWeft/100)/(fold.checked?2:1)-edgeTrim.left-edgeTrim.right;
        check(usable>0,tr('Selvedge trim leaves no usable fabric'));
        const obstacles=structuredClone(cutting.obstacles);
        for(const zone of obstacles)
          check(zone.x+zone.width<=usable+1e-6,tr('A fabric defect is outside the usable fabric width.'));
        return {edgeTrim,obstacles};
      };
      if(cutting.obstacles.length) {
        const defect=select(tr('Fabric defect'),Object.fromEntries(cutting.obstacles.map(zone=>[zone.id,
          `${zone.name} · ${displayLength(zone.width)} × ${displayLength(zone.height)} ${project.unit}`])),
          cutting.obstacles[0].id,null,restrictions);
        button(tr('Remove fabric defect'),()=>place(state=>{
          const next=readConstraints();
          next.obstacles=next.obstacles.filter(zone=>zone.id!==defect.value);
          state.cutConstraints=next;
        }),restrictions).disabled=!canProduce;
      }
      const saveRestrictions=button('',()=>place(state=>{
        state.cutConstraints=readConstraints();
      }),restrictionActions);
      iconLabel(saveRestrictions,'save-project',tr('Save fabric restrictions'));
      saveRestrictions.disabled=!canProduce;
      const layoutOptions=()=>({...readConstraints(),fold:fold.checked,rotation:rot.value,
        matching:matching.value,spacing:gap.mm});
      const markDefectButton=button(tr('Mark defect on layout'),event=>{
        event.currentTarget.classList.toggle('active');
        event.currentTarget.setAttribute('aria-pressed',String(event.currentTarget.classList.contains('active')));
        status(event.currentTarget.classList.contains('active')
          ?tr('Click empty fabric to mark a defect zone.'):tr('Defect marking cancelled.'));
      },restrictionActions);
      markDefectButton.setAttribute('aria-pressed','false');
      markDefectButton.disabled=!canProduce||!layout;
      const addDefectAt=point=>{
        const next=readConstraints();
        const defectW=number(defectWidth.mm,tr('Defect width'),.001,100000);
        const defectH=number(defectHeight.mm,tr('Defect height'),.001,100000);
        const usable=layout.usableWidth;
        check(defectW<=usable,tr('Defect is wider than the usable fabric.'));
        const zone={id:crypto.randomUUID(),name:text(defectName.value.trim()||tr('Fabric defect {0}',
          next.obstacles.length+1),tr('Fabric defect')),
          x:Math.max(0,Math.min(usable-defectW,point.x-layout.trimLeft-defectW/2)),
          y:Math.max(0,point.y-defectH/2),width:defectW,height:defectH};
        check(!next.obstacles.some(other=>zone.x<other.x+other.width&&zone.x+zone.width>other.x&&
          zone.y<other.y+other.height&&zone.y+zone.height>other.y),tr('Fabric defects cannot overlap'));
        place(state=>{state.cutConstraints={...next,obstacles:[...next.obstacles,zone]};});
        markDefectButton.classList.remove('active');
        markDefectButton.setAttribute('aria-pressed','false');
      };
      const optimize=button(tr('Optimize'),()=>{
        const gradedBatch=graded.checked,quantity=qty.valueAsNumber;
        const revision=projectRevision;
        const runOptions=layoutOptions();
        cutTask?.cancel();
        const task=requestLayout(project,gradedBatch,f,quantity,
          {...runOptions,locked:layoutFresh?s.layout?.placements.filter(p=>p.locked)
            .map(p=>({...p,x:p.x-(runOptions.edgeTrim?.left??0)}))??[]:[]},({completed,total})=>{
            if(cutTask===task)status(tr('Placing pattern pieces {0} of {1}',completed,total));
          });
        cutTask=task;optimize.disabled=true;
        status(tr('Optimizing cutting layout...'));
        const cancel=button(tr('Cancel optimization'),()=>task.cancel(),actions);
        task.promise.then(layout=>{
          if(cutTask!==task||revision!==projectRevision)return;
          cutTask=null;
          layout.graded=gradedBatch;layout.quantity=quantity;
          layout.constraintKey=JSON.stringify({edgeTrim:runOptions.edgeTrim,obstacles:runOptions.obstacles});
          place(state=>{
            state.cutConstraints={edgeTrim:runOptions.edgeTrim,obstacles:runOptions.obstacles};
            state.layout=layout;
          });
        }).catch(error=>{
          if(cutTask!==task)return;
          cutTask=null;
          if(error.name==='AbortError')status(tr('Optimization cancelled'));
          else status(error.message,true);
        }).finally(()=>{
          optimize.disabled=false;cancel.remove();
        });
      },actions);
      iconLabel(optimize,'Cutting',tr('Optimize'));
      optimize.className='active';
      optimize.disabled=!canProduce;
      const help=foldout(tr('Cutting constraints'),options);
      help.parentElement.dataset.cutStage='constraints';
      note(tr('Quantities such as 2x, mirrored pieces, folds and grainlines take priority over rotation. Check the instructions before cutting.'),true,help);
      note(tr('Set repeats in Fabrics. The first point of the match marking is the anchor. Otherwise the outline box corner is used.'),false,help);
      const layoutEditor=layout&&el('fieldset',null,side,'cutting-editor');
      disposeRollComparison=productionCutting(project,{parent:side,view,place,navigate,canProduce,
        canExport,print:layout=>showPrint(project,selection,null,layout,printPattern),
        getOptions:layoutOptions,requestRows:lot=>{
          const task=lot.chart?requestGrades(gradingInput(project)):
            {promise:Promise.resolve([baseSizeRow(project)]),cancel:()=>{}};
          return {cancel:task.cancel,promise:task.promise.then(rows=>lot.sizes.map(({size,quantity})=>{
            const row=size===null?rows[0]:rows.find(item=>item.label===size);
            check(row,tr('{0}: review the size breakdown.',lot.color));
            return {...row,quantity};
          }))};
        }});
      notchCheckSection(project,side,{expandResults:true});
      if(s.layouts?.length) {
        const saved=select(tr('Saved layout'),choices(s.layouts),s.layouts[0].id);
        button(tr('Restore layout'),()=>place(state=>{
          const candidate=state.layouts.find(a=>a.id===saved.value);
          check(candidate.layout.fabricId===state.fabricId,tr('Layout uses a different fabric'));
          state.layout=checkLayout(structuredClone(candidate.layout));
        }));
        button(tr('Remove saved layout'),()=>place(state=>{state.layouts=state.layouts.filter(a=>a.id!==saved.value);}));
      }
      function cutPreparation(sizes) {
        const quantity=layout?.quantity??1;
        const rows=sizes.flatMap(size=>size.pieces.map(p=>{
          const spec=cutSpec(p,size.markings??s.markings);
          const grain=Math.hypot(p.grain_end[0]-p.grain_start[0],p.grain_end[1]-p.grain_start[1])>.01;
          const sizeKey=size.label??'__base__';
          return {id:JSON.stringify([sizeKey,p.id]),sizeKey,size:size.label??tr('Made to measure'),
            pieceId:p.id,piece:p.name,instruction:p.cut_instruction,fold:spec.fold,mirrored:spec.mirrored,grain,
            method:spec.fold?tr('On fold'):spec.mirrored?tr('Mirrored'):tr('None'),
            grainLabel:grain?tr('Specified'):tr('Not specified'),count:spec.copies*quantity};
        }));
        const fingerprint=JSON.stringify({
          geometry:geometryKey(project),cutConstraints:cutting,
          rows:rows.map(({id,sizeKey,pieceId,instruction,fold,mirrored,grain,count})=>
            [id,sizeKey,pieceId,instruction,fold,mirrored,grain,count]),markings:s.markings,
          fabric:{id:f.id,name:f.name,width:f.width,shrinkWarp:f.shrinkWarp,shrinkWeft:f.shrinkWeft,
            directional:f.directional,repeatX:f.repeatX,repeatY:f.repeatY},
          layout:layout&&{fabricId:layout.fabricId,graded:layout.graded,quantity:layout.quantity,fold:layout.fold,
            rotation:layout.rotation,matching:layout.matching,spacing:layout.spacing,width:layout.width,
          trimLeft:layout.trimLeft,trimRight:layout.trimRight,constraintKey:layout.constraintKey,
          obstacles:layout.obstacles,
          length:layout.length,placements:layout.placements.map(({id,x,y,angle,locked})=>[id,x,y,angle,locked])}
        });
        const saved=s.tech?.cutPreparation;
        const current=saved?.guide==='cut-preparation-v1'&&saved.signature===fingerprint?saved.checked:{};
        const checks=[
          ['instructions','Cutting instructions reviewed for every size'],
          ['fabric','Fabric prepared according to supplier instructions'],
          ['grain','Grainline, fold and mirrored instructions checked'],
          ['markings','Notches and markings transferred'],
          ['scale','Printed pattern checked at 100% (if used)'],
          ...(layout?[['layout','Cut layout checked against the selected fabric']]:[])
        ];
        const form=foldout(tr('Cut preparation checklist'));
        form.parentElement.classList.add('cut-preparation');
        form.parentElement.dataset.cutStage='prepare';
        note(layout
          ?tr('Active layout quantity: {0} garment(s) per size across {1} size(s).',quantity,sizes.length)
          :tr('No active cutting layout; counts show one garment per current pattern size.'),!layout,form);
        if(saved&&saved.signature!==fingerprint)
          note(tr('Pattern, fabric or cutting layout changed. Review the checklist again.'),true,form);
        table([tr('Size'),tr('Piece'),tr('Cut instruction'),tr('Fold / mirror'),tr('Grainline'),tr('Pieces to cut')],
          rows.map(row=>[row.size,row.piece,row.instruction,row.method,row.grain,row.count]),form);
        for(const [id,label] of checks) {
          const control=input(tr(label),current[id]===true,'checkbox',form);
          control.disabled=!canProduce;
          control.onchange=guard(()=>place(state=>{
            state.tech??={};
            const checked={...current,[id]:control.checked};
            state.tech.cutPreparation={guide:'cut-preparation-v1',signature:fingerprint,checked};
          }));
        }
        const checkedCount=checks.filter(([id])=>current[id]===true).length;
        const checklist=el('progress',null,form,'sewing-progress');
        checklist.max=checks.length;checklist.value=checkedCount;
        checklist.setAttribute('aria-label',tr('Cut preparation checklist'));
        form.prepend(checklist);
        const reviewed=checkedCount===checks.length;
        workflowState('prepare',reviewed?'Complete':'Review',reviewed);
        if(allowed(s,'export'))button(tr('Print cut preparation'),()=>{
          const report=el('div',null,document.body,'print-report cut-preparation-print');
          const bar=el('div',null,report,'bar');
          button(tr('Print / PDF'),()=>window.print(),bar);
          button(tr('Close document'),()=>report.remove(),bar);
          el('h1',tr('Cut preparation checklist'),report);
          el('p',tr('Pattern: {0} · Fabric: {1}',project.garment_name,f.name),report);
          note(layout
            ?tr('Active layout quantity: {0} garment(s) per size across {1} size(s).',quantity,sizes.length)
            :tr('No active cutting layout; counts show one garment per current pattern size.'),!layout,report);
          table([tr('Size'),tr('Piece'),tr('Cut instruction'),tr('Fold / mirror'),tr('Grainline'),tr('Pieces to cut')],
            rows.map(row=>[row.size,row.piece,row.instruction,row.method,row.grain,row.count]),report);
          table([tr('Checklist'),tr('Status')],checks.map(([id,label])=>
            [tr(label),current[id]===true?tr('Done'):tr('Pending')]),report);
          el('style','@page{size:A4 portrait;margin:12mm}',report);
        },form);
        const savedProgress=s.tech?.cutProgress;
        const progressCurrent=savedProgress?.guide==='cut-progress-v1'&&savedProgress.signature===fingerprint?
          savedProgress.items:{};
        const total=rows.reduce((sum,row)=>sum+row.count,0);
        const summarize=items=>{
          let ready=0,remaining=0,complete=0;
          for(const row of rows) {
            const item=items[row.id]??{cut:0,recut:0};
            const usable=Math.max(0,item.cut-item.recut);
            ready+=Math.min(row.count,usable);
            remaining+=Math.max(0,row.count-usable);
            if(usable>=row.count)complete++;
          }
          return {ready,remaining,complete,lines:rows.length};
        };
        const summaryText=result=>rows.length
          ?tr('Cut progress: {0}/{1} piece lines complete · {2}/{3} usable pieces ready · {4}',
            result.complete,result.lines,result.ready,total,
            result.remaining?tr('Cutting incomplete'):tr('Ready for assembly'))
          :tr('No pattern pieces to track.');
        const initialSummary=summarize(progressCurrent);
        note(summaryText(initialSummary),initialSummary.remaining>0).classList.add('cut-progress-summary');
        const progress=foldout(tr('Cut progress'));
        progress.parentElement.classList.add('cut-progress');
        progress.parentElement.dataset.cutStage='verify';
        const complete=rows.length>0&&initialSummary.remaining===0;
        workflowState('verify',complete?'Complete':'Review',complete);
        if(!layout)note(tr('No active cutting layout; counts show one garment per current pattern size.'),true,progress);
        if(savedProgress&&savedProgress.signature!==fingerprint)
          note(tr('Pattern, fabric or cutting layout changed. Review cut progress again.'),true,progress);
        const visual=el('div',null,progress,'cut-progress-visual');
        for(const row of rows) {
          const item=progressCurrent[row.id]??{cut:0,recut:0,note:''};
          const usable=Math.min(row.count,Math.max(0,item.cut-item.recut));
          const remaining=Math.max(0,row.count-usable);
          const line=el('div',null,visual,'cut-progress-visual-row');
          const label=el('div',null,line,'cut-progress-visual-label');
          el('strong',`${row.size} · ${row.piece}`,label);
          el('span',tr('Progress: {0} / {1}',usable,row.count),label);
          const meter=el('div',null,line,'cut-progress-meter');
          meter.setAttribute('role','meter');
          meter.setAttribute('aria-valuemin','0');
          meter.setAttribute('aria-valuemax',String(row.count));
          meter.setAttribute('aria-valuenow',String(usable));
          meter.setAttribute('aria-label',`${row.size} · ${row.piece}`);
          const ready=el('span',null,meter,'cut-progress-ready');
          ready.style.width=`${row.count?usable/row.count*100:0}%`;
          const recutCount=Math.min(item.recut,remaining);
          const recutBar=el('span',null,meter,'cut-progress-recut');
          recutBar.style.width=`${row.count?recutCount/row.count*100:0}%`;
          el('small',remaining?tr('Cutting incomplete'):tr('Ready for assembly'),line,
            remaining?'warning':'cut-progress-complete');
        }
        const progressTable=el('table',null,progress);
        const heading=el('tr',null,el('thead',null,progressTable));
        for(const label of [tr('Size'),tr('Piece'),tr('Planned'),tr('Cut pieces'),tr('Pieces to recut'),
          tr('Usable'),tr('Remaining'),tr('Issue / recut note'),tr('Status')])el('th',label,heading);
        const body=el('tbody',null,progressTable),fieldsByRow=[];
        for(const row of rows) {
          const savedItem=progressCurrent[row.id]??{cut:0,recut:0,note:''};
          const line=el('tr',null,body);
          for(const value of [row.size,row.piece,String(row.count)])el('td',value,line);
          const cutCell=el('td',null,line),recutCell=el('td',null,line);
          const cut=input(tr('Cut pieces'),savedItem.cut,'number',cutCell);
          const recut=input(tr('Pieces to recut'),savedItem.recut,'number',recutCell);
          for(const [control,label] of [[cut,'Cut pieces · {0} · {1}'],[recut,'Pieces to recut · {0} · {1}']]) {
            control.min=0;control.max=1e6;control.step=1;control.disabled=!canProduce;
            control.setAttribute('aria-label',tr(label,row.size,row.piece));
          }
          const usableCell=el('td',null,line),remainingCell=el('td',null,line);
          const noteCell=el('td',null,line);
          const issue=input(tr('Issue / recut note'),savedItem.note,'text',noteCell);
          issue.maxLength=1000;issue.disabled=!canProduce;
          issue.setAttribute('aria-label',tr('Issue / recut note · {0} · {1}',row.size,row.piece));
          const statusCell=el('td',null,line);
          const updatePreview=()=>{
            const cutCount=Number(cut.value),recutCount=Number(recut.value);
            const usable=Math.max(0,cutCount-recutCount),remaining=Math.max(0,row.count-usable);
            usableCell.textContent=String(Math.min(row.count,usable));
            remainingCell.textContent=String(remaining);
            statusCell.textContent=recutCount>cutCount?tr('Check recut count'):
              remaining?tr('Cutting incomplete'):tr('Ready for assembly');
          };
          cut.oninput=recut.oninput=updatePreview;
          updatePreview();
          fieldsByRow.push({row,cut,recut,issue});
        }
        const readProgress=()=>{
          const items={};
          for(const {row,cut,recut,issue} of fieldsByRow) {
            const cutCount=number(cut.valueAsNumber,tr('Cut pieces'),0,1e6);
            const recutCount=number(recut.valueAsNumber,tr('Pieces to recut'),0,1e6);
            check(Number.isInteger(cutCount)&&Number.isInteger(recutCount),tr('Cut counts must be whole numbers'));
            check(recutCount<=cutCount,tr('Recut count cannot exceed the number cut'));
            check(issue.value.length<=1000,tr('Cut progress note is too long'));
            items[row.id]={cut:cutCount,recut:recutCount,note:issue.value};
          }
          return items;
        };
        const labelSizes=new Map();
        const sizeOptions=el('fieldset',null,progress,'cut-label-options');
        el('legend',tr('Select sizes for labels'),sizeOptions);
        for(const [key,label] of new Map(rows.map(row=>[row.sizeKey,row.size]))) {
          labelSizes.set(key,input(label,true,'checkbox',sizeOptions));
        }
        const recutOnly=input(tr('Only recut lots'),false,'checkbox',progress);
        button(tr('Print cut labels'),()=>{
          const items=readProgress();
          const selected=new Set([...labelSizes].filter(([,control])=>control.checked).map(([key])=>key));
          const labels=rows.filter(row=>selected.has(row.sizeKey)&&
            (!recutOnly.checked||(items[row.id]?.recut??0)>0)).map(row=>({
            ...row,quantity:recutOnly.checked?items[row.id].recut:row.count
          }));
          check(labels.length,tr('No cut labels match your selection'));
          const report=el('div',null,document.body,'print-report cut-labels-print');
          const bar=el('div',null,report,'bar');
          button(tr('Print / PDF'),()=>window.print(),bar);
          button(tr('Close document'),()=>report.remove(),bar);
          el('h1',tr('Cut labels'),report);
          el('p',tr('Pattern: {0} · Fabric: {1}',project.garment_name,f.name),report);
          const grid=el('div',null,report,'cut-label-grid');
          for(const row of labels) {
            const label=el('article',null,grid,'cut-label');
            el('p',row.size,label,'cut-label-size');
            el('h2',row.piece,label);
            el('strong',tr('Cut label quantity: {0}',row.quantity),label,'cut-label-quantity');
            note(row.instruction,false,label);
            if(row.fold||row.mirrored)note(row.fold?tr('On fold'):tr('Mirrored'),false,label);
            if(recutOnly.checked)note(tr('Recut · {0}',row.quantity),false,label);
          }
          el('style',`.cut-label-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6mm}
            .cut-label{border:1px dashed #64748b;padding:5mm;min-height:45mm;break-inside:avoid}
            .cut-label-size{font-size:20pt;font-weight:700;margin:0}
            .cut-label h2{margin:2mm 0}
            .cut-label-quantity{font-size:15pt}
            @media print{@page{size:A4 portrait;margin:10mm}.cut-label-grid{gap:5mm}}
          `,report);
        },progress).disabled=!allowed(s,'export');
        button(tr('Save cut progress'),()=>place(state=>{
          state.tech??={};
          state.tech.cutProgress={guide:'cut-progress-v1',signature:fingerprint,items:readProgress()};
        }),progress).disabled=!canProduce;
        if(allowed(s,'export'))button(tr('Print cut progress'),()=>{
          const items=readProgress(),result=summarize(items);
          const report=el('div',null,document.body,'print-report cut-progress-print');
          const bar=el('div',null,report,'bar');
          button(tr('Print / PDF'),()=>window.print(),bar);
          button(tr('Close document'),()=>report.remove(),bar);
          el('h1',tr('Cut progress'),report);
          el('p',tr('Pattern: {0} · Fabric: {1}',project.garment_name,f.name),report);
          note(summaryText(result),result.remaining>0,report);
          table([tr('Size'),tr('Piece'),tr('Planned'),tr('Cut pieces'),tr('Pieces to recut'),tr('Usable'),
            tr('Remaining'),tr('Issue / recut note'),tr('Status')],
          rows.map(row=>{
            const item=items[row.id]??{cut:0,recut:0,note:''};
            const usable=Math.max(0,item.cut-item.recut),remaining=Math.max(0,row.count-usable);
            return [row.size,row.piece,row.count,item.cut,item.recut,Math.min(row.count,usable),remaining,
              item.note,remaining?tr('Cutting incomplete'):tr('Ready for assembly')];
          }),report);
          el('style','@page{size:A4 landscape;margin:12mm}',report);
        },progress);
      }
      if(layout?.graded) {
        const input=gradingInput(project),cached=solvedGrades.get(JSON.stringify(input));
        if(cached)cutPreparation(cached);
        else {
          const loading=note(tr('Calculating sizes…'));
          const task=requestGrades(input);
          const pending={dispose:task.cancel};
          activeView=pending;
          task.promise.then(guard(sizes=>{
            if(activeView!==pending)return;
            activeView=null;loading.remove();cutPreparation(sizes);
          }),error=>{
            if(activeView!==pending)return;
            activeView=null;loading.remove();note(error.message,true);
          });
        }
      } else cutPreparation([baseSizeRow(project)]);
      if(!layout)return;
      const print=button('',()=>showPrint(project,selection,null,layout,printPattern),actions);
      iconLabel(print,'print',tr('Print cutting layout'));
      print.disabled=!canExport||!layoutFresh;
      iconLabel(button('',()=>{workshopSection('Inventory');navigate('Workshop');},actions),'Workshop',tr('View fabric stock'));
      const name=input(tr('Layout name'),'');
      button(tr('Save layout variant'),()=>place(state=>{
        state.layouts??=[];
        state.layouts.push({id:crypto.randomUUID(),name:text(name.value.trim(),tr('Layout name')),layout:structuredClone(layout)});
        unique(state.layouts,'name');
      })).disabled=!canProduce||!layoutFresh;
      el('legend',tr('Adjust the layout'),layoutEditor);
      const placements=new Map(layout.placements.map(p=>[p.id,p]));
      const groups=new Map();
      const initial=(cutSelection?.ownerId===ownerId&&placements.get(cutSelection.id))||layout.placements[0];
      const choose=select(tr('Piece on layout'),pairs([...placements.keys()]),initial.id,null,layoutEditor);
      const x=lengthInput('X',initial.x,project.unit,layoutEditor),y=lengthInput('Y',initial.y,project.unit,layoutEditor);
      const lock=input(tr('Lock position'),!!initial.locked,'checkbox',layoutEditor);
      x.node.disabled=y.node.disabled=lock.disabled=!canProduce;
      let selectedGroup;
      function selectPlacement(id) {
        const p=placements.get(id);
        cutSelection={ownerId,id};choose.value=id;
        x.mm=p.x;y.mm=p.y;lock.checked=!!p.locked;
        x.node.min=displayLength(layout.trimLeft);
        x.node.max=displayLength(layout.width-layout.trimRight-p.w);
        y.node.min=0;
        selectedGroup?.removeAttribute('data-selected');
        selectedGroup=groups.get(id);
        selectedGroup.setAttribute('data-selected','true');
      }
      choose.onchange=()=>selectPlacement(choose.value);
      button(tr('Move without overlap'),()=>place(state=>{
        const p=state.layout.placements.find(v=>v.id===choose.value);
        check(!p.locked||!lock.checked||(p.x===x.mm&&p.y===y.mm),tr('Unlock the piece before moving it'));
        p.x=x.mm;p.y=y.mm;p.locked=lock.checked;state.layout=checkLayout(state.layout);
      }),layoutEditor).disabled=!canProduce||!layoutFresh;
      const svg=svgElement('svg',{viewBox:`0 0 ${layout.width} ${layout.length}`,
        preserveAspectRatio:'xMidYMid meet',role:'img','aria-label':tr('Cutting layout')});
      const viewport=el('div',null,view,'cutting-viewport');
      viewport.append(svg);
      const zoomTools=el('div',null,view,'cutting-viewport-tools');
      const zoom=input(tr('Zoom'),1,'range',zoomTools);
      zoom.min=.5;zoom.max=8;zoom.step=.1;
      const fitView=button(tr('Fit layout'),()=>{
        zoom.value=1;svg.setAttribute('viewBox',`0 0 ${layout.width} ${layout.length}`);
      },zoomTools);
      const zoomOut=button(tr('Zoom out'),()=>{zoom.value=Math.max(.5,zoom.valueAsNumber-.2);zoom.dispatchEvent(new Event('input'));},zoomTools);
      const zoomIn=button(tr('Zoom in'),()=>{zoom.value=Math.min(8,zoom.valueAsNumber+.2);zoom.dispatchEvent(new Event('input'));},zoomTools);
      zoom.oninput=()=>{
        const current=svg.viewBox.baseVal,centerX=current.x+current.width/2,centerY=current.y+current.height/2;
        const width=layout.width/zoom.valueAsNumber,height=layout.length/zoom.valueAsNumber;
        svg.setAttribute('viewBox',`${centerX-width/2} ${centerY-height/2} ${width} ${height}`);
      };
      svg.append(svgElement('rect',{width:layout.width,height:layout.length,fill:'#f8fafc'}));
      if(layout.repeat?.some(Boolean)) {
        const [w,h]=layout.repeat,defs=svgElement('defs');
        const texture=svgElement('pattern',{id:'repeat',patternUnits:'userSpaceOnUse',width:w||layout.width,height:h||layout.length});
        if(f.image)texture.append(svgElement('image',{href:f.image,width:w||layout.width,height:h||layout.length,preserveAspectRatio:'none'}));
        texture.append(svgElement('path',{d:`M0 ${h||layout.length}V0H${w||layout.width}`,stroke:'#64748b','stroke-width':2,fill:'none'}));
        defs.append(texture);svg.append(defs,svgElement('rect',{width:layout.width,height:layout.length,
          fill:'url(#repeat)',opacity:.55}));
      }
      if(layout.trimLeft)svg.append(svgElement('rect',{width:layout.trimLeft,height:layout.length,
        fill:'#cbd5e1','fill-opacity':.8}));
      if(layout.trimRight)svg.append(svgElement('rect',{x:layout.width-layout.trimRight,
        width:layout.trimRight,height:layout.length,fill:'#cbd5e1','fill-opacity':.8}));
      for(const zone of visibleObstacles)if(zone.y<layout.length) {
        const rect=svgElement('rect',{x:zone.x,y:zone.y,width:zone.width,
          height:Math.min(zone.height,layout.length-zone.y),fill:'#ef4444','fill-opacity':.24,
          stroke:'#b91c1c','stroke-dasharray':'8 5','stroke-width':3});
        rect.setAttribute('aria-label',zone.name);svg.append(rect);
        svg.append(svgElement('text',{x:zone.x+4,y:zone.y+18,'font-size':14},zone.name));
      }
      if(layout.trimLeft)svg.append(svgElement('line',{x1:layout.trimLeft,x2:layout.trimLeft,
        y1:0,y2:layout.length,stroke:'#475569','stroke-dasharray':'4 4','stroke-width':2}));
      if(layout.trimRight)svg.append(svgElement('line',{x1:layout.width-layout.trimRight,
        x2:layout.width-layout.trimRight,y1:0,y2:layout.length,stroke:'#475569',
        'stroke-dasharray':'4 4','stroke-width':2}));
      for(const p of layout.placements) {
        const g=svgElement('g',{transform:`translate(${p.x} ${p.y})`,'data-layout-id':p.id,'data-angle':p.angle});
        if(canProduce&&!p.locked)g.setAttribute('data-movable','');
        g.append(svgElement('polygon',{points:p.cut.join(' '),stroke:'#0284c7','stroke-dasharray':'6 4',fill:p.locked?'#fcd34d':'#e0f2fe','fill-opacity':.6}),
          svgElement('polygon',{points:p.outline.join(' '),stroke:'#1e293b',fill:'none'}),
          svgElement('text',{x:8,y:22,'font-size':14},p.id));
        groups.set(p.id,g);
        svg.append(g);
      }
      selectPlacement(initial.id);
      note(tr('Drag unlocked pieces to adjust them. Drag empty fabric to pan; use zoom or fit to navigate.'),false,layoutEditor);
      let moving,panning;
      const toLayoutPoint=event=>new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
      svg.style.touchAction='none';
      svg.onpointerdown=guard(event=>{
        const group=event.target.closest('g[data-layout-id]');
        if(!event.isPrimary||event.button!==0)return;
        if(markDefectButton.classList.contains('active')&&!group) {
          addDefectAt(toLayoutPoint(event));event.preventDefault();return;
        }
        if(group) {
          const placement=placements.get(group.dataset.layoutId);
          if(choose.value!==placement.id)selectPlacement(placement.id);
          if(!canProduce||!layoutFresh||placement.locked)return;
          moving={placement,group,start:toLayoutPoint(event),origin:[placement.x,placement.y]};
        } else {
          panning={x:event.clientX,y:event.clientY};
        }
        svg.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      svg.onpointermove=guard(event=>{
        if(!svg.hasPointerCapture(event.pointerId))return;
        if(moving) {
          const point=toLayoutPoint(event),{placement,group,start,origin}=moving;
          placement.x=placement.fold?layout.trimLeft:
            Math.max(layout.trimLeft,Math.min(layout.width-layout.trimRight-placement.w,
              origin[0]+point.x-start.x));
          placement.y=Math.max(0,origin[1]+point.y-start.y);
          group.setAttribute('transform',`translate(${placement.x} ${placement.y})`);
        } else if(panning) {
          const rect=svg.getBoundingClientRect(),box=svg.viewBox.baseVal;
          const dx=event.clientX-panning.x,dy=event.clientY-panning.y;
          panning={x:event.clientX,y:event.clientY};
          const current=svg.viewBox.baseVal;
          svg.setAttribute('viewBox',`${current.x-dx*box.width/rect.width} ${current.y-dy*box.height/rect.height} ${box.width} ${box.height}`);
        }
      });
      svg.onpointerup=guard(event=>{
        if(!svg.hasPointerCapture(event.pointerId))return;
        if(panning){panning=null;svg.releasePointerCapture(event.pointerId);return;}
        if(!moving)return;
        const {placement,group,origin}=moving;
        moving=null;
        if(placement.x===origin[0]&&placement.y===origin[1])return;
        try {
          place(state=>{state.layout=checkLayout(layout);});
        } catch(error) {
          [placement.x,placement.y]=origin;
          group.setAttribute('transform',`translate(${origin[0]} ${origin[1]})`);
          throw error;
        }
      });
      svg.onpointercancel=svg.onlostpointercapture=()=>{
        if(moving) {
          moving.placement.x=moving.origin[0];moving.placement.y=moving.origin[1];
          moving.group.setAttribute('transform',`translate(${moving.origin[0]} ${moving.origin[1]})`);
          moving=null;
        }
        panning=null;
      };
      button(tr('Rotate selected piece 90°'),()=>{
        const selectedPlacement=placements.get(choose.value);
        check(selectedPlacement&&!selectedPlacement.fold,tr('A folded piece cannot be rotated on the layout'));
        const runOptions=layoutOptions();
        const locked=layout.placements.map(item=>({...item,x:item.x-(runOptions.edgeTrim?.left??0),locked:true,
          angle:item.id===selectedPlacement.id?item.angle+90:item.angle}));
        const revision=projectRevision;
        cutTask?.cancel();
        const task=requestLayout(project,layout.graded,f,layout.quantity??1,
          {...runOptions,locked});
        cutTask=task;status(tr('Rotating layout piece...'));
        task.promise.then(next=>{
          if(cutTask!==task||revision!==projectRevision)return;
          cutTask=null;next.graded=layout.graded;next.quantity=layout.quantity;
          next.constraintKey=JSON.stringify({edgeTrim:runOptions.edgeTrim,obstacles:runOptions.obstacles});
          for(const placement of next.placements)
            placement.locked=!!layout.placements.find(item=>item.id===placement.id)?.locked;
          place(state=>{
            state.cutConstraints={edgeTrim:runOptions.edgeTrim,obstacles:runOptions.obstacles};
            state.layout=next;
          });
        }).catch(error=>{
          if(cutTask!==task)return;
          cutTask=null;status(error.message,true);
        });
      },layoutEditor).disabled=!canProduce||!layoutFresh;
      if(s.layouts?.length)table([tr('Layout'),tr('Consumption (m)'),tr('Waste (%)')],s.layouts.map(entry=>{
        const other=checkLayout(entry.layout);
        return [entry.name,fabricMeters(other,f).toFixed(3),(other.waste*100).toFixed(1)];
      }));
      button(tr('Export layout preview'),()=>download(tr('Layout.svg'),new XMLSerializer().serializeToString(svg)),actions)
        .disabled=!canExport||!layoutFresh;
    }

    function validationPage() {
      seamEditor(project,{view,selection,change,navigate,displayUnits});
      notchCheckSection(project,view,{expandResults:true});
    }

    if(bridge) {
      bridge.addEventListener('message',guard(async({data})=>{
        if(data==='prepare-close-save') {
          try {
            if(pendingGradeEdit)await pendingGradeEdit;
            const text=projectSnapshot();
            bridge.postMessage(nativeHost?`close-save:${text}`:text);
          } catch(error) {
            if(nativeHost)bridge.postMessage('close-save-rejected');
            throw error;
          }
        } else if(data==='new-project'||typeof data==='string'&&data.startsWith('project:')) {
          nativeHost=true;
          const starting=data==='new-project';
          const text=init({project:starting?starterProject():JSON.parse(data.slice('project:'.length)),systemPrint:true},starting);
          if(starting)bridge.postMessage(`initial-project:${text}`);
        } else if(data==='open-finished') {
          finishOpen();
        } else if(data==='save-finished') {
          setSaving(false);
        } else if(typeof data==='string'&&data.startsWith('open-document:')) {
          try {
            check(openingRevision===projectRevision,tr('Project changed since the request'));
            const text=init({project:JSON.parse(data.slice('open-document:'.length)),systemPrint:true},true);
            bridge.postMessage(`opened-document:${text}`);
          } catch(error) {
            bridge.postMessage('open-rejected');
            throw error;
          } finally {finishOpen();}
        } else if(data?.printError) {
          const preview=$('.print-view');
          if(preview)preview.dispatchEvent(new CustomEvent('print-error',{detail:data.printError}));
          else status(data.printError,true);
        } else if(data?.error) {
          status(data.error,true);
        } else if(data?.notice) {
          status(data.notice);
        } else if(typeof data==='string')status(data,true);
        else init(data);
      }));
      bridge.postMessage('ready');
    } else status(tr('Launch the studio from PatternStudio.'),true);
