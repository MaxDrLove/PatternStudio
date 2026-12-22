import {tr,localized} from './i18n.js';
import {check,number,text,unique} from './library.js';
import {geometryKey} from './grading.js';
import {validatePieces,validateMarkings} from './geometry.js';

export const launchStages=localized(()=>({draft:tr('Draft'),ready:tr('Ready to cut'),cut:tr('Cutting'),
  sewing:tr('Sewing'),done:tr('Done')}));

export const dataKey=value=>JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?
  Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
export const gradeReference=doc=>{
  const grade=doc.studio.grade;
  const chart=grade&&doc.studio.catalog.standards.find(item=>item.id===grade.chart);
  return chart&&(!grade.version||grade.version===chart.version)?[chart.id,chart.version]:null;
};
export const garmentCount=lot=>lot.sizes.reduce((sum,row)=>sum+row.quantity,0);
export const metersUp=value=>Math.ceil(value*1000-1e-8)/1000;

export function validLotSizes(doc,lot) {
  if(!lot.chart)return lot.sizes.length===1&&lot.sizes[0].size===null;
  return dataKey(lot.chart)===dataKey(gradeReference(doc))&&
    lot.sizes.every(row=>doc.studio.grade.labels.includes(row.size));
}

export function productionPatternKey(doc,graded) {
  const {studio:s}=doc;
  const model=s.models.find(item=>item.id===s.modelId);
  const {client,mesh,...profile}=model;
  return dataKey([geometryKey(doc),s.markings,s.seams,s.design,s.resolved,s.nativeEdits,s.cutConstraints,
    s.patternSize,profile,doc.ease,graded?[s.grade,s.rules,
      s.catalog.standards.find(chart=>chart.id===s.grade?.chart)]:null]);
}

export function effectiveRollWidth(roll,fabric) {
  return roll.rollWidth??fabric.width;
}

export function lotPlanKey(doc,lot,fabric,roll) {
  return dataKey([productionPatternKey(doc,!!lot.chart),lot.chart,lot.sizes,
    fabric.id,effectiveRollWidth(roll,fabric),fabric.shrinkWarp,fabric.shrinkWeft,
    fabric.directional,fabric.repeatX,fabric.repeatY]);
}

export const allocationPlanKey=allocations=>dataKey(allocations.map(({rollId,sizes,key,meters,waste,options})=>
  [rollId,sizes,key,meters,waste,options]));

export function currentLotPlan(doc,lot,fabrics,stock) {
  const plan=lot.plan;
  if(!plan||!validLotSizes(doc,lot))return null;
  const fabric=fabrics.find(item=>item.id===lot.fabricId);
  if(plan.allocations) {
    if(!Array.isArray(plan.allocations)||plan.allocations.length<2)return null;
    const seen=new Map(),rolls=[];
    for(const allocation of plan.allocations) {
      const roll=stock.find(item=>item.id===allocation.rollId);
      if(!roll||roll.fabricId!==fabric?.id||!Array.isArray(allocation.sizes)||
        allocation.key!==lotPlanKey(doc,{...lot,sizes:allocation.sizes},fabric,roll))return null;
      rolls.push(roll);
      for(const row of allocation.sizes) {
        if(!lot.sizes.some(size=>size.size===row.size))return null;
        seen.set(row.size,(seen.get(row.size)??0)+row.quantity);
      }
    }
    if(lot.sizes.some(row=>seen.get(row.size)!==row.quantity))return null;
    const key=allocationPlanKey(plan.allocations);
    if(plan.key!==key)return null;
    const meters=plan.allocations.reduce((sum,allocation)=>sum+allocation.meters,0);
    const waste=plan.allocations.reduce((sum,allocation)=>sum+
      allocation.waste*allocation.meters,0)/meters;
    return {...plan,rollId:plan.allocations[0].rollId,meters,waste,
      options:plan.allocations[0].options,rolls};
  }
  const roll=stock.find(item=>item.id===plan.rollId);
  return fabric&&roll?.fabricId===fabric.id&&plan.key===lotPlanKey(doc,lot,fabric,roll)?plan:null;
}

