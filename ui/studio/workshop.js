import {tr,localized} from './i18n.js';
import {check,number,text,unique} from './library.js';
import {validateImage} from './media.js';
import {dataKey,validateLaunch,validateProductionRevision} from './production.js';
import {validateThreadCatalog} from './threads.js';

export const projectStages=localized(()=>({idea:tr('Concept'),pattern:tr('Pattern making'),cut:tr('Cutting'),sewing:tr('Sewing'),
  done:tr('Complete'),archived:tr('Archived')}));
export const taskStages=localized(()=>({todo:tr('To do'),doing:tr('In progress'),done:tr('Done')}));

export function taskBlockers(project,task) {
  const dependencies=task.dependsOn??[];
  return dependencies.map(id=>project.tasks.find(item=>item.id===id))
    .filter(item=>item&&item.stage!=='done');
}
export const stockUnits=localized(()=>({m:'m',piece:tr('piece(s)'),kg:'kg'}));

function projectRecord(name,collectionId='',due='') {
  return {id:crypto.randomUUID(),name:text(name,tr('Project name')),collectionId,due,stage:'pattern',tasks:[],board:[]};
}

export function initialWorkshop(garmentName) {
  const first=projectRecord(garmentName.trim()||tr('Initial project'));
  return {schema:1,activeId:first.id,projects:[first],collections:[],stock:[]};
}

export const activeProject=w=>w.projects.find(p=>p.id===w.activeId);

// The root is always the live document. Only inactive projects hold a snapshot.
export function snapshot(root) {
  const {studio,measurement_display,unit,locale,...document}=root;
  const {workshop,fabrics,...state}=studio;
  return {...document,studio:state};
}

export function saveVersion(root,label,source=root,session='') {
  const owner=activeProject(root.studio.workshop);
  owner.versions??=[];
  const document=structuredClone(snapshot(source));
  delete document.studio.geometry;
  for(const model of document.studio.models)delete model.client;
  owner.versions.unshift({id:crypto.randomUUID(),name:text(label,tr('Snapshot name')),at:new Date().toISOString(),session,document});
  if(owner.versions.length>8)owner.versions.pop();
}

export function restoreVersion(root,id) {
  const {workshop,fabrics}=root.studio;
  const version=activeProject(workshop).versions?.find(v=>v.id===id);
  check(version,tr('Version not found'));
  const doc=structuredClone(version.document);
  check(fabrics.some(f=>f.id===doc.studio.fabricId),tr('Fabric for this version is missing'));
  for(const current of root.studio.models)if(current.client) {
    const original=doc.studio.models.find(m=>m.id===current.id);
    if(original)original.client=current.client;
    else doc.studio.models.push(current);
  }
  saveVersion(root,tr('Before restore'));
  return {...doc,unit:root.unit,locale:root.locale,measurement_display:root.measurement_display,
    studio:{...doc.studio,workshop,fabrics,layout:null,layouts:[]}};
}

export function compareVersion(before,after) {
  const changes=[];
  const compare=(label,a,b)=>{if(dataKey(a)!==dataKey(b))changes.push(label);};
  compare(tr('Name'),before.garment_name,after.garment_name);
  compare(tr('Measurements'),before.measurements,after.measurements);
  compare(tr('Layers'),before.layers,after.layers);
  compare('Annotations',before.annotations,after.annotations);
  const profiles=doc=>doc.studio.models.map(({client,...model})=>model);
  compare(tr('Profiles'),profiles(before),profiles(after));
  for(const [key,name] of Object.entries({design:'Construction',modelId:tr('Active mannequin'),markings:tr('Markings'),seams:tr('Seams'),
    rules:tr('Rules'),grade:tr('Grading'),notes:'Notes',tech:tr('Tech pack'),simulation:tr('Fitting'),sketch:tr('Sketch'),
    embroidery:tr('Embroidery'),embroideryPlacements:tr('Embroidery on garment'),
    overlocker:tr('Overlocker'),catalog:tr('Size charts'),fabricId:tr('Selected fabric'),
    threadId:tr('Selected thread'),
    variants:tr('Colorway'),variantId:tr('Active colorway'),layout:tr('Layout'),
    layouts:tr('Layout variants'),cutConstraints:tr('Fabric defects'),groups:tr('Groups'),
    watermark:tr('Watermark'),patternSize:tr('Size'),restricted:'Export'}))
    compare(name,before.studio[key],after.studio[key]);
  const reference=doc=>[doc.reference_image,doc.reference_position,doc.reference_millimeters_per_pixel,
    doc.reference_opacity,doc.reference_locked];
  compare(tr('Item reference'),reference(before),reference(after));
  const originals=new Map(before.pieces.map(p=>[p.id,p]));
  for(const p of after.pieces) {
    if(originals.has(p.id))compare(tr('Modified: {0}',p.name),{grain_ways:2,...originals.get(p.id)},{grain_ways:2,...p});
    else changes.push(tr('Added: {0}',p.name));
    originals.delete(p.id);
  }
  for(const p of originals.values())changes.push(tr('Removed: {0}',p.name));
  return changes;
}

