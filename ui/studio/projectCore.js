import {languages,tr} from './i18n.js';
import {check,initialStudio,migrateModel,nativeFields,number,text,unique,units,validateCatalog,validateModel} from './library.js';
import {point,validateMarkings} from './geometry.js';
import {restoreBlockSeams} from './construction.js';
import {geometryKey,nativeEase,reconcileNative,validateCustomMeasures} from './grading.js';
import {sampleFabric,validateFabric} from './cutting.js';
import {validateMesh} from './mannequin.js';
import {validateClient} from './clients.js';
import {validateDefinitions} from './measurements.js';
import {validateTrace} from './cad.js';
import {migrateSketch,validateSketch} from './styling.js';
import {validateEmbroidery,validateEmbroideryPlacements} from './embroidery.js';
import {validateOverlock} from './overlocker.js';
import {validateThreadSelection} from './threads.js';
import {validateFabricSwatch} from './textileLibrary.js';
import {validatePack} from './techpack.js';
import {validateFittingNotes} from './fittingNotes.js';
import {initialWorkshop,validateWorkshop} from './workshop.js';
import {validateVariants} from './surface.js';
import {roleOf} from './providers.js';

const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const displayDefaults={visible:true,grid:true,rulers:true,edges:true,dimensions:false,perimeter:false,allowances:false,selected_only:false};

function validateEnvelope(doc,inactive=false) {
  check(isRecord(doc)&&doc.version===1,tr('Unknown project version'));
  check((inactive&&doc.unit===undefined)||(typeof doc.unit==='string'&&Object.hasOwn(units,doc.unit)),tr('Invalid measurement unit'));
  check(typeof doc.ease==='string'&&Object.hasOwn(nativeEase,doc.ease),tr('Invalid ease'));
  check(typeof doc.garment_name==='string'&&doc.garment_name.trim(),tr('Missing or invalid field: {0}',tr('Garment')));
  check(isRecord(doc.measurements),tr('Invalid measurements'));
  for(const key of nativeFields)number(doc.measurements[key+'_cm'],key,.001,2000);
  if(doc.locale!=null)check(typeof doc.locale==='string'&&Object.hasOwn(languages,doc.locale),tr('Invalid preference: {0}',doc.locale));
  if(doc.measurement_display!==undefined)check(isRecord(doc.measurement_display)&&Object.keys(displayDefaults).every(
    key=>!Object.hasOwn(doc.measurement_display,key)||typeof doc.measurement_display[key]==='boolean'),tr('Invalid measurement options'));
  if(doc.reference_image!==undefined)check(typeof doc.reference_image==='string',tr('Invalid reference image'));
  if(doc.reference_position!==undefined)point(doc.reference_position);
  if(doc.reference_opacity!==undefined)number(doc.reference_opacity,tr('Opacity'),0,1);
  if(doc.reference_millimeters_per_pixel!==undefined)number(doc.reference_millimeters_per_pixel,tr('Scale'),Number.MIN_VALUE);
  if(doc.reference_locked!==undefined)check(typeof doc.reference_locked==='boolean',tr('Invalid reference image'));
  if(doc.history!==undefined)check(Array.isArray(doc.history)&&doc.history.every(item=>typeof item==='string'),tr('Invalid project history'));
}

