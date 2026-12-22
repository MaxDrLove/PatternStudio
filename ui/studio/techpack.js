import {tr,localized} from './i18n.js';
import {check,text,number,unique,units} from './library.js';
import {csv} from './measurements.js';
import {baseSizeRow,gradedRows,pomTable,measurePiece} from './grading.js';
import {fabricMeters,checkLayout,materialKey,fabricStructures} from './cutting.js';
import {activeProject,stockUnits} from './workshop.js';
import {validateImage,thumbnail} from './media.js';
import {drawing,svgElement} from './exchange.js';
import {bounds,contour} from './geometry.js';
import {el,note,input,editor,button,table,select,upload,choices,iconLabel} from './controls.js';
import {foldout} from './cad.js';
import {currentLotPlan,launchRevisionKey,productionPatternKey,validLotSizes,validateCallouts} from './production.js';
import {fabricTestOutcomes,projectThread,threadSpecification,threadTypes} from './threads.js';

const calloutKinds=localized(()=>({seam:tr('Seams'),finish:tr('Finish'),measure:tr('Point of measure')}));

const components=localized(()=>({button:tr('Button'),zip:tr('Closure'),label:tr('Label'),ribbon:tr('Ribbon'),piping:tr('Piping')}));
const types=localized(()=>({fabric:tr('Material'),trim:tr('Trim'),label:tr('Label'),thread:tr('Thread'),
  elastic:tr('Elastic'),zipper:tr('Zipper'),button:tr('Button'),lining:tr('Lining'),interfacing:tr('Interfacing')}));
const supplyDetails={specification:160,application:160,colorCode:120,supplier:120};
const sewingSteps={
  'jersey-tshirt-v1':new Set(['shoulders','sleeves','sides','neckline','sleeve-hems','body-hem']),
  'jumpsuit-v1':new Set(['prepare','shoulders','sleeves','rises','inseams','sides','waist','finish']),
  'sleepshorts-v1':new Set(['prepare','rises','inseams','sides','casing','elastic','hems']),
  'wrapskirt-v1':new Set(['prepare','sides','band','turn-band','hem'])
};