export function openProject(root,id) {
  const {workshop:w,fabrics}=root.studio;
  const next=w.projects.find(p=>p.id===id);
  check(next?.document && id!==w.activeId,tr('Cannot open this project'));
  const doc=next.document;
  activeProject(w).document=snapshot(root);
  delete next.document;
  w.activeId=id;
  return {...doc,unit:root.unit,locale:root.locale,measurement_display:root.measurement_display,
    studio:{...doc.studio,fabrics,workshop:w}};
}

export function createProject(root,name,collectionId,due) {
  const record=projectRecord(name,collectionId,due);
  record.document=structuredClone(snapshot(root));
  root.studio.workshop.projects.push(record);
  return openProject(root,record.id);
}

export function removeProject(workshop,id) {
  check(id!==workshop.activeId,tr('The active project cannot be removed'));
  const project=workshop.projects.find(item=>item.id===id);
  check(project,tr('Project not found'));
  check(!(workshop.stock??[]).some(item=>item.moves.some(move=>move.projectId===id)),
    tr('Project has inventory transactions and cannot be removed'));
  workshop.projects=workshop.projects.filter(item=>item.id!==id);
}

// Copy only the teaching documents. Keep the user's permissions, stock and active
// design in their workshop, with independent IDs even on a second import.
export function addExamples(root,example,id) {
  const {workshop:source,fabrics}=example.studio;
  const target=root.studio.workshop;
  const collections=new Map(),materials=new Map();
  const insert=(list,record)=>{
    const copy=structuredClone(record);
    copy.id=crypto.randomUUID();
    let n=2;
    while(list.some(item=>item.name===copy.name))copy.name=`${record.name} (${n++})`;
    list.push(copy);
    return copy;
  };
  let selected;
  for(const project of source.projects) {
    if(id&&project.id!==id)continue;
    const doc=project.document??snapshot(example);
    const fabric=doc.studio.fabricId,collection=project.collectionId;
    if(!materials.has(fabric))
      materials.set(fabric,insert(root.studio.fabrics,fabrics.find(f=>f.id===fabric)).id);
    if(!collections.has(collection))
      collections.set(collection,insert(target.collections,source.collections.find(c=>c.id===collection)).id);
    const {launch,productionRevision,...record}=project;
    const copy=insert(target.projects,{...record,collectionId:collections.get(collection),document:doc});
    copy.document.studio.fabricId=materials.get(fabric);
    if(project.id===(id??source.activeId))selected=copy.id;
  }
  check(selected,tr('Example project not found'));
  return openProject(root,selected);
}

export function invalidateFabricLayouts(studio,id) {
  for(const p of studio.workshop.projects) {
    const state=p.document?.studio??studio;
    if(!id || state.fabricId===id) {
      state.layout=null;state.layouts=[];
    }
  }
}

function date(value) {
  check(value==='' || (/^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10)===value),tr('Invalid due date'));
}

// Quantities are accumulated as thousandths (whole units for counted supplies).
function ticks(amount,unit) {
  number(amount,tr('Quantity'),0,1e9);
  if(unit==='piece') check(Number.isInteger(amount),tr('Count pieces in whole units'));
  const n=Math.round(amount*1000);
  check(Math.abs(amount*1000-n)<1e-6,tr('Use up to three decimal places for a quantity'));
  return n;
}

export function stockBalance(item) {
  let total=0;
  for(const move of item.moves) {
    const n=ticks(Math.abs(move.delta),item.unit);
    check(n>0 && Number.isFinite(move.delta),tr('Movement quantity must be positive'));
    total+=Math.sign(move.delta)*n;
    check(Number.isSafeInteger(total) && total>=0,tr('Insufficient stock for this issue'));
  }
  return total/1000;
}