function validateGeometry(doc) {
  check(Array.isArray(doc.layers)&&doc.layers.every(isRecord),tr('Invalid project layers'));
  unique(doc.layers,'id');
  for(const layer of doc.layers)check(typeof layer.name==='string'&&typeof layer.color==='string'&&typeof layer.visible==='boolean',
    tr('Invalid project layers'));
  check(Array.isArray(doc.annotations)&&doc.annotations.every(isRecord),tr('Invalid project annotations'));
  for(const annotation of doc.annotations) {
    point(annotation.position);
    check(typeof annotation.text==='string'&&typeof annotation.piece==='string'&&Number.isFinite(annotation.font_size),
      tr('Invalid project annotations'));
  }
  check(Array.isArray(doc.pieces)&&doc.pieces.length&&doc.pieces.every(isRecord),tr('No pieces'));
  unique(doc.pieces,'id');
  for(const p of doc.pieces) {
    check(typeof p.name==='string'&&typeof p.layer==='string'&&typeof p.role==='string'&&typeof p.cut_instruction==='string'&&
      typeof p.fill==='string'&&/^#[\da-f]{6}$/i.test(p.stroke),tr('Invalid pattern piece'));
    number(p.stroke_width,tr('Thickness'),0);
    point(p.position);point(p.grain_start);point(p.grain_end);
    check([1,2,4].includes(p.grain_ways??2),tr('Invalid grain direction'));
    const commands=p.commands;
    if(!(Array.isArray(commands)&&commands.length>=3&&commands.every(isRecord)&&
      commands[0].type==='M'&&commands.at(-1).type==='Z'))throw new Error(tr('{0}: a simple closed outline is required',p.name));
    for(let i=0;i<commands.length;i++) {
      const {type,node,p1,p2,p3}=commands[i];
      if(i!==0&&i!==commands.length-1&&type!=='L'&&type!=='Q'&&type!=='C')
        throw new Error(tr('Unsupported command: {0}',type));
      if(node!=='corner'&&node!=='smooth'&&node!=='symmetric')throw new Error(tr('Invalid path node'));
      point(p1);point(p2);point(p3);
    }
    if(!(Array.isArray(p.seams)&&p.seams.every(isRecord)&&(!p.seams.length||p.seams.length===commands.length-1)))
      throw new Error(tr('{0}: inconsistent allowances',p.name));
    for(const seam of p.seams) {
      number(seam.millimeters,tr('Allowance (mm)'),0);
      check(['miter','bevel','square','prong','mirror'].includes(seam.corner),tr('Unknown allowance corner'));
    }
    check(Array.isArray(p.notches)&&p.notches.every(isRecord),tr('Invalid notch'));
    for(const notch of p.notches) {
      point(notch.position);
      check(['t','double','v'].includes(notch.type)&&typeof notch.label==='string',tr('Invalid notch'));
    }
  }
}

function validateDocument(doc,fabrics,inactive=false) {
  validateEnvelope(doc,inactive);validateGeometry(doc);
  const s=doc.studio;
  check(isRecord(s)&&s.schema===1,tr('Unknown project version'));
  validateCustomMeasures(s.customMeasures);
  check(s.restricted===undefined||typeof s.restricted==='boolean',tr('Invalid export restriction'));
  validateTrace(doc);
  if(s.watermark!==undefined)check(typeof s.watermark==='string'&&s.watermark.length<=100,tr('Watermark too long'));
  validatePack(s.tech);
  validateFittingNotes(s.tech?.fittingNotes);
  validateVariants(s,fabrics);
  if(s.cutConstraints!==undefined) {
    const constraints=s.cutConstraints;
    check(isRecord(constraints)&&isRecord(constraints.edgeTrim)&&Array.isArray(constraints.obstacles)&&
      constraints.obstacles.length<=100,tr('Invalid fabric defects'));
    for(const edge of ['left','right'])number(constraints.edgeTrim[edge],tr('Selvedge trim'),0,100000);
    unique(constraints.obstacles,'id');
    for(const zone of constraints.obstacles) {
      check(isRecord(zone),tr('Invalid fabric defect'));
      text(zone.name,tr('Fabric defect'));
      for(const field of ['x','y','width','height'])number(zone[field],tr('Fabric defect'),0,100000);
      check(zone.width>0&&zone.height>0,tr('Invalid fabric defect'));
    }
  }
  if(s.sketch) {migrateSketch(s.sketch);validateSketch(s.sketch);}
  if(s.embroidery!==undefined)validateEmbroidery(s.embroidery);
  validateEmbroideryPlacements(s.embroideryPlacements,doc.pieces);
  if(s.overlocker!==undefined)validateOverlock(s.overlocker);
  validateThreadSelection(s.threadId);
  validateCatalog(s.catalog);unique(s.models,'id');
  check(s.models.some(m=>m.id===s.modelId)&&fabrics.some(f=>f.id===s.fabricId),tr('Model or fabric not found'));
  if(s.catalog.known)validateDefinitions(s.catalog.known);
  for(const m of s.models) {
    validateModel(migrateModel(m));
    if(m.mesh)validateMesh(m.mesh);
    if(m.client)validateClient(m.client);
  }
  validateMarkings(doc.pieces,s.markings);
}

export function validateProject(doc,inactive=false) {
  const {studio:s}=doc;
  roleOf(s);
  unique(s.fabrics,'id');
  for(const fabric of s.fabrics) {
    validateFabric(fabric);validateFabricSwatch(fabric);
  }
  validateWorkshop(s.workshop,s.fabrics);
  validateDocument(doc,s.fabrics);
  if(inactive)for(const p of s.workshop.projects)if(p.document)validateDocument(p.document,s.fabrics,true);
}

export const projectLocale=doc=>doc?.locale??doc?.studio?.workshop?.preferences?.locale??'en-US';

export function prepareProject(doc,estimates) {
  validateEnvelope(doc);
  doc.locale=projectLocale(doc);
  check(Object.hasOwn(languages,doc.locale),tr('Invalid preference: {0}',doc.locale));
  doc.measurement_display={...displayDefaults,...doc.measurement_display};
  for(const [key,value] of Object.entries({reference_image:'',reference_position:[0,0],reference_opacity:.35,
    reference_locked:false,reference_millimeters_per_pixel:1,history:[]}))
    if(!Object.hasOwn(doc,key))doc[key]=value;
  check(doc.studio===undefined||isRecord(doc.studio)&&doc.studio.schema===1,tr('Unknown project version'));
  const s=doc.studio??=initialStudio(doc,estimates);
  check(Array.isArray(s.fabrics),tr('Expected a list: {0}',tr('Fabrics')));
  if(!s.fabrics.length) {s.fabrics.push({...sampleFabric});s.fabricId=sampleFabric.id;}
  s.workshop??=initialWorkshop(doc.garment_name);
  if(s.workshop.preferences)s.workshop.preferences.locale=doc.locale;
  validateProject(doc,true);
  const model=s.models.find(m=>m.id===s.modelId);
  for(const key of nativeFields) {
    const cm=doc.measurements[key+'_cm'];
    if(model.measurements[key]!==cm) {
      model.measurements[key]=cm;delete model.designation;delete s.patternSize;s.layout=null;s.layouts=[];
    }
  }
  s.baseMeasurements=structuredClone(model.measurements);
  reconcileNative(doc);
  restoreBlockSeams(s);
  for(const record of s.workshop.projects)if(record.document)restoreBlockSeams(record.document.studio);
  return doc;
}

export function serializeProject(doc,selection) {
  validateProject(doc,true);
  doc.studio.geometry=geometryKey(doc);
  doc.studio.selectedPiece=doc.pieces.find(p=>p.id===selection)?.id;
  return JSON.stringify(doc);
}