export function validatePack(pack) {
  if(!pack)return;
  if(pack.cutPreparation!==undefined) {
    const report=pack.cutPreparation;
    check(report&&typeof report==='object'&&!Array.isArray(report)&&
      report.guide==='cut-preparation-v1'&&typeof report.signature==='string'&&
      report.signature.length<=1e6&&report.checked&&typeof report.checked==='object'&&
      !Array.isArray(report.checked),tr('Invalid cutting preparation'));
    for(const [id,value] of Object.entries(report.checked))
      check(['instructions','fabric','grain','markings','scale','layout'].includes(id)&&typeof value==='boolean',
        tr('Invalid cutting preparation check'));
  }
  if(pack.cutProgress!==undefined) {
    const progress=pack.cutProgress;
    check(progress&&typeof progress==='object'&&!Array.isArray(progress)&&
      progress.guide==='cut-progress-v1'&&typeof progress.signature==='string'&&
      progress.signature.length<=1e6&&progress.items&&typeof progress.items==='object'&&
      !Array.isArray(progress.items)&&Object.keys(progress.items).length<=20000,tr('Invalid cut progress'));
    for(const [id,item] of Object.entries(progress.items)) {
      check(id.length>0&&id.length<=1000&&item&&typeof item==='object'&&!Array.isArray(item)&&
        Number.isInteger(item.cut)&&item.cut>=0&&item.cut<=1e6&&
        Number.isInteger(item.recut)&&item.recut>=0&&item.recut<=item.cut&&
        typeof item.note==='string'&&item.note.length<=1000,tr('Invalid cut progress item'));
    }
  }
  if(pack.sewingProgress!==undefined) {
    const progress=pack.sewingProgress;
    check(progress&&typeof progress==='object'&&!Array.isArray(progress)&&
      Object.hasOwn(sewingSteps,progress.guide)&&typeof progress.signature==='string'&&
      progress.signature.length<=1e6&&Array.isArray(progress.completed),tr('Invalid sewing progress'));
    const ids=new Set();
    for(const id of progress.completed) {
      check(sewingSteps[progress.guide].has(id),tr('Invalid sewing step'));
      check(!ids.has(id),tr('Duplicate sewing step'));
      ids.add(id);
    }
    if(progress.setup!==undefined) {
      check(['jumpsuit-v1','sleepshorts-v1','wrapskirt-v1'].includes(progress.guide)&&
        progress.setup&&typeof progress.setup==='object'&&
        !Array.isArray(progress.setup),tr('Invalid sewing setup'));
      const limits={machine:120,stitch:120,needle:120,notes:5000,
        elasticRelaxed:32,elasticJoin:32,elasticStretch:32};
      if(progress.guide!=='sleepshorts-v1')for(const key of ['elasticRelaxed','elasticJoin','elasticStretch'])
        delete limits[key];
      for(const [key,value] of Object.entries(progress.setup))
        check(Object.hasOwn(limits,key)&&typeof value==='string'&&value.length<=limits[key],
          tr('Invalid sewing setup field'));
      for(const [key,min,max] of [['elasticRelaxed',.01,100000],['elasticJoin',0,1000],
        ['elasticStretch',0,500]])if(Object.hasOwn(progress.setup,key))
        number(Number(progress.setup[key]),tr(key),min,max);
    }
  }
  if(pack.fabricTests!==undefined) {
    const records=pack.fabricTests;
    check(Array.isArray(records)&&records.length<=100,tr('Invalid fabric-scrap tests'));
    const fabrics=new Set();
    const limits={needle:120,thread:120,stitch:120,tension:120,pressing:200,notes:500};
    for(const record of records) {
      check(record&&typeof record==='object'&&!Array.isArray(record)&&
        typeof record.fabricId==='string'&&record.fabricId.length<=1000&&
        !fabrics.has(record.fabricId)&&Array.isArray(record.samples)&&record.samples.length===2,
        tr('Invalid fabric-scrap test'));
      fabrics.add(record.fabricId);
      for(const sample of record.samples) {
        check(sample&&typeof sample==='object'&&!Array.isArray(sample),tr('Invalid fabric-scrap sample'));
        check(Object.keys(sample).every(key=>Object.hasOwn(limits,key)||['result','size','threadProfileId'].includes(key)),
          tr('Invalid fabric-scrap setting'));
        for(const [key,limit] of Object.entries(limits))
          check(typeof sample[key]==='string'&&sample[key].length<=limit,tr('Invalid fabric-scrap setting'));
        check(sample.size===undefined||typeof sample.size==='string'&&sample.size.length<=120,
          tr('Invalid fabric-scrap setting'));
        check(sample.threadProfileId===undefined||typeof sample.threadProfileId==='string'&&sample.threadProfileId.length<=80,
          tr('Invalid fabric-scrap setting'));
        check(Object.hasOwn(fabricTestOutcomes,sample.result),tr('Invalid fabric-scrap result'));
      }
    }
  }
  if(pack.prototypeCheck!==undefined) {
    const report=pack.prototypeCheck;
    check(report&&typeof report==='object'&&!Array.isArray(report)&&
      report.guide==='jersey-tshirt-v1'&&typeof report.signature==='string'&&
      report.signature.length<=1e6,tr('Invalid prototype check'));
    text(report.size,tr('Size'));
    check(report.measurements&&typeof report.measurements==='object'&&!Array.isArray(report.measurements),
      tr('Invalid prototype measurements'));
    for(const [key,values] of Object.entries(report.measurements)) {
      check(['bust','chest','waist','upper_arm'].includes(key)&&values&&
        typeof values==='object'&&!Array.isArray(values),tr('Invalid prototype measurement'));
      check(values.sample===null||Number.isFinite(values.sample)&&values.sample>0&&values.sample<=1e6,
        tr('Invalid prototype sample measurement'));
      check(values.tolerance===null||Number.isFinite(values.tolerance)&&
        values.tolerance>=0&&values.tolerance<=1e6,tr('Invalid prototype measurement tolerance'));
    }
    check(report.visual&&typeof report.visual==='object'&&!Array.isArray(report.visual),
      tr('Invalid prototype visual checks'));
    for(const [key,value] of Object.entries(report.visual))
      check(['neckline','shoulders','sides','sleeves','hem'].includes(key)&&typeof value==='boolean',
        tr('Invalid prototype visual check'));
    check(typeof report.notes==='string'&&report.notes.length<=20000,tr('Invalid prototype notes'));
  }
  if(pack.image)check(/^data:image\/jpeg;base64,[\w+/]+=*$/.test(pack.image)&&pack.image.length<=8e6,
    tr('Invalid tech pack view'));
  if(pack.callouts!==undefined)validateCallouts(pack.callouts);
  if(pack.productionTolerance!==undefined)number(pack.productionTolerance,tr('Production tolerance (mm)'),0,100);
  unique(pack.steps??[],'id');
  for(const step of pack.steps??[]) {
    text(step.title,tr('Assembly step'));
    check(typeof step.note==='string',tr('Invalid instruction'));
    if(step.url) {
      const url=new URL(step.url);
      check(url.protocol==='https:'&&!url.username&&!url.password,tr('HTTPS tutorial link required'));
    }
    if(step.image)validateImage(step.image);
  }
  if(pack.care!==undefined)check(typeof pack.care==='string',tr('Invalid care instructions'));
  check(Array.isArray(pack.items??[]),tr('Expected a list of supplies'));
  for(const item of pack.items??[]) {
    check(Object.hasOwn(types,item.type),tr('Invalid supply type'));
    text(item.name,tr('Item'));text(item.unit,tr('Unit'));number(item.quantity,tr('Quantity'),.001,1e9);
    number(item.cost,tr('Unit price'),0,1e9);
    check(item.threadType===undefined||item.type==='thread'&&Object.hasOwn(threadTypes,item.threadType),
      tr('Invalid thread type'));
    check(item.color===undefined||typeof item.color==='string'&&/^#[\da-f]{6}$/i.test(item.color),
      tr('Invalid color'));
    for(const [key,max] of Object.entries(supplyDetails))if(item[key]!==undefined)
      check(typeof item[key]==='string'&&item[key].length<=max,tr('Invalid supply details'));
  }
  if(pack.costing) {
    number(pack.costing.minutes,tr('Labor minutes'),0,1e5);
    number(pack.costing.hourlyRate,tr('Hourly labor rate'),0,1e9);
    number(pack.costing.markup,tr('Markup (%)'),0,500);
    check(['','CAD','USD','EUR','GBP'].includes(pack.costing.currency),tr('Unknown currency'));
  }
}