export function reservedStock(workshop,rollId,exceptLot) {
  let total=0;
  for(const project of workshop.projects)for(const lot of project.launch?.lots??[]) {
    if(lot.id===exceptLot||!lot.reservation)continue;
    for(const allocation of lot.reservation.allocations??[lot.reservation])
      if(allocation.rollId===rollId)total+=ticks(allocation.meters,'m');
  }
  return total/1000;
}

export function availableRoll(workshop,roll,exceptLot) {
  return (ticks(stockBalance(roll),'m')-ticks(reservedStock(workshop,roll.id,exceptLot),'m'))/1000;
}

export function issueProductionStock(workshop,project,lot) {
  const actual=lot.actual;
  check(actual&&!actual.issued,tr('Record actual usage before issuing stock.'));
  const allocations=actual.allocations??[{rollId:actual.rollId,used:actual.used,note:actual.note}];
  const issues=allocations.map(allocation=>{
    const roll=workshop.stock.find(item=>item.id===allocation.rollId);
    check(roll&&availableRoll(workshop,roll,lot.id)>=allocation.used,
      tr('Insufficient unreserved stock on this roll.'));
    return {roll,allocation};
  });
  for(const {roll,allocation} of issues)
    moveStock(roll,'out',allocation.used,project.id,tr('Production lot: {0}',lot.color));
  delete lot.reservation;
  actual.issued=true;
}

export function moveStock(item,direction,quantity,projectId='',note='') {
  check(direction==='in'||direction==='out',tr('Unknown stock movement'));
  const n=ticks(quantity,item.unit);
  check(n>0,tr('Enter a positive quantity'));
  const delta=(direction==='in'?n:-n)/1000;
  check(stockBalance(item)+delta>=0,tr('Insufficient stock for this issue'));
  item.moves.push({delta,projectId,note,at:new Date().toISOString()});
}