export function launchRevisionKey(doc,owner,fabrics,stock) {
  const {studio:s}=doc,{launch}=owner,pack=s.tech??{};
  const lots=launch.lots.map(lot=>{
    const plan=currentLotPlan(doc,lot,fabrics,stock);
    const rollNames=plan?.allocations?.map(allocation=>stock.find(item=>item.id===allocation.rollId)?.name)||
      [plan&&stock.find(item=>item.id===plan.rollId)?.name];
    const fabric=fabrics.find(item=>item.id===lot.fabricId);
    const spec=[fabric.name,fabric.structure,fabric.composition,fabric.color,fabric.colorCode,
      fabric.supplier,fabric.reference,fabric.lot,fabric.finish,fabric.gsm];
    return [lot.id,lot.color,spec,lot.chart,lot.sizes,plan?[rollNames,plan.meters,plan.waste,
      plan.allocations?.map(({sizes,meters,waste,options})=>[sizes,meters,waste,options])??plan.options]:null];
  });
  return dataKey([productionPatternKey(doc,launch.lots.some(lot=>lot.chart)),owner.name,doc.garment_name,
    launch.prototype===productionPatternKey(doc,false),s.notes,pack.care,pack.costing,pack.items,pack.steps?.map(({image,...step})=>step),
    pack.callouts,pack.productionTolerance,lots]);
}

function isObject(value) {return value&&typeof value==='object'&&!Array.isArray(value);}
function optionalText(value,max) {return typeof value==='string'&&value.length<=max;}
function keyed(value,max=12e6) {return optionalText(value,max)&&value.length>0;}
function length(value,min=0) {
  number(value,tr('Length (m)'),min,1e9);
  check(Math.abs(value*1000-Math.round(value*1000))<1e-6,tr('Use up to three decimal places for a quantity'));
}