export function billOfMaterials(root,{production=false}={}) {
  const s=root.studio;
  const rows=[[tr('Source'),tr('Description'),tr('Quantity'),tr('Unit'),tr('Cost'),tr('Currency'),tr('Item reference'),
    tr('Fabric structure / thread type'),tr('Specification'),tr('Intended use'),tr('Color'),tr('Supplier shade code'),
    tr('Supplier'),tr('Dye lot'),tr('Fabric finish')]];
  const plans=new Map();
  if(!production) {
    for(const entry of s.layouts??[])if(!plans.has(entry.layout.fabricId))plans.set(entry.layout.fabricId,entry.layout);
    if(s.layout)plans.set(s.layout.fabricId,s.layout);
    if(!plans.has(s.fabricId))plans.set(s.fabricId,null);
  }
  let fabricCost=0,fabricCostKnown=plans.size>0;
  for(const [fabricId,layout] of plans) {
    const fabric=s.fabrics.find(item=>item.id===fabricId);
    check(fabric,tr('Fabric not found'));
    const meters=layout?fabricMeters(checkLayout(layout),fabric):null;
    const known=meters!==null&&fabric.cost>0;
    fabricCostKnown&&=known;
    if(known)fabricCost+=meters*fabric.cost;
    rows.push([tr('Cutting plan'),fabric.name,meters===null?tr('Not calculated'):+meters.toFixed(3),'m',
      known?+(meters*fabric.cost).toFixed(2):'—',s.tech?.costing?.currency??'',fabric.reference??'',
      fabric.structure?tr(fabricStructures[fabric.structure]):'',fabric.composition,'',fabric.color,
      fabric.colorCode??'',fabric.supplier,fabric.lot??'',fabric.finish??'']);
  }
  const counts=new Map();
  for(const m of s.markings)if(Object.hasOwn(components,m.kind)) {
    const p=root.pieces.find(p=>p.id===m.piece);
    const copies=Number(p.cut_instruction.match(/\b(\d+)\s*x\b/i)?.[1]??1);
    counts.set(m.kind,(counts.get(m.kind)??0)+copies);
  }
  for(const [kind,qty] of counts)rows.push([tr('Marking / garment'),components[kind],qty,tr('piece'),'—','', '']);
  for(const item of s.tech?.items??[])rows.push([types[item.type],item.name,item.quantity,item.unit,
    +(item.quantity*item.cost).toFixed(2),s.tech?.costing?.currency??'',item.reference??'',
    threadTypes[item.threadType]??'',item.specification??'',item.application??'',item.color??'',
    item.colorCode??'',item.supplier??'']);
  for(const item of production?[]:s.workshop.stock) {
    const issued=item.moves.filter(m=>m.projectId===s.workshop.activeId&&m.delta<0)
      .reduce((sum,m)=>sum-Math.round(m.delta*1000),0)/1000;
    if(issued)rows.push([tr('Actual stock issues'),item.name,issued,stockUnits[item.unit],'—','',item.location]);
  }
  const costing=s.tech?.costing;
  if(costing&&!production) {
    const material=fabricCost+(s.tech?.items??[]).reduce((sum,item)=>sum+item.quantity*item.cost,0);
    const labor=costing.minutes*costing.hourlyRate/60;
    const direct=material+labor;
    rows.push([tr('Labor'),tr('{0} min · {1}/h',costing.minutes,costing.hourlyRate),costing.minutes,tr('minute'),
      +labor.toFixed(2),costing.currency,'']);
    rows.push([fabricCostKnown?tr('Direct cost'):tr('Direct cost · excluding unknown fabric cost'),'',1,
      tr('garment'),+direct.toFixed(2),costing.currency,'']);
    if(fabricCostKnown)rows.push([tr('Suggested price · markup {0}%',costing.markup),'',1,tr('garment'),
      +(direct*(1+costing.markup/100)).toFixed(2),costing.currency,'']);
  }
  return rows.map(row=>Array.from({length:rows[0].length},(_,i)=>row[i]??''));
}

function sizeGuide(root,parent) {
  const s=root.studio;
  const rows=s.grade?gradedRows(root):[baseSizeRow(root)];
  const ref=s.grade?s.catalog.standards.find(c=>c.id===s.grade.chart):rows[0].designation;
  el('h2',tr('Size guide · ')+root.garment_name,parent);
  if(ref)note(`${ref.id} · ${ref.source} · v${ref.version} · ${ref.status}`,false,parent);
  note(rows[0].body?tr('Body measurements and targets with ease are separate. Piece dimensions exclude allowances. Size labels are not universal.'):
    tr('This imported pattern has no linked body measurements. Only piece dimensions without allowances are shown.'),false,parent);
  for(let i=0;i<rows.length;i+=6) {
    const [head,...data]=pomTable(rows.slice(i,i+6),root.unit);
    table(head,data,parent);
  }
}

function flatWithCallouts(pieces,markings,callouts,onPick) {
  const svg=drawing(pieces,markings);
  const {width,height}=svg.viewBox.baseVal;
  const radius=Math.min(32,Math.max(6,Math.min(width,height)*.025));
  const shapes=new Map();
  const box=piece=>{
    if(!shapes.has(piece.id))shapes.set(piece.id,bounds(contour(piece)));
    return shapes.get(piece.id);
  };
  for(const [index,callout] of callouts.entries()) {
    const piece=pieces.find(item=>item.id===callout.piece);
    if(!piece)continue;
    const b=box(piece);
    const [x,y]=[b.x+piece.position[0]+b.w*callout.anchor[0]/100,b.y+piece.position[1]+b.h*callout.anchor[1]/100];
    const pin=svgElement('g',{class:'tech-callout-pin',transform:`translate(${x} ${y})`,'pointer-events':'none'});
    pin.append(svgElement('circle',{r:radius,fill:'#1e40af',stroke:'#fff','stroke-width':radius/8}),
      svgElement('text',{'font-size':radius,'text-anchor':'middle','dominant-baseline':'central',fill:'#fff'},index+1));
    svg.append(pin);
  }
  if(onPick)svg.onclick=event=>{
    const path=event.target.closest('path[data-piece]');
    if(!path)return;
    const piece=pieces.find(item=>item.id===path.dataset.piece),b=box(piece);
    const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(path.getScreenCTM().inverse());
    const percent=(offset,span)=>+Math.min(100,Math.max(0,100*offset/span)).toFixed(2);
    onPick(piece.id,[percent(point.x-b.x,b.w),percent(point.y-b.y,b.h)]);
  };
  return svg;
}

function calloutLegend(callouts,pieces,parent) {
  if(!callouts.length)return;
  el('h3',tr('Drawing callouts'),parent);
  table(['#',tr('Piece'),tr('Type'),tr('Instruction')],callouts.map((item,i)=>[
    i+1,pieces.find(piece=>piece.id===item.piece)?.name??tr('Missing piece'),calloutKinds[item.kind],item.note
  ]),parent);
}