export function validateWorkshop(w,fabrics) {
  check(w?.schema===1,tr('Unknown workshop version'));
  if(w.threadCatalog!==undefined)validateThreadCatalog(w.threadCatalog);
  unique(w.projects,'id');unique(w.projects,'name');
  unique(w.collections,'id');unique(w.collections,'name');
  unique(w.stock,'id');unique(w.stock,'name');
  if(w.blocks) {
    unique(w.blocks,'id');unique(w.blocks,'name');
    for(const b of w.blocks)check(typeof b.design?.kind==='string',tr('Invalid pattern block'));
  }
  const projects=new Set(w.projects.map(p=>p.id)),collections=new Set(w.collections.map(c=>c.id));
  const materials=new Set(fabrics.map(f=>f.id));
  const lotIds=new Set();
  check(projects.has(w.activeId),tr('Active project not found'));
  for(const p of w.projects) {
    check(p.collectionId==='' || collections.has(p.collectionId),tr('Project collection not found'));
    check(Object.hasOwn(projectStages,p.stage),tr('Unknown project stage'));
    date(p.due);
    if(p.launch!==undefined) {
      validateLaunch(p.launch,materials,w.stock);
      for(const lot of p.launch.lots) {
        check(!lotIds.has(lot.id),tr('Invalid production lot'));
        lotIds.add(lot.id);
      }
    }
    if(p.productionRevision!==undefined) {
      check(p.launch,tr('Invalid production revision'));
      validateProductionRevision(p.productionRevision);
    }
    if(p.id===w.activeId) check(!p.document,tr('The active project must not have a duplicate document'));
    else {
      const doc=p.document;
      check(doc?.version===1 && Array.isArray(doc.pieces) && doc.studio?.schema===1 &&
        !Object.hasOwn(doc.studio,'workshop') && !Object.hasOwn(doc.studio,'fabrics'),
        tr('Invalid project document: {0}',p.name));
      check(materials.has(doc.studio.fabricId),tr('Project “{0}” uses a fabric missing from the library',p.name));
    }
    unique(p.tasks,'id');
    const tasks=new Map(p.tasks.map(task=>[task.id,task]));
    const dependents=new Map(p.tasks.map(task=>[task.id,[]]));
    const indegree=new Map(p.tasks.map(task=>[task.id,0]));
    unique(p.versions??[],'id');
    check((p.versions?.length??0)<=8,tr('Too many project versions'));
    for(const version of p.versions??[]) {
      text(version.name,tr('Snapshot name'));
      const doc=version.document;
      check(Number.isFinite(Date.parse(version.at))&&doc?.version===1&&Array.isArray(doc.pieces)&&
        doc.studio?.schema===1&&!Object.hasOwn(doc.studio,'workshop')&&!Object.hasOwn(doc.studio,'fabrics'),
        tr('Invalid project snapshot'));
    }
    unique(p.comments??[],'id');
    for(const comment of p.comments??[]) {
      text(comment.note,tr('Comment'));text(comment.piece,tr('Piece'));
      check(typeof comment.author==='string'&&Array.isArray(comment.point)&&comment.point.length===2&&comment.point.every(Number.isFinite)&&
        Number.isFinite(Date.parse(comment.at)),tr('Invalid comment pin'));
    }
    for(const t of p.tasks) {
      text(t.name,tr('Task'));date(t.due);
      check(typeof t.assignee==='string' && Object.hasOwn(taskStages,t.stage),tr('Invalid task'));
      const dependencies=t.dependsOn??[];
      check(Array.isArray(dependencies)&&new Set(dependencies).size===dependencies.length&&
        dependencies.every(id=>typeof id==='string'&&id!==t.id&&tasks.has(id)),tr('Invalid task dependency'));
      for(const id of dependencies) {
        dependents.get(id).push(t.id);indegree.set(t.id,indegree.get(t.id)+1);
      }
    }
    const ready=[...indegree].filter(([,count])=>count===0).map(([id])=>id);
    for(let i=0;i<ready.length;i++)for(const id of dependents.get(ready[i])) {
      indegree.set(id,indegree.get(id)-1);
      if(indegree.get(id)===0)ready.push(id);
    }
    check(ready.length===p.tasks.length,tr('Task dependencies contain a cycle'));
  }
  for(const c of w.collections)
    check(typeof c.season==='string' && typeof c.description==='string',tr('Invalid collection'));
  let imageBytes=0;
  const owners=[...w.projects,...w.collections];
  unique(owners,'id');
  for(const owner of owners) {
    unique(owner.board,'id');
    for(const card of owner.board) {
      text(card.name,tr('Moodboard title'));
      check(typeof card.note==='string',tr('Invalid moodboard note'));
      if(card.tags!==undefined)check(Array.isArray(card.tags)&&card.tags.every(t=>typeof t==='string'),tr('Invalid tags'));
      if(card.zone!==undefined)check(['full','top','bottom'].includes(card.zone),tr('Invalid slide area'));
      if(card.kind==='image') {
        validateImage(card.image);
        imageBytes+=card.image.length;
      } else if(card.kind==='color') check(/^#[a-f\d]{6}$/i.test(card.color),tr('Invalid moodboard color'));
      else check(card.kind==='note',tr('Unknown card type'));
    }
  }
  check(imageBytes<=8*1024*1024,tr('Moodboards: 8 MB embedded image limit per workshop'));
  for(const item of w.stock) {
    check(Object.hasOwn(stockUnits,item.unit) && typeof item.location==='string' && Array.isArray(item.moves),
      tr('Invalid stock record'));
    check(item.fabricId==='' || (materials.has(item.fabricId) && item.unit==='m'),
      tr('Missing fabric or invalid unit for “{0}”',item.name));
    if(item.offcut!==undefined) {
      const fabric=fabrics.find(entry=>entry.id===item.fabricId);
      check(item.offcut===true&&!!fabric&&item.unit==='m'&&Number.isFinite(item.rollWidth)&&
        item.rollWidth>0&&item.rollWidth<=fabric.width&&stockBalance(item)>0,tr('Invalid reusable fabric offcut.'));
    }
    if(item.rollWidth!==undefined)number(item.rollWidth,tr('Usable roll width'),1,100000);
    ticks(item.minimum,item.unit);
    if(item.fabricId)check(availableRoll(w,item)>=0,tr('Insufficient unreserved stock on this roll.'));
    else stockBalance(item);
    for(const move of item.moves) {
      check(move.projectId==='' || projects.has(move.projectId),tr('Movement project not found'));
      check(typeof move.note==='string' && Number.isFinite(Date.parse(move.at)),tr('Invalid stock movement'));
    }
  }
  for(const project of w.projects)for(const lot of project.launch?.lots??[])
    for(const offcut of lot.actual?.offcuts??[]) {
      const item=w.stock.find(entry=>entry.id===offcut.stockId);
      check(item?.offcut===true&&item.fabricId===lot.fabricId,tr('Registered production offcut is missing from inventory.'));
    }
}