export function validateLaunch(launch,materials,stock) {
  check(isObject(launch)&&Object.hasOwn(launchStages,launch.stage)&&optionalText(launch.assignee,200)&&
    Array.isArray(launch.lots),tr('Invalid production launch'));
  check(launch.due===''||(typeof launch.due==='string'&&/^\d{4}-\d\d-\d\d$/.test(launch.due)&&
    Number.isFinite(Date.parse(launch.due))&&new Date(launch.due).toISOString().slice(0,10)===launch.due),tr('Invalid due date'));
  check(launch.lots.every(isObject),tr('Invalid production lot'));
  unique(launch.lots,'id');
  if(launch.prototype!==undefined)check(keyed(launch.prototype),tr('Invalid prototype approval'));
  for(const lot of launch.lots) {
    text(lot.color,tr('Colorway'));
    check(materials.has(lot.fabricId)&&(lot.chart===null||Array.isArray(lot.chart)&&lot.chart.length===2&&
      lot.chart.every(value=>keyed(value,200)))&&Array.isArray(lot.sizes)&&lot.sizes.length>0&&
      lot.sizes.every(isObject)&&
      new Set(lot.sizes.map(row=>row.size)).size===lot.sizes.length, tr('Invalid production lot'));
    for(const row of lot.sizes)
      check((lot.chart?keyed(row.size,200):row.size===null)&&Number.isInteger(row.quantity)&&row.quantity>0,
        tr('Enter whole positive quantities by size.'));
    check(garmentCount(lot)<=500,tr('Batch limit: 500 pieces'));
    const rollFor=rollId=>stock.some(roll=>roll.id===rollId&&roll.fabricId===lot.fabricId&&roll.unit==='m');
    const validateOptions=options=>{
      check(isObject(options)&&typeof options.fold==='boolean'&&
        ['fixed','half','quarter','step','free'].includes(options.rotation)&&
        ['none','stripes','bands','plaid'].includes(options.matching),tr('Invalid roll scenario'));
      number(options.spacing,tr('Spacing'),0,1000);
    };
    if(lot.plan!==undefined) {
      check(isObject(lot.plan),tr('Invalid roll scenario'));
      const {rollId,key,meters,waste,options,allocations}=lot.plan;
      check(keyed(key),tr('Invalid roll scenario'));
      if(allocations!==undefined) {
        check(Array.isArray(allocations)&&allocations.length>=2&&allocations.length<=12&&
          allocations.every(isObject),tr('Invalid roll scenario'));
        unique(allocations,'rollId');
        const totals=new Map(lot.sizes.map(row=>[row.size,0]));
        for(const allocation of allocations) {
          check(rollFor(allocation.rollId)&&Array.isArray(allocation.sizes)&&allocation.sizes.length>0&&
            allocation.sizes.every(isObject)&&new Set(allocation.sizes.map(row=>row.size)).size===allocation.sizes.length,
            tr('Invalid roll scenario'));
          for(const row of allocation.sizes) {
            check(totals.has(row.size)&&Number.isInteger(row.quantity)&&row.quantity>0,
              tr('Invalid roll scenario'));
            totals.set(row.size,totals.get(row.size)+row.quantity);
          }
          check(keyed(allocation.key),tr('Invalid roll scenario'));
          length(allocation.meters,.001);number(allocation.waste,tr('Waste (%)'),0,100);
          validateOptions(allocation.options);
        }
        check(lot.sizes.every(row=>totals.get(row.size)===row.quantity)&&
          rollId===allocations[0].rollId, tr('Invalid roll scenario'));
        const allocationMeters=allocations.reduce((sum,item)=>sum+item.meters,0);
        const allocationWaste=allocations.reduce((sum,item)=>sum+item.waste*item.meters,0)/allocationMeters;
        check(Math.abs(meters-allocationMeters)<.001&&Math.abs(waste-allocationWaste)<.001&&
          dataKey(options)===dataKey(allocations[0].options),tr('Invalid roll scenario'));
        length(meters,.001);number(waste,tr('Waste (%)'),0,100);validateOptions(options);
      } else {
        check(rollFor(rollId),tr('Invalid roll scenario'));
        validateOptions(options);length(meters,.001);number(waste,tr('Waste (%)'),0,100);
      }
    }
    if(lot.reservation!==undefined) {
      check(isObject(lot.reservation),tr('Invalid roll reservation'));
      const {rollId,meters,allocations}=lot.reservation;
      check(!lot.actual?.issued,tr('Invalid roll reservation'));
      length(meters,.001);
      if(allocations!==undefined) {
        check(Array.isArray(allocations)&&allocations.length>=2&&allocations.length<=12&&
          allocations.every(item=>isObject(item)&&rollFor(item.rollId)),tr('Invalid roll reservation'));
        unique(allocations,'rollId');
        allocations.forEach(item=>length(item.meters,.001));
        check(rollId===allocations[0].rollId&&
          Math.abs(allocations.reduce((sum,item)=>sum+item.meters,0)-meters)<.001,
          tr('Invalid roll reservation'));
        if(lot.plan?.allocations)check(allocations.length===lot.plan.allocations.length&&
          allocations.every(item=>lot.plan.allocations.some(planned=>
            planned.rollId===item.rollId&&Math.abs(planned.meters-item.meters)<.001)),
          tr('Invalid roll reservation'));
      } else check(rollFor(rollId),tr('Invalid roll reservation'));
    }
    if(lot.actual!==undefined) {
      check(isObject(lot.actual),tr('Invalid actual cutting record'));
      const {rollId,used,remnant,note,issued,allocations}=lot.actual;
      check(rollFor(rollId)&&optionalText(note,1000)&&typeof issued==='boolean'&&
        (!lot.reservation||lot.reservation.rollId===rollId),tr('Invalid actual cutting record'));
      length(used,.001);length(remnant);
      check(remnant<=used,tr('Reusable offcut cannot exceed the length taken.'));
      if(allocations!==undefined) {
        check(Array.isArray(allocations)&&allocations.length>=2&&allocations.length<=12&&
          allocations.every(isObject),tr('Invalid actual cutting record'));
        unique(allocations,'rollId');
        for(const allocation of allocations) {
          check(rollFor(allocation.rollId)&&optionalText(allocation.note,1000),tr('Invalid actual cutting record'));
          length(allocation.used,.001);length(allocation.remnant);
          check(allocation.remnant<=allocation.used,tr('Reusable offcut cannot exceed the length taken.'));
        }
        check(rollId===allocations[0].rollId&&
          Math.abs(allocations.reduce((sum,item)=>sum+item.used,0)-used)<.001&&
          Math.abs(allocations.reduce((sum,item)=>sum+item.remnant,0)-remnant)<.001,
          tr('Invalid actual cutting record'));
        if(lot.reservation?.allocations)check(allocations.length===lot.reservation.allocations.length&&
          allocations.every(item=>lot.reservation.allocations.some(reserved=>reserved.rollId===item.rollId)),
          tr('Invalid actual cutting record'));
      }
      if(lot.actual.offcuts!==undefined) {
        const offcuts=lot.actual.offcuts;
        check(issued&&Array.isArray(offcuts)&&offcuts.length<=12&&offcuts.every(isObject),
          tr('Invalid registered production offcuts'));
        unique(offcuts,'rollId');unique(offcuts,'stockId');
        for(const offcut of offcuts) {
          const allocation=allocations?.find(item=>item.rollId===offcut.rollId)??{rollId,remnant};
          check(rollFor(offcut.rollId)&&typeof offcut.stockId==='string'&&offcut.stockId.length>0&&
            allocation.rollId===offcut.rollId&&allocation.remnant>0,tr('Invalid registered production offcuts'));
        }
      }
    }
  }
}