function supplySpecifications(items,parent) {
  const specified=items.filter(row=>row.slice(7).some(Boolean));
  if(specified.length) {
    const cards=el('div',null,parent,'techpack-supply-cards');
    for(const row of specified) {
      const [,name,quantity,unit,,,,kind,spec,use,color,shade,supplier,lot,finish]=row;
      const card=el('article',null,cards,'techpack-supply-card');
      const swatch=el('span',null,card,'techpack-supply-swatch');
      if(/^#[\da-f]{6}$/i.test(color??''))swatch.style.backgroundColor=color;
      swatch.setAttribute('role','img');
      swatch.setAttribute('aria-label',[color,shade].filter(Boolean).join(' · ')||name);
      el('strong',name,card);
      el('span',`${tr('Quantity')}: ${quantity} ${unit}`,card);
      const details=[kind,spec,use,finish].filter(Boolean).join(' · ');
      if(details)el('small',details,card);
      const sourcing=[supplier,shade,lot&&tr('Dye lot: {0}',lot)].filter(Boolean).join(' · ');
      if(sourcing)el('small',sourcing,card);
    }
  }
  table([tr('Description'),tr('Specification'),tr('Color'),tr('Sourcing')],
    specified.map(row=>{
      const [,name,,,,,reference,kind,spec,use,color,shade,supplier,lot,finish]=row;
      return [name,[kind,spec,use,finish].filter(Boolean).join(' · '),[color,shade].filter(Boolean).join(' · '),
        [supplier,reference,lot&&tr('Dye lot: {0}',lot)].filter(Boolean).join(' · ')];
    }),parent);
}

function productionTables({lots,rollPlans},parent,swatches=new Map()) {
  el('h2',tr('Production lots'),parent);
  const grouped=new Map();
  for(const [color,fabric,size,quantity] of lots) {
    const key=`${color}\u0000${fabric}`;
    if(!grouped.has(key))grouped.set(key,{color,fabric,sizes:new Map(),total:0});
    const group=grouped.get(key);
    group.sizes.set(size,(group.sizes.get(size)??0)+Number(quantity));
    group.total+=Number(quantity);
  }
  if(grouped.size) {
    const cards=el('div',null,parent,'techpack-lot-cards');
    const formatter=new Intl.NumberFormat(document.documentElement.lang);
    for(const group of grouped.values()) {
      const card=el('article',null,cards,'techpack-lot-card');
      const heading=el('div',null,card,'techpack-lot-heading');
      const swatch=el('span',null,heading,'techpack-lot-swatch');
      const color=swatches.get(`${group.color}\u0000${group.fabric}`);
      if(/^#[\da-f]{6}$/i.test(color??''))swatch.style.backgroundColor=color;
      swatch.setAttribute('role','img');swatch.setAttribute('aria-label',group.color);
      const title=el('div',null,heading);
      el('strong',group.color,title);el('small',group.fabric,title);
      el('strong',formatter.format(group.total),heading,'techpack-lot-total');
      const maximum=Math.max(1,...group.sizes.values());
      for(const [size,quantity] of group.sizes) {
        const row=el('div',null,card,'techpack-lot-size');
        el('span',size,row);
        const track=el('div',null,row,'techpack-lot-track');
        track.setAttribute('aria-hidden','true');
        const bar=el('span',null,track);
        bar.style.width=`${quantity/maximum*100}%`;
        el('strong',formatter.format(quantity),row);
      }
    }
  }
  table([tr('Colorway'),tr('Fabric'),tr('Size'),tr('Quantity')],lots,parent);
  table([tr('Colorway'),tr('Stock item'),tr('Estimated lot length (m)'),tr('Waste (%)')],rollPlans,parent);
  note(tr('Estimated length is for the full color lot, not for individual sizes.'),false,parent);
}

function productionTablesData(s,lots,doc) {
  const rollPlans=lots.flatMap(lot=>{
    const plan=currentLotPlan(doc,lot,s.fabrics,s.workshop.stock);
    const allocations=plan?.allocations??(plan?[{rollId:plan.rollId,meters:plan.meters,waste:plan.waste}]:[]);
    if(!allocations.length)return [[lot.color,'',tr('Not calculated'),'']];
    return allocations.map(allocation=>{
      const roll=s.workshop.stock.find(item=>item.id===allocation.rollId);
      return [lot.color,roll?.name??'',allocation.meters,+allocation.waste.toFixed(1)];
    });
  });
  return {rollPlans,lots:lots.flatMap(lot=>{
    const fabric=s.fabrics.find(item=>item.id===lot.fabricId);
    return lot.sizes.map(({size,quantity})=>[lot.color,fabric.name,size??tr('Base pattern'),quantity]);
  })};
}

function productionSwatches(s,lots) {
  return new Map(lots.flatMap(lot=>{
    const fabric=s.fabrics.find(item=>item.id===lot.fabricId);
    return fabric?[[`${lot.color}\u0000${fabric.name}`,fabric.color]]:[];
  }));
}

function documentBody(root,parent,guideOnly=false,onPick) {
  const s=root.studio,f=s.fabrics.find(a=>a.id===s.fabricId),pack=s.tech??{};
  if(guideOnly)return sizeGuide(root,parent);
  el('h2',tr('Tech pack · {0}',activeProject(s.workshop).name),parent);
  el('strong',root.garment_name,parent);
  const illustrations=el('div',null,parent,'flats');
  illustrations.append(flatWithCallouts(root.pieces,s.markings,pack.callouts??[],onPick));
  if(pack.image) {
    const img=el('img',null,illustrations);
    img.src=pack.image;img.alt=tr('Saved 3D view');
    note(tr('Manually captured 3D view · illustration only, not a cutting approval.'),false,parent);
  }
  calloutLegend(pack.callouts??[],root.pieces,parent);
  const launch=activeProject(s.workshop).launch;
  if(launch?.lots.length)
    productionTables(productionTablesData(s,launch.lots,root),parent,productionSwatches(s,launch.lots));
  el('h3',tr('Bill of materials · fabrics and trims'),parent);
  const [header,...items]=billOfMaterials(root);
  table(header.slice(0,7),items.map(row=>row.slice(0,7)),parent);
  el('h3',tr('Material and supply specifications'),parent);
  supplySpecifications(items,parent);
  note(tr('Stock issues are listed separately. Do not add them to the estimated requirements.'),false,parent);
  const width=+(f.width/(10*units[root.unit])).toFixed(4);
  note(tr('{0} · {1} · {2} g/m² · width {3} {4} · warp/weft shrinkage {5}% / {6}%',tr(materialKey(f.category)),f.composition,f.gsm,width,root.unit,f.shrinkWarp,f.shrinkWeft),false,parent);
  note(tr('Care: ')+(pack.care||tr('Check the supplier’s instructions and test a swatch.')),false,parent);
  if(s.notes)note(s.notes,false,parent);
  const unit=root.unit;
  el('h3',tr('Piece details · excluding allowances'),parent);
  table([tr('Piece'),tr('Drawing layer'),tr('Cutting'),tr('Area ({0}²)',unit),`Segments (${unit})`],root.pieces.map(p=>{
    const m=measurePiece(p,unit);
    return [p.name,p.layer,p.cut_instruction,m.area.toFixed(2),m.segments.map(x=>x.toFixed(2)).join(' · ')];
  }),parent);
  sizeGuide(root,parent);
  if(pack.steps?.length)el('h2',tr('Assembly sequence'),parent);
  for(const [i,step] of (pack.steps??[]).entries()) {
    const card=el('article',null,parent,'assembly-step');
    el('h3',`${i+1}. ${step.title}`,card);
    if(step.image){const img=el('img',null,card);img.alt=step.title;img.src=step.image;}
    note(step.note,false,card);
    if(step.url)el('a',step.url,card).href=step.url;
  }
}

function captureRevision(root,owner) {
  const s=root.studio,pack=s.tech??{},lots=owner.launch.lots;
  const graded=lots.some(lot=>lot.chart)?gradedRows(root):[];
  const labels=new Set(lots.flatMap(lot=>lot.chart?lot.sizes.map(row=>row.size):[]));
  const rows=[...(lots.some(lot=>!lot.chart)?[{...baseSizeRow(root),label:tr('Base pattern')}]:[]),
    ...graded.filter(row=>labels.has(row.label))];
  const measurements=[];
  for(let i=0;i<rows.length;i+=6)measurements.push(pomTable(rows.slice(i,i+6),'mm'));
  return {
    number:(owner.productionRevision?.number??0)+1,at:new Date().toISOString(),
    title:owner.name,key:launchRevisionKey(root,owner,s.fabrics,s.workshop.stock),
    ...productionTablesData(s,lots,root),
    fabricSpecs:lots.map(lot=>{
      const fabric=s.fabrics.find(item=>item.id===lot.fabricId);
      return [lot.color,fabric.name,[fabric.composition,
        fabric.structure?tr(fabricStructures[fabric.structure]):'',`${fabric.gsm} g/m²`,fabric.finish].filter(Boolean).join(' · '),
      [fabric.color,fabric.supplier,fabric.reference,fabric.colorCode,fabric.lot].filter(Boolean).join(' · ')];
    }),
    bom:billOfMaterials(root,{production:true}),measurements,tolerance:pack.productionTolerance??5,
    pieces:structuredClone(root.pieces),markings:structuredClone(s.markings),callouts:structuredClone(pack.callouts??[]),
    steps:(pack.steps??[]).map(step=>[step.title,step.note]),care:pack.care??'',notes:s.notes??''
  };
}

function previewRevision(revision) {
  const panel=el('div',null,document.body,'print-report production-revision');
  const bar=el('div',null,panel,'bar');
  button(tr('Print / PDF'),()=>window.print(),bar);
  button(tr('Close document'),()=>panel.remove(),bar);
  el('h1',tr('Production revision {0} · {1}',revision.number,revision.title),panel);
  note(new Date(revision.at).toLocaleString(document.documentElement.lang),false,panel);
  el('div',null,panel,'flats').append(flatWithCallouts(revision.pieces,revision.markings,revision.callouts));
  calloutLegend(revision.callouts,revision.pieces,panel);
  const swatches=new Map((revision.fabricSpecs??[]).flatMap(([colorway,fabric,,sourcing])=>{
    const color=sourcing?.split(' · ')[0];
    return /^#[\da-f]{6}$/i.test(color??'')?[[`${colorway}\u0000${fabric}`,color]]:[];
  }));
  productionTables(revision,panel,swatches);
  table([tr('Colorway'),tr('Fabric'),tr('Specification'),tr('Sourcing')],revision.fabricSpecs,panel);
  el('h2',tr('Bill of materials · fabrics and trims'),panel);
  note(tr('Supply quantities below are as entered in the draft; they are not multiplied by the number of garments.'),false,panel);
  const [header,...items]=revision.bom;
  table(header.slice(0,7),items.map(row=>row.slice(0,7)),panel);
  supplySpecifications(items,panel);
  el('h2',tr('Production measurements'),panel);
  note(tr('Tolerance ±{0} mm applies to pattern and flat-piece lengths, not to body targets or areas.',revision.tolerance),false,panel);
  for(const [head,...rows] of revision.measurements)table(head,rows,panel);
  if(revision.care)note(tr('Care: ')+revision.care,false,panel);
  if(revision.notes)note(revision.notes,false,panel);
  if(revision.steps.length)table([tr('Assembly step'),tr('Instruction')],revision.steps,panel);
  el('style','@page{size:A4 landscape;margin:12mm}',panel);
}

function preview(root,guideOnly) {
  const panel=document.createElement('div');panel.className='print-report';
  const bar=el('div',null,panel,'bar');
  button(tr('Print / PDF'),()=>window.print(),bar);
  button(tr('Close document'),()=>panel.remove(),bar);
  documentBody(root,panel,guideOnly);
  el('style','@page{size:A4 portrait;margin:12mm}',panel);
  document.body.append(panel);
}

function quotePreview({root,customer,quantity,unitPrice,currency,validUntil,notes}) {
  const panel=document.createElement('div');panel.className='print-report client-quote';
  const bar=el('div',null,panel,'bar');
  button(tr('Print / PDF'),()=>window.print(),bar);
  button(tr('Close document'),()=>panel.remove(),bar);
  const total=quantity*unitPrice;
  check(Number.isFinite(total)&&total>0,tr('Quote total must be positive.'));
  el('h1',tr('Quotation'),panel);
  note(`${tr('Quote date')}: ${new Date().toLocaleDateString(document.documentElement.lang)}`,false,panel);
  note(`${tr('Valid until')}: ${new Date(`${validUntil}T00:00:00`).toLocaleDateString(document.documentElement.lang)}`,false,panel);
  el('h2',customer,panel);
  note(`${tr('Project')}: ${root.garment_name}`,false,panel);
  table([tr('Description'),tr('Quantity'),tr('Unit price'),tr('Total')],
    [[root.garment_name,quantity,`${unitPrice.toFixed(2)} ${currency}`,`${total.toFixed(2)} ${currency}`]],panel);
  if(notes.trim())note(notes.trim(),false,panel);
  note(tr('Taxes and delivery are excluded unless explicitly stated.'),false,panel);
  el('style','@page{size:A4 portrait;margin:16mm}.client-quote table{width:100%;margin:12mm 0}',panel);
  document.body.append(panel);
}

function supplyEditor(parent,item,fabricColor) {
  const type=select(tr('Type'),types,item.type,null,parent);
  const name=input(tr('Item'),item.name,'text',parent);
  const quantity=input(tr('Quantity'),item.quantity,'number',parent);
  const unit=input(tr('Unit'),item.unit,'text',parent);
  const cost=input(tr('Unit price'),item.cost,'number',parent);
  const reference=input(tr('Item reference'),item.reference??'','text',parent);
  quantity.min='.001';cost.min='0';
  const details=foldout(tr('Supply details'),parent);
  const threadType=select(tr('Thread type'),{'':tr('Not specified'),...threadTypes},item.threadType??'',null,details);
  const labels={specification:'Specification',application:'Intended use',supplier:'Supplier',colorCode:'Supplier shade code'};
  const fields=Object.fromEntries(Object.entries(supplyDetails).map(([key,max])=>{
    const control=input(tr(labels[key]),item[key]??'','text',details);
    control.maxLength=max;
    return [key,control];
  }));
  const specify=input(tr('Specify supply color'),Boolean(item.color),'checkbox',details);
  const tint=el('div',null,details);
  const color=input(tr('Color'),item.color??fabricColor,'color',tint);
  button(tr('Copy fabric color'),()=>{
    color.value=fabricColor;color.dispatchEvent(new Event('input',{bubbles:true}));
  },tint);
  specify.onchange=()=>{tint.hidden=!specify.checked;};
  specify.onchange();
  function showType() {
    const isThread=type.value==='thread';
    threadType.parentElement.hidden=!isThread;
    const spec=fields.specification;
    spec.parentElement.firstChild.data=tr(isThread?'Thread size / count':'Specification');
    spec.placeholder=isThread?'Tex 30':'';
  }
  type.onchange=showType;
  showType();
  return {type,unit,read() {
    const value={type:type.value,name:name.value.trim(),quantity:quantity.valueAsNumber,unit:unit.value.trim(),
      cost:cost.valueAsNumber,reference:reference.value.trim()};
    if(type.value==='thread'&&threadType.value)value.threadType=threadType.value;
    if(specify.checked)value.color=color.value;
    for(const [key,control] of Object.entries(fields))if(control.value.trim())value[key]=control.value.trim();
    return value;
  }};
}

export function productPassportDraft(root,tech=root.studio.tech??{},generatedAt=new Date().toISOString()) {
  const {studio:s}=root,owner=activeProject(s.workshop);
  const fabric=s.fabrics.find(item=>item.id===s.fabricId);
  check(fabric,tr('Fabric not found'));
  return {
    format:'PatternStudio product traceability draft',
    schemaVersion:1,
    draft:true,
    generatedAt,
    disclaimer:tr('Draft data only; this file is not a Digital Product Passport or a regulatory compliance declaration.'),
    product:{
      name:root.garment_name,
      reference:owner.id,
      construction:s.design?.kind??'custom',
      sizeLabels:s.grade?.labels??[]
    },
    material:{
      name:fabric.name,
      structure:fabric.structure,
      composition:fabric.composition,
      weightGsm:fabric.gsm,
      widthMm:fabric.width,
      thicknessMm:fabric.thickness,
      color:fabric.color,
      supplier:fabric.supplier,
      supplierShadeCode:fabric.colorCode,
      reference:fabric.reference,
      dyeLot:fabric.lot,
      finish:fabric.finish,
      stretchWarpPercent:fabric.stretchWarp,
      stretchWeftPercent:fabric.stretchWeft
    },
    components:(tech.items??[]).map(({type,name,unit,quantity,specification,application,colorCode,supplier})=>
      ({type,name,unit,quantity,specification,application,colorCode,supplier})),
    careInstructions:tech.care??'',
    assemblySteps:(tech.steps??[]).map(({title,note,url})=>({title,instructions:note,tutorial:url??''}))
  };
}

export function techPage(root,{change,download,view,navigate,displayUnits,allowExport,canEdit}) {
  const s=root.studio,pack=s.tech??{},steps=pack.steps??[];
  const update=fn=>change(state=>{state.tech??={};fn(state.tech);});
  const actions=el('div',null,undefined,'draft-action-row');
  const production=foldout(tr('Production revision'));
  const owner=activeProject(s.workshop),revision=owner.productionRevision,launch=owner.launch;
  button(tr('View launch'),()=>navigate('Workshop','Production launch'),production);
  if(launch?.lots.length) {
    const prototypeApproved=launch.prototype===productionPatternKey(root,false);
    const validSizes=launch.lots.every(lot=>validLotSizes(root,lot));
    if(!prototypeApproved)note(tr('Prototype approval required'),true,production);
    if(!validSizes)note(tr('Review quantities against the current grading chart before saving.'),true,production);
    const orphan=(pack.callouts??[]).some(callout=>!root.pieces.some(piece=>piece.id===callout.piece));
    if(orphan)note(tr('A drawing callout points to a missing piece.'),true,production);
    const isCurrent=revision?.key===launchRevisionKey(root,owner,s.fabrics,s.workshop.stock);
    if(revision) {
      note(isCurrent?tr('Current production revision: {0}',revision.number):
        tr('Production revision {0} no longer matches the current draft.',revision.number),!isCurrent,production);
      if(allowExport)button(tr('Open frozen production revision'),()=>previewRevision(revision),production);
    }
    note(tr('Save draft edits before issuing. Only the latest issued revision is kept in the project.'),false,production);
    button(tr('Issue production revision'),()=>{
      if(revision&&!confirm(tr('Replace the previous production revision?')))return;
      const snapshot=captureRevision(root,owner);
      change(state=>{activeProject(state.workshop).productionRevision=snapshot;});
    },production).disabled=!allowExport||!canEdit||!prototypeApproved||!validSizes||orphan||isCurrent;
  } else note(tr('Add a production lot before issuing a revision.'),false,production);

  const calloutForm=foldout(tr('Drawing callouts'));
  const callouts=pack.callouts??[];
  const editCallout=select(tr('Drawing callout'),{'':tr('New drawing callout'),
    ...Object.fromEntries(callouts.map((item,i)=>[item.id,`${i+1}. ${item.note}`]))},'',null,calloutForm);
  const piece=select(tr('Piece'),choices(root.pieces),root.pieces[0].id,null,calloutForm);
  const kind=select(tr('Type'),calloutKinds,'seam',null,calloutForm);
  const x=input(tr('Horizontal position (%)'),50,'number',calloutForm);
  const y=input(tr('Vertical position (%)'),50,'number',calloutForm);
  for(const field of [x,y]){field.min=0;field.max=100;}
  const description=input(tr('Callout instruction'),'','text',calloutForm);
  note(tr('Click a piece on the drawing or enter its anchor position in percent.'),false,calloutForm);
  editCallout.onchange=()=>{
    const item=callouts.find(entry=>entry.id===editCallout.value);
    piece.value=item?.piece??root.pieces[0].id;kind.value=item?.kind??'seam';
    [x.value,y.value]=item?.anchor??[50,50];description.value=item?.note??'';
  };
  const setAnchor=(id,[horizontal,vertical])=>{
    if(!canEdit)return;
    calloutForm.parentElement.open=true;piece.value=id;x.value=horizontal;y.value=vertical;
  };
  button(tr('Save drawing callout'),()=>update(t=>{
    check(root.pieces.some(item=>item.id===piece.value),tr('A drawing callout points to a missing piece.'));
    const entry={id:editCallout.value||crypto.randomUUID(),piece:piece.value,kind:kind.value,
      anchor:[x.valueAsNumber,y.valueAsNumber],note:description.value.trim()};
    t.callouts??=[];
    if(editCallout.value)t.callouts[t.callouts.findIndex(item=>item.id===entry.id)]=entry;
    else t.callouts.push(entry);
  }),calloutForm).disabled=!canEdit;
  if(callouts.length)button(tr('Remove drawing callout'),()=>update(t=>{
    check(editCallout.value,tr('Select a drawing callout.'));
    t.callouts=t.callouts.filter(item=>item.id!==editCallout.value);
  }),calloutForm).disabled=!canEdit;
  const tolerance=input(tr('Production tolerance (mm)'),pack.productionTolerance??5,'number',production);
  tolerance.min=0;tolerance.max=100;
  for(const field of [piece,kind,x,y,description,tolerance])field.disabled=!canEdit;
  button(tr('Save production tolerance'),()=>update(t=>{t.productionTolerance=tolerance.valueAsNumber;}),production).disabled=!canEdit;
  const notesForm=foldout(tr('Care and production notes'));
  const care=editor(tr('Fabric and care instructions'),pack.care??'',notesForm);
  const notes=editor(tr('Production notes'),s.notes,notesForm);
  care.readOnly=notes.readOnly=!canEdit;
  const costForm=foldout(tr('Production costing'));
  const costing=pack.costing??{minutes:0,hourlyRate:0,markup:0,currency:''};
  const laborMinutes=input(tr('Labor minutes'),costing.minutes,'number',costForm);
  const laborRate=input(tr('Hourly labor rate'),costing.hourlyRate,'number',costForm);
  const markup=input(tr('Markup (%)'),costing.markup,'number',costForm);
  const currency=select(tr('Cost currency'),{'':tr('Unspecified'),CAD:'CAD',USD:'USD',EUR:'EUR',GBP:'GBP'},costing.currency,null,costForm);
  for(const field of [laborMinutes,laborRate,markup,currency])field.disabled=!canEdit;
  note(tr('All material and trim costs in this estimate must use the selected currency. A markup is not a profit-margin calculation.'),false,costForm);
  const f=s.fabrics.find(item=>item.id===s.fabricId);
  check(f,tr('Fabric not found'));
  const quote=foldout(tr('Client quote'));
  const customer=input(tr('Customer name'),'','text',quote);
  const quoteQuantity=input(tr('Quote quantity'),1,'number',quote);
  const fabricCost=s.layout&&s.layout.fabricId===s.fabricId?fabricMeters(checkLayout(s.layout),f)*f.cost:0;
  const estimatedUnitPrice=(fabricCost*f.cost+(pack.items??[]).reduce((sum,item)=>sum+item.quantity*item.cost,0)+
    costing.minutes*costing.hourlyRate/60)*(1+costing.markup/100);
  const offer=input(tr('Offered unit price'),+estimatedUnitPrice.toFixed(2),'number',quote);
  const quoteCurrency=select(tr('Quote currency'),{CAD:'CAD',USD:'USD',EUR:'EUR',GBP:'GBP'},
    ['CAD','USD','EUR','GBP'].includes(costing.currency)?costing.currency:'CAD',null,quote);
  const expiry=new Date();expiry.setDate(expiry.getDate()+30);
  const validUntil=input(tr('Quote valid until'),expiry.toISOString().slice(0,10),'date',quote);
  const quoteNotes=editor(tr('Quote notes'),'',quote);
  quoteQuantity.min=1;quoteQuantity.step=1;offer.min='.01';offer.step='.01';
  const materials=foldout(tr('Bill of materials · fabrics and trims'));
  const fields=new Set();
  const itemRows=el('div',null,materials,'bom-editor');
  function addRow(item) {
    const group=foldout(`${types[item.type]} · ${item.name}`,itemRows);
    const control=supplyEditor(group,item,f.color);
    fields.add(control);
    button(tr('Remove item'),()=>{fields.delete(control);group.parentElement.remove();},group).disabled=!canEdit;
  }
  for(const item of pack.items??[])addRow(item);
  const addForm=el('div',null,materials,'bom-new-item');
  function newSupply(type='trim') {
    addForm.replaceChildren();
    const entry=supplyEditor(addForm,{type,name:'',quantity:1,unit:type==='thread'?'spool':'piece',cost:0},f.color);
    let previous=type;
    entry.type.addEventListener('change',()=>{
      if(entry.unit.value===(previous==='thread'?'spool':'piece'))
        entry.unit.value=entry.type.value==='thread'?'spool':'piece';
      previous=entry.type.value;
    });
    button(tr('Add material'),()=>{
      const item=entry.read();
      validatePack({items:[item]});
      addRow(item);newSupply(item.type);
    },addForm).disabled=!canEdit;
  }
  newSupply();
  const save=button('',()=>change(state=>{
    const supplies=Array.from(fields,field=>field.read());
    state.notes=notes.value;state.tech??={};state.tech.care=care.value;state.tech.items=supplies;
    state.tech.costing={minutes:laborMinutes.valueAsNumber,hourlyRate:laborRate.valueAsNumber,
      markup:markup.valueAsNumber,currency:currency.value};
  }),actions);
  iconLabel(save,'save-project',tr('Save tech pack'));
  save.classList.add('active');
  save.disabled=!canEdit;
  const assembly=foldout(tr('Assembly sequence'));
  const edit=select(tr('Assembly step'),{'':tr('New step'),...Object.fromEntries(steps.map((step,i)=>[step.id,`${i+1}. ${step.title}`]))},'',null,assembly);
  const title=input(tr('Step title'),'','text',assembly),instruction=editor('Instruction','',assembly),
    url=input(tr('HTTPS tutorial'),'','url',assembly);
  for(const field of [title,instruction,url])field.disabled=!canEdit;
  let image;
  const picture=el('img',null,assembly,'texture-sample');picture.hidden=true;
  picture.alt=tr('Assembly illustration');
  const show=value=>{image=value;picture.hidden=!image;if(image)picture.src=image;else picture.removeAttribute('src');};
  edit.onchange=()=>{
    const step=steps.find(item=>item.id===edit.value);
    title.value=step?.title??'';instruction.value=step?.note??'';url.value=step?.url??'';show(step?.image);
  };
  upload(tr('Assembly illustration'),'image/png,image/jpeg,image/webp',async file=>{
    const id=edit.value,data=await thumbnail(file);
    check(edit.isConnected&&id===edit.value,tr('Step changed since selection'));
    show(data);
  },assembly).disabled=!canEdit;
  button(tr('Remove illustration'),()=>show(null),assembly).disabled=!canEdit;
  button(tr('Save this step'),()=>update(t=>{
    t.steps??=[];
    const entry={id:edit.value||crypto.randomUUID(),title:title.value.trim(),note:instruction.value,url:url.value.trim(),image};
    if(edit.value)t.steps[t.steps.findIndex(v=>v.id===edit.value)]=entry;
    else t.steps.push(entry);
  }),assembly).disabled=!canEdit;
  for(const [action,shift] of [[tr('Move up'),-1],[tr('Move down'),1],[tr('Delete step'),0]])button(action,()=>update(t=>{
    const index=steps.findIndex(v=>v.id===edit.value);
    check(index>=0&&index+shift>=0&&index+shift<steps.length,tr('Select a step to move or delete'));
    const [item]=t.steps.splice(index,1);
    if(shift)t.steps.splice(index+shift,0,item);
  }),assembly).disabled=!canEdit;
  view.className='tech-pack';
  displayUnits(()=>{
    view.replaceChildren();
    const overview=el('div',null,view,'production-overview');
    el('h2',tr('Tech pack overview'),overview);
    note(tr('Selected fabric: {0}',s.fabrics.find(fabric=>fabric.id===s.fabricId).name),false,overview);
    const thread=projectThread(s);
    if(thread)note(`${tr('Selected thread')}: ${threadSpecification(thread)}`,false,overview);
    const stats=el('div',null,overview,'techpack-shortcuts');
    for(const [label,value,target,icon] of [
      ['Drawing callouts',callouts.length,calloutForm,'2D pattern'],
      ['Added supplies',pack.items?.length??0,materials,'Fabrics'],
      ['Assembly sequence',steps.length,assembly,'Sewing'],
      ['Production revision',revision?.number??'—',production,'Revisions']
    ]) {
      const control=button('',()=>{
        const details=target.parentElement;
        details.open=true;
        details.firstElementChild.focus({preventScroll:true});
        details.scrollIntoView({block:'start'});
      },stats);
      iconLabel(el('span',null,control),icon,tr(label));
      el('strong',value,control);
    }
    const exports=el('div',null,overview,'production-actions');
    const quick=(label,icon,run)=>{
      const control=button('',run,exports);
      iconLabel(control,icon,tr(label));
      return control;
    };
    quick('Guided sewing','Sewing',()=>navigate('Sewing'));
    if(!pack.image)quick('Prepare 3D view','Fitting',()=>navigate('Fitting'));
    else quick('Remove 3D view','eraser',()=>update(t=>{delete t.image;})).disabled=!canEdit;
    if(allowExport) {
      quick('Tech pack PDF','print',()=>preview(root,false));
      quick('Size guide PDF','print',()=>preview(root,true));
      quick('Bill of materials CSV','save-project',()=>download(tr('Bill-of-materials.csv'),csv(billOfMaterials(root))));
      quick('Export product traceability draft','save-project',()=>{
        const currentTech={...pack,care:care.value,items:Array.from(fields,field=>field.read())};
        const draft=productPassportDraft(root,currentTech);
        download(tr('Product-traceability-draft.json'),JSON.stringify(draft,null,2));
      });
      note(tr('This is a draft from recorded data, not a regulatory passport or compliance claim.'),false,exports);
      quick('Create client quote PDF','print',()=>{
        check(customer.value.trim(),tr('Enter the customer name.'));
        const validDate=Date.parse(`${validUntil.value}T00:00:00`);
        const today=new Date();today.setHours(0,0,0,0);
        check(Number.isInteger(quoteQuantity.valueAsNumber)&&quoteQuantity.valueAsNumber>0&&
          Number.isFinite(offer.valueAsNumber)&&offer.valueAsNumber>0&&
          Number.isFinite(validDate)&&validDate>=today.getTime(),tr('Enter valid quote details.'));
        quotePreview({root,customer:customer.value.trim(),quantity:quoteQuantity.valueAsNumber,
          unitPrice:offer.valueAsNumber,currency:quoteCurrency.value,validUntil:validUntil.value,notes:quoteNotes.value});
      });
    }
    documentBody(root,view,false,canEdit?setAnchor:undefined);
  });
}