export function validateCallouts(callouts) {
  check(Array.isArray(callouts)&&callouts.length<=100&&callouts.every(isObject),tr('Invalid drawing callouts'));
  unique(callouts,'id');
  for(const callout of callouts) {
    text(callout.piece,tr('Piece'));text(callout.note,tr('Drawing callout'));
    check(['seam','finish','measure'].includes(callout.kind)&&Array.isArray(callout.anchor)&&
      callout.anchor.length===2&&callout.anchor.every(value=>Number.isFinite(value)&&value>=0&&value<=100),
      tr('Invalid drawing callouts'));
  }
}

export function validateProductionRevision(revision) {
  const rowsValid=rows=>Array.isArray(rows)&&rows.every(row=>Array.isArray(row)&&row.every(cell=>
    typeof cell==='string'||Number.isFinite(cell)));
  check(isObject(revision)&&Number.isSafeInteger(revision.number)&&revision.number>0&&
    Number.isFinite(Date.parse(revision.at))&&keyed(revision.key)&&keyed(revision.title,200)&&
    revision.lots?.length>0&&rowsValid(revision.lots)&&revision.bom?.[0]?.length>0&&rowsValid(revision.bom)&&
    rowsValid(revision.rollPlans)&&rowsValid(revision.fabricSpecs)&&Array.isArray(revision.measurements)&&revision.measurements.length>0&&
    revision.measurements.every(rows=>rows?.[0]?.length>0&&rowsValid(rows))&&
    rowsValid(revision.steps)&&optionalText(revision.care,20000)&&optionalText(revision.notes,20000),
    tr('Invalid production revision'));
  number(revision.tolerance,tr('Production tolerance (mm)'),0,100);
  validatePieces(revision.pieces);validateMarkings(revision.pieces,revision.markings);
  validateCallouts(revision.callouts);
  check(revision.callouts.every(callout=>revision.pieces.some(piece=>piece.id===callout.piece)),tr('A drawing callout points to a missing piece.'));
}
