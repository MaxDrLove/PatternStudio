import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setLocale,tr} from '../i18n.js';
import french from '../fr-FR.json' with {type:'json'};
import {initialStudio,validateCatalog,applyRow,convertSize,comparison,migrateModel,validateModel} from '../library.js';
import {draft,grade,templates,construct,defaultsFor,retainFinishes,restoreBlockSeams} from '../construction.js';
import {area,arc,constrain,contour,edges,edgeLength,envelope,intersects,seamReport,notchReport,validatePieces,removePiece} from '../geometry.js';
import {sampleFabric,nest,checkLayout,fabricMeters,validateFabric,calculateFabricCalibration,materialKey} from '../cutting.js';
import {jerseyTshirtGuide,jumpsuitSewingGuide,sleepShortsSewingGuide,wrapSkirtSewingGuide,
  techPackSewingGuide,prototypeCheckTargets} from '../sewing.js';
import {assemble} from '../assembly.js';
import {initialWorkshop,openProject,createProject,addExamples,invalidateFabricLayouts,validateWorkshop,moveStock,stockBalance,
  activeProject,saveVersion,restoreVersion,compareVersion,removeProject,taskBlockers,availableRoll,reservedStock,
  issueProductionStock} from '../workshop.js';
import {currentLotPlan,lotPlanKey,allocationPlanKey} from '../production.js';
import {allowed,roleOf,registerProvider} from '../providers.js';
import {exportBatch} from '../batch.js';
import {printPlan,printLayoutPlan} from '../printing.js';
import {printPreflight} from '../printing.js';
import {fabricFinishAdvice} from '../sewing.js';
import {threadFit} from '../threads.js';
import {catalogFabric,fabricTypes,fabricWeaves,fabricStyleOptions,savedFabricType,savedFabricPreview,validateFabricSwatch} from '../textileLibrary.js';
import {defaultEmbroidery,digitizeEmbroidery,exportDst} from '../embroidery.js';
import {overlockPreset,validateOverlock} from '../overlocker.js';
import {addFittingNote,fittingNotes,removeFittingNote} from '../fittingNotes.js';
import {Box3,Vector3} from 'three';
import {mannequinMesh,skeleton,bodyContact,disposeObject,importMesh,staticMesh,exportMesh} from '../mannequin.js';
import {fit} from '../fitting.js';
import {csv,knownMeasurements,definitionsCsv,readDefinitions,standardCsv,readStandard} from '../measurements.js';
import {calendar} from '../clients.js';
import {evaluate,notchPoints,variablesFor} from '../formula.js';
import {piece,command,ellipse,grainMarks,autoSew,pencilOutline,shapeLine} from '../geometry.js';
import {appearance,surfacePoint,patternPoint} from '../surface.js';
import {migrateSketch,validateSketch} from '../styling.js';
import {unzipSync,strFromU8} from 'three/addons/libs/fflate.module.js';
import {readDxf,exportDxf,layers} from '../dxf.js';
import {readPlt,exportPlt} from '../plotter.js';
import {measurePiece,garmentMeasures,pomTable,baseSizeRow,gradedRows,geometryKey,reconcileNative,customMeasureSegment} from '../grading.js';
import {prepareProject,serializeProject} from '../projectCore.js';
import {legacyStarterProject} from './legacyStarter.js';

const example=initialStudio({measurements:{bust_cm:92,waist_cm:80,hip_cm:100,
  back_length_cm:40,arm_length_cm:58,upper_arm_cm:30}},[]);
const model=example.models[0];
const chart={...example.catalog.standards[0],id:'maker-A',unit:'in',primary:['waist'],
  rows:[{label:'M',body:{waist:30}},{label:'42',body:{waist:32}},{label:'4XL',body:{waist:42}}]};

test('fabric variant builders reject incompatible constructions and preserve old swatch records',()=>{
  const type=key=>fabricTypes.find(entry=>entry.key===key);
  for(const key of ['leather','vinyl-film','faux-leather','softshell','neoprene','quilted','baize','sequin-mesh']) {
    const entry=type(key);
    assert.deepEqual(fabricWeaves(entry).map(item=>item.pattern),[entry.pattern]);
    assert.deepEqual(fabricStyleOptions(entry,entry.pattern).map(([style])=>style),['solid']);
    assert.throws(()=>catalogFabric(entry,{weave:'canvas'}),/Invalid fabric data/);
    assert.throws(()=>catalogFabric(entry,{style:'floral'}),/Invalid fabric data/);
  }
  const denim=type('denim');
  assert.deepEqual(fabricWeaves(denim).map(item=>item.pattern),['denim','brokenTwill']);
  assert.throws(()=>catalogFabric(denim,{weave:'sateen'}),/Invalid fabric data/);
  const old={name:'Workshop leather',category:'Leather',structure:'other',color:'#aabbcc',
    image:'data:image/webp;base64,AAAA',swatch:{group:'coated',pattern:'quilted',style:'floral'}};
  validateFabricSwatch(old);
  const saved=savedFabricType(old);
  assert.deepEqual([saved.pattern,saved.style],['leather','solid']);
  assert.throws(()=>savedFabricPreview(old,saved,{weave:'quilted'}),/Invalid fabric data/);
  assert.equal(old.swatch.pattern,'quilted');
});

test('pixel embroidery stitches denser fills at higher opacity without sewing across empty cells',()=>{
  const block={mode:'pixels',color:'#214365',points:[[2,2],[6,2],[14,2]],pixelSize:4,opacity:100,
    spacing:1,step:2,satinWidth:3};
  const design={...defaultEmbroidery,blocks:[block]};
  const dense=digitizeEmbroidery(design);
  const sparse=digitizeEmbroidery({...design,blocks:[{...block,opacity:25}]});
  assert.equal(dense.filter(c=>c.kind==='jump').length,2);
  assert.equal(sparse.filter(c=>c.kind==='jump').length,2);
  assert.deepEqual([...new Set(dense.map(c=>c.point[1]))],[.5,1.5,2.5,3.5]);
  assert.deepEqual([...new Set(sparse.map(c=>c.point[1]))],[2]);
  assert.ok(dense.every(c=>c.point[0]<8||c.point[0]>12));
  assert.throws(()=>digitizeEmbroidery({...design,blocks:[{...block,points:[[3,2]]}]}),/Invalid embroidery design/);
  assert.throws(()=>digitizeEmbroidery({...design,blocks:[{...block,points:[[2,2],[6,2],[2,2]]}]}),/Invalid embroidery design/);
  assert.deepEqual([...exportDst(design).subarray(-3)],[0,0,243]);
});

test('version 1 project codec upgrades a standalone legacy pattern without losing geometry or extensions',()=>{
  const legacy=legacyStarterProject();
  delete legacy.locale;
  legacy.pieces[0].customField={value:'Atelier'};
  legacy.extension={supplier:'Échantillon'};
  const doc=prepareProject(legacy),selected='bodice-back-lacing-2';
  assert.equal(doc.pieces.length,20);
  assert.equal(doc.pieces.flatMap(p=>p.notches).length,12);
  assert.equal(doc.studio.catalog.standards[0].rows.length,6);
  assert.deepEqual(doc.reference_position,[0,0]);
  const saved=serializeProject(doc,selected);
  const reopened=prepareProject(JSON.parse(saved));
  assert.equal(reopened.studio.selectedPiece,selected);
  assert.deepEqual(reopened.pieces[0].customField,legacy.pieces[0].customField);
  assert.deepEqual(reopened.extension,legacy.extension);
  assert.equal(serializeProject(reopened,selected),saved);
});

test('version 1 project codec retains inactive documents with shared workshop units',()=>{
  const first=prepareProject(legacyStarterProject());
  const firstId=first.studio.workshop.activeId;
  const second=createProject(first,'Second design','','');
  second.unit='in';
  const saved=JSON.parse(serializeProject(second));
  const inactive=saved.studio.workshop.projects.find(p=>p.id===firstId).document;
  assert.equal(Object.hasOwn(inactive,'unit'),false);
  const reopened=openProject(prepareProject(saved),firstId);
  assert.equal(reopened.unit,'in');
  assert.equal(reopened.pieces.length,20);
  reopened.pieces[0].commands[0].p1=[0,null];
  assert.throws(()=>serializeProject(reopened),/Invalid or out-of-range coordinates/);
});

test('translated diagnostics, placeholders, reusable options and legacy fabric data',()=>{
  const args=source=>(source.match(/\{\d+\}/g)??[]).sort();
  for(const [source,target] of Object.entries(french))assert.deepEqual(args(target),args(source),source);
  assert.equal(templates.skirt,'Skirt');
  const fabric={...sampleFabric,category:'Coton',composition:'Cotton'};
  validateFabric(fabric);
  assert.equal(materialKey(fabric.category),'Cotton');
  assert.equal(fabric.composition,'Cotton');
  try {
    setLocale('fr-FR');
    assert.equal(templates.skirt,'Jupe');
    assert.equal(tr('Invalid preference: {0}','Waist'),'Préférence incorrecte : Waist');
    assert.throws(()=>draft(model,'invalid'),/Vêtement inconnu/);
  } finally {setLocale('en-US');}
  assert.throws(()=>draft(model,'invalid'),/Unknown garment/);
});

test('manual fabric stretch calibration records measurements and validates the applied values',()=>{
  const test={measuredAt:'2025-01-02',gaugeLengthMm:100,holdSeconds:10,warpLoadN:5,warpLoadedMm:120,
    warpRecoveredMm:105,weftLoadN:5,weftLoadedMm:110,weftRecoveredMm:102};
  const result=calculateFabricCalibration(test);
  assert.equal(result.stretchWarp,20);
  assert.equal(result.stretchWeft,10);
  assert.deepEqual(result.calibration,{method:'manual-strip-v1',...test});
  validateFabric({...sampleFabric,stretchWarp:20,stretchWeft:10,calibration:result.calibration});
  assert.throws(()=>calculateFabricCalibration({...test,measuredAt:'2025-02-30'}),/Invalid manual fabric test/);
  assert.throws(()=>calculateFabricCalibration({...test,warpLoadedMm:99}),/Invalid value/);
  assert.throws(()=>validateFabric({...sampleFabric,stretchWarp:21,stretchWeft:10,calibration:result.calibration}),
    /Invalid manual fabric test/);
});

test('independent project documents share inventory and fabric without recursive snapshots',()=>{
  const workshop=initialWorkshop('Base'),first=workshop.activeId;
  const fabric={...sampleFabric,repeatX:40,repeatY:60,density:300,shrinkWarp:10};
  validateFabric(fabric);
  assert.throws(()=>validateFabric({...fabric,density:-10}));
  const layout={fabricId:fabric.id,length:900};
  assert.equal(fabricMeters(layout,fabric),1);
  const root={version:1,unit:'cm',pieces:draft(model,'skirt').pieces,studio:{...structuredClone(example),
    workshop,fabrics:[fabric],fabricId:fabric.id,layout}};
  const next=createProject(root,'Deuxième','','2028-05-20');
  const second=workshop.activeId;
  next.pieces[0].name='New';next.studio.models[0].measurements.waist=70;
  next.unit='mm';
  const item={id:'a',name:'Roll',location:'',minimum:0,unit:'m',fabricId:fabric.id,moves:[]};
  workshop.stock.push(item);
  moveStock(item,'in',.1);moveStock(item,'in',.2);moveStock(item,'out',.3,second);
  assert.equal(stockBalance(item),0);
  assert.throws(()=>moveStock(item,'out',.001),/Insufficient stock/);
  assert.throws(()=>moveStock({...item,unit:'piece'},'in',1.5),/whole units/);
  assert.throws(()=>moveStock(item,'in',.0001),/decimal places/);
  invalidateFabricLayouts(next.studio,fabric.id);
  const original=openProject(JSON.parse(JSON.stringify(next)),first);
  assert.equal(original.studio.models[0].measurements.waist,80);
  assert.notEqual(original.pieces[0].name,'New');
  assert.equal(original.unit,'mm');assert.equal(original.studio.layout,null);
  const w=original.studio.workshop;
  assert.equal(w.stock[0].moves.length,3);
  assert.equal(w.projects[1].document.studio.workshop,undefined);
  assert.equal(w.projects[1].document.studio.fabrics,undefined);
  validateWorkshop(w,[fabric]);
  assert.throws(()=>validateWorkshop(w,[]),/fabric missing/);
  w.projects[1].collectionId='lost';
  assert.throws(()=>validateWorkshop(w,[fabric]),/collection not found/);
});

test('a roll reservation protects other projects and actual issue consumes only the recorded length',()=>{
  const workshop=initialWorkshop('Base');
  const root={version:1,garment_name:'Base',ease:'standard',pieces:draft(model,'skirt').pieces,
    studio:{...structuredClone(example),workshop,fabrics:[sampleFabric],fabricId:sampleFabric.id}};
  const roll={id:'roll',name:'Roll',location:'',minimum:0,unit:'m',fabricId:sampleFabric.id,moves:[]};
  workshop.stock.push(roll);moveStock(roll,'in',10);
  const makeLot=(id,meters)=>({id,color:id,fabricId:sampleFabric.id,chart:null,sizes:[{size:null,quantity:1}],
    reservation:{rollId:roll.id,meters}});
  const first=activeProject(workshop);
  const a=makeLot('Black',4);
  first.launch={stage:'cut',due:'',assignee:'',lots:[a]};
  a.plan={rollId:roll.id,key:lotPlanKey(root,a,sampleFabric,roll),meters:4,waste:25,
    options:{fold:true,rotation:'fixed',matching:'none',spacing:5}};
  assert.ok(currentLotPlan(root,a,[sampleFabric],[roll]));
  assert.equal(currentLotPlan(root,a,[sampleFabric],[{...roll,rollWidth:750}]),null);
  assert.equal(currentLotPlan(root,{...a,sizes:[{size:null,quantity:2}]},[sampleFabric],[roll]),null);
  createProject(root,'Second','','');
  const b=makeLot('Red',5);
  activeProject(workshop).launch={stage:'draft',due:'',assignee:'',lots:[b]};
  validateWorkshop(workshop,[sampleFabric]);
  assert.equal(availableRoll(workshop,roll),1);
  assert.equal(stockBalance(roll),10);
  const copy=structuredClone(workshop);
  moveStock(copy.stock[0],'out',2);
  assert.throws(()=>validateWorkshop(copy,[sampleFabric]),/Insufficient unreserved stock/);
  a.actual={rollId:roll.id,used:5.001,remnant:.2,note:'',issued:false};
  assert.throws(()=>issueProductionStock(workshop,first,a),/Insufficient unreserved stock/);
  a.actual.used=4.5;
  issueProductionStock(workshop,first,a);
  assert.equal(stockBalance(roll),5.5);
  assert.equal(availableRoll(workshop,roll),.5);
  assert.equal(a.reservation,undefined);
  assert.throws(()=>issueProductionStock(workshop,first,a),/Record actual usage/);
  const offcut={id:'offcut-stock',name:'Reusable offcut',location:'Bin A3',unit:'m',
    fabricId:sampleFabric.id,rollWidth:sampleFabric.width/2,offcut:true,minimum:0,moves:[]};
  moveStock(offcut,'in',a.actual.remnant,first.id,'Production offcut');
  workshop.stock.push(offcut);
  a.actual.offcuts=[{rollId:roll.id,stockId:offcut.id}];
  validateWorkshop(workshop,[sampleFabric]);
  assert.equal(availableRoll(workshop,offcut),.2);
});

test('measured fabric offcuts are validated as narrow rolls and remain available to cutting plans',()=>{
  const workshop=initialWorkshop('Base');
  const offcut={id:'offcut',name:'Jersey · usable offcut',location:'Bin A3',unit:'m',
    fabricId:sampleFabric.id,rollWidth:sampleFabric.width/2,offcut:true,minimum:0,moves:[]};
  moveStock(offcut,'in',1.25,'','Measured reusable offcut');
  workshop.stock.push(offcut);
  validateWorkshop(workshop,[sampleFabric]);
  assert.equal(availableRoll(workshop,offcut),1.25);
  assert.throws(()=>validateWorkshop({...workshop,stock:[{...offcut,rollWidth:sampleFabric.width+1}]},
    [sampleFabric]),/Invalid reusable fabric offcut/);
});

test('split cutting plans reserve and issue the recorded lengths on each allocated roll',()=>{
  const workshop=initialWorkshop('Base');
  const root={version:1,garment_name:'Base',ease:'standard',pieces:draft(model,'skirt').pieces,
    studio:{...structuredClone(example),workshop,fabrics:[sampleFabric],fabricId:sampleFabric.id}};
  const rolls=['roll-a','roll-b'].map((id,index)=>({
    id,name:`Roll ${index+1}`,location:'',minimum:0,unit:'m',fabricId:sampleFabric.id,moves:[]
  }));
  for(const roll of rolls){workshop.stock.push(roll);moveStock(roll,'in',10);}
  const lot={id:'split',color:'Black',fabricId:sampleFabric.id,chart:null,
    sizes:[{size:null,quantity:2}]};
  const options={fold:true,rotation:'fixed',matching:'none',spacing:5};
  const allocations=rolls.map((roll,index)=>{
    const sizes=[{size:null,quantity:1}];
    const portion={...lot,sizes};
    return {rollId:roll.id,sizes,meters:2,waste:10+index*10,
      key:lotPlanKey(root,portion,sampleFabric,roll),options};
  });
  lot.plan={rollId:rolls[0].id,key:allocationPlanKey(allocations),meters:4,waste:15,
    options,allocations};
  lot.reservation={rollId:rolls[0].id,meters:4,
    allocations:allocations.map(({rollId,meters})=>({rollId,meters}))};
  activeProject(workshop).launch={stage:'cut',due:'',assignee:'',lots:[lot]};
  assert.equal(currentLotPlan(root,lot,[sampleFabric],rolls).allocations.length,2);
  root.studio.cutConstraints={edgeTrim:{left:5,right:0},obstacles:[]};
  assert.equal(currentLotPlan(root,lot,[sampleFabric],rolls),null);
  delete root.studio.cutConstraints;
  validateWorkshop(workshop,[sampleFabric]);
  assert.equal(reservedStock(workshop,rolls[0].id),2);
  assert.equal(availableRoll(workshop,rolls[0]),8);
  lot.actual={rollId:rolls[0].id,used:3.9,remnant:.3,note:'',issued:false,
    allocations:[
      {rollId:rolls[0].id,used:2.1,remnant:.1,note:'Edge trim'},
      {rollId:rolls[1].id,used:1.8,remnant:.2,note:''}
    ]};
  validateWorkshop(workshop,[sampleFabric]);
  issueProductionStock(workshop,activeProject(workshop),lot);
  assert.equal(stockBalance(rolls[0]),7.9);
  assert.equal(stockBalance(rolls[1]),8.2);
  assert.equal(lot.reservation,undefined);
  validateWorkshop(workshop,[sampleFabric]);
});

test('version retention and restoration keep stock, settings and current client files out of the design rollback',()=>{
  const workshop=initialWorkshop('Original'),owner=activeProject(workshop);
  const root={version:1,unit:'in',pieces:draft(model,'skirt').pieces,studio:{...structuredClone(example),
    workshop,fabrics:[sampleFabric],fabricId:sampleFabric.id}};
  root.studio.models[0].client={notes:'Private',appointments:[],photos:[]};
  for(let i=0;i<10;i++) {
    root.pieces[0].name='Before '+i;
    saveVersion(root,'Snapshot '+i);
  }
  assert.equal(owner.versions.length,8);
  const earliest=owner.versions.at(-1);
  assert.equal(earliest.name,'Snapshot 2');
  assert.ok(!JSON.stringify(owner.versions).includes('Private'));
  for(const {document:doc} of owner.versions) {
    assert.ok(!doc.studio.workshop&&!doc.studio.fabrics&&!doc.unit);
  }
  assert.deepEqual(compareVersion(earliest.document,root),['Modified: Before 9']);
  const item={id:'1',name:'Fil',unit:'piece',minimum:2,moves:[],location:'A',fabricId:''};
  workshop.stock.push(item);moveStock(item,'in',3);
  root.studio.models[0].client.notes='Latest';
  const result=restoreVersion(root,earliest.id);
  assert.equal(result.pieces[0].name,'Before 2');assert.equal(result.unit,'in');
  assert.equal(result.studio.models[0].client.notes,'Latest');
  assert.equal(stockBalance(result.studio.workshop.stock[0]),3);
  assert.equal(owner.versions[0].document.pieces[0].name,'Before 9');
  assert.equal(result.studio.layout,null);
  validateWorkshop(result.studio.workshop,result.studio.fabrics);
});

test('restricted, read-only and missing team permissions deny output before a batch is written',async t=>{
  const studio={schema:1,workshop:initialWorkshop('Teams')};
  for(const role of ['view','comment']) {
    studio.workshop.role=role;
    await assert.rejects(exportBatch({version:1,studio},''),/export denied/);
  }
  studio.workshop.role='factory';
  assert.ok(allowed(studio,'production')&&!allowed(studio,'edit'));
  assert.ok(allowed(studio,'export')&&!allowed(studio,'typo'));
  studio.restricted=true;
  await assert.rejects(exportBatch({version:1,studio},''),/export denied/);
  studio.workshop.managed=true;
  assert.equal(roleOf(studio),'view');
  t.after(registerProvider('permissions',({projectId})=>projectId===studio.workshop.activeId?'comment':'invalid'));
  assert.equal(roleOf(studio),'comment');assert.ok(allowed(studio,'comment'));
  assert.throws(()=>roleOf({workshop:{activeId:'other'}}),/Unknown role/);
});

test('printing scopes, margins, separate grids, overlap and calibration page',()=>{
  const pieces=draft(model,'skirt').pieces;
  pieces[1].position=[2100,0];pieces[1].layer='lining';
  const project={pieces,layers:[{id:'lining',visible:false}],studio:{markings:[]}};
  const one=printPlan(project,{scope:'visible',calibration:true});
  assert.equal(one.count,1);assert.ok(one.sheets[0].calibration);
  assert.deepEqual([one.w,one.h],[215.9,279.4]);
  assert.equal(one.sheets[2].x-one.sheets[1].x,181.9);
  const many=printPlan(project,{paper:'Letter',landscape:true,separate:true});
  assert.deepEqual([many.w,many.h],[279.4,215.9]);
  assert.ok(many.sheets.every(s=>s.parts.length===1));
  assert.ok(printPlan(project,{paper:'Letter',landscape:true}).sheets.length>many.sheets.length);
  const full=printPlan(project,{calibration:true});
  assert.deepEqual([printPlan(project).w,printPlan(project).h],[215.9,279.4]);
  const assembled=printPlan(project,{calibration:true,assemblyMap:true});
  assert.equal(assembled.sheets[0].assembly,true);
  assert.equal(assembled.sheets[1].calibration,true);
  assert.deepEqual(assembled.sheets.map(sheet=>sheet.number),
    assembled.sheets.map((_,index)=>index+1));
  assert.ok(printPreflight(printPlan(project)).some(warning=>warning.includes('50 × 50')));
  const calibrationOnly=printPlan(project,{calibrationOnly:true});
  assert.equal(calibrationOnly.sheets.length,1);assert.equal(calibrationOnly.count,0);
  assert.deepEqual(printPreflight(calibrationOnly),[]);
  const compact=printPlan(project,{calibration:true,skipEmpty:true});
  assert.ok(compact.sheets.length<full.sheets.length);
  assert.deepEqual(compact.sheets,full.sheets.filter(s=>s.calibration||s.parts.length));
  assert.throws(()=>printPlan(project,{scope:'checked'}),/Select at least one piece/);
  assert.throws(()=>printPlan(project,{scope:'selection',selection:'missing'}));
  assert.throws(()=>printPlan(project,{margin:75}));
  const mini=printPlan(project,{scope:'selection',selection:'front',scale:.2,rotate:true,paper:'Legal'});
  assert.equal(mini.sheets.length,1);assert.equal(mini.h,355.6);
  assert.equal(printPlan(project,{paper:'Plot24',projection:true}).w,609.6);
  assert.throws(()=>printPlan(project,{projection:true,scale:.5}));
  const layout=nest([{pieces:[pieces[0]],quantity:1,label:'sample'}],sampleFabric,{fold:true,rotation:'fixed'});
  const cutPlan=printLayoutPlan(project,layout,{paper:'A4',calibration:true});
  assert.equal(cutPlan.scale,1);
  assert.ok(cutPlan.sheets[0].calibration);
  assert.ok(cutPlan.sheets.some(sheet=>sheet.parts?.some(part=>part.piece.id===layout.placements[0].id)));
  pieces[1].position=[1e7,0];
  assert.throws(()=>printPlan(project),/1,000/);
});

test('fitting notes remain scoped to a piece and finish suggestions respond to fabric structure and weight',()=>{
  const pieces=draft(model,'tshirt').pieces,studio={};
  const first=addFittingNote(studio,pieces[0].id,{iteration:2,adjustment:'Raise shoulder 4 mm',note:'Retest sleeve cap.'},pieces);
  addFittingNote(studio,pieces[1].id,{iteration:1,adjustment:'',note:'No drag lines.'},pieces);
  assert.deepEqual(fittingNotes(studio,pieces[0].id),[first]);
  assert.throws(()=>addFittingNote(studio,pieces[0].id,{iteration:1.5,adjustment:'x',note:''},pieces));
  removeFittingNote(studio,first.id);
  assert.deepEqual(fittingNotes(studio,pieces[0].id),[]);
  assert.equal(fabricFinishAdvice({...sampleFabric,structure:'jersey',gsm:180}).needle,'Jersey ballpoint 75/11');
  assert.equal(fabricFinishAdvice({...sampleFabric,structure:'plain',stretchWarp:0,stretchWeft:0,gsm:360}).finish,'flatfell');
  assert.equal(fabricFinishAdvice({...sampleFabric,structure:'plain',stretchWarp:0,stretchWeft:0,gsm:90}).finish,'french');
});

test('fittings reject impossible dates and conflicts and keep notes out of calendar exchange',()=>{
  const visit={id:'a',start:'2028-02-29T09:00',end:'2028-02-29T10:00'};
  const client={notes:'private',photos:[],appointments:[visit]};
  assert.match(calendar(client),/DTSTART:20280229T090000\r\nDTEND:20280229T100000/);
  assert.doesNotMatch(calendar(client),/private/);
  client.appointments.push({...visit,id:'b'});
  assert.throws(()=>calendar(client),/Conflicting appointment/);
  visit.start='2027-02-29T09:00';
  assert.throws(()=>calendar(client),/date or time/);
});

test('production dependencies expose blockers and reject cycles',()=>{
  const workshop=initialWorkshop('Sample');
  const project=workshop.projects[0];
  project.tasks=[
    {id:'prepare',name:'Prepare fabric',assignee:'',due:'',stage:'todo'},
    {id:'sew',name:'Sew garment',assignee:'',due:'',stage:'todo',dependsOn:['prepare']}
  ];
  validateWorkshop(workshop,[sampleFabric]);
  assert.deepEqual(taskBlockers(project,project.tasks[1]).map(task=>task.id),['prepare']);
  project.tasks[0].stage='done';
  assert.deepEqual(taskBlockers(project,project.tasks[1]),[]);
  project.tasks[0].dependsOn=['sew'];
  assert.throws(()=>validateWorkshop(workshop,[sampleFabric]),/cycle/i);
});

test('CSV preserves provenance, guides, quoted fields and body/garment separation',()=>{
  const standard={...chart,unit:'mm',source:'Source "A",\natelier',status:'licensed',license:'Test only',
    rows:[{label:'01',body:{waist:762},garment:{waist:784}}]};
  const csv=standardCsv(standard);
  assert.deepEqual(readStandard(csv),standard);
  assert.equal(applyRow(model,readStandard(csv),'01').measurements.waist,76.2);
  assert.deepEqual(readDefinitions(definitionsCsv(knownMeasurements)),knownMeasurements);
  assert.throws(()=>readStandard(csv.replaceAll('"Test only"','""')),/License/);
  assert.throws(()=>readStandard(csv.replace('"garment"','"body"')),/Duplicate/);
  assert.throws(()=>readStandard(csv.replace('"762"','"762mm"')),/Invalid/);
});
test('source, units, versioned mappings and finished dimensions remain distinct',()=>{
  const other={...chart,id:'maker-B',rows:[{label:'M',garment:{waist:36}}]};
  const db=validateCatalog({schema:1,standards:[chart,other],conversions:[]});
  assert.throws(()=>convertSize(db,chart.id,'M',other.id));
  assert.throws(()=>applyRow(model,other,'M'));
  const next=applyRow(model,chart,'M');
  assert.equal(next.measurements.waist,76.2);
  assert.deepEqual(next.designation,{id:chart.id,version:chart.version,source:chart.source,
    status:chart.status,region:chart.region,family:chart.family,label:'M'});
  assert.ok(Math.abs(comparison(model,next).waist+3.8)<1e-10);
  db.conversions.push({source:'test',version:'2',status:'custom',
    from:{id:chart.id,version:'1',label:'42'},to:{id:other.id,version:'1',label:'M'}});
  assert.equal(convertSize(validateCatalog(db),chart.id,'42',other.id).to.label,'M');
  db.conversions[0].from.version='0';
  assert.throws(()=>validateCatalog(db));
  assert.throws(()=>validateCatalog({...db,standards:[{...chart,source:''}],conversions:[]}));
});

test('ellipse, chained constraints, mixed joins and formula driven notch follow the edge',()=>{
  const oval=piece('o','Oval',ellipse(10,5,100,50));
  validatePieces([oval]);
  assert.ok(Math.abs(area(contour(oval,.001))-Math.PI*5000)<.3);
  const p=piece('a','Base',[command('M'),command('L',[100,0]),command('L',[100,60]),command('L',[0,60]),command('Z')],10);
  ['square','prong','mirror','miter'].forEach((name,i)=>p.seams[i].corner=name);
  const cut=envelope(p);
  assert.equal(cut.length,8);
  assert.ok(Math.abs(cut[0][1]+10*(Math.sqrt(2)-1))<1e-8);
  assert.deepEqual(cut[5],[110,70]);
  p.grain_end=[0,50];p.grain_ways=4;
  assert.equal(grainMarks(p).length,6);
  constrain(p,[{kind:'vertical',from:1,to:2},{kind:'distance',from:0,to:1,value:120}]);
  assert.deepEqual(p.commands[2].p1,[120,60]);
  assert.throws(()=>constrain(p,[{kind:'vertical',from:2,to:1},{kind:'horizontal',from:1,to:2}]),/Circular/);
  const spec={shape:'v',edge:0,width:'waist / 100',depth:'seam/2',offset:'edge / 2',angle:'0'};
  assert.deepEqual(notchPoints(p,spec,variablesFor(model)),[[56,0],[60,5],[64,0]]);
});

test('a curve passes through the dragged midpoint and pencil strokes become valid closed pieces',()=>{
  const commands=[command('M'),command('L',[100,0]),command('L',[100,100]),command('L',[0,100]),command('Z')];
  shapeLine(commands,1,[55,-20]);
  const p=piece('test','Test curve',commands);
  validatePieces([p]);
  const edge=edges(p)[0];
  assert.deepEqual(edge[(edge.length-1)/2],[55,-20]);
  const stroke=[[0,0],[50,.3],[90,-.1],[100,0],[100,100],[0,100],[1,1]];
  const outline=pencilOutline(stroke,1);
  assert.equal(outline.length,5);
  validatePieces([piece('test','Pencil',outline)]);
  assert.throws(()=>pencilOutline([[0,0],[4,0],[9,0]],1),/longer outline/);
  assert.throws(()=>validatePieces([piece('bad','Crossed',
    pencilOutline([[0,0],[100,90],[0,100],[100,0]],1))]),/self-intersection|zero area/);
});

test('guided components and declarative operations regenerate per model and reject invalid programs',()=>{
  const design={kind:'shirt',options:{sleeveStyle:'none',pocket:'patch',collar:'stand',neckShape:'v'},
    script:{aliases:{back:'back_length'},variables:{target:'back * 1.5 + extra'},increments:{extra:10},
      parameters:{length:'max(target,500)'},operations:[{piece:'pocket',kind:'rotate',degrees:90,pivot:[0,0]}]}};
  const result=construct(model,design);
  assert.deepEqual(result.pieces.map(p=>p.id),['front','back','collar','pocket']);
  assert.equal(result.pieces[0].commands[1].type,'L');
  assert.equal(result.pieces[0].commands[6].p1[1],610);
  assert.ok(Math.abs(result.pieces[3].commands[2].p1[0]+180)<1e-9);
  const overRotated=structuredClone(design);overRotated.script.operations[0].degrees=361;
  assert.throws(()=>construct(model,overRotated),/Angle/);
  const other=structuredClone(model);other.measurements.back_length=46;
  assert.equal(construct(other,design).resolved.length,700);
  assert.throws(()=>variablesFor(model,{variables:{a:'b',b:'a'}}),/Circular/);
  for(const expr of ['1/0','NaN','1e900','3 +','x.y','abs(2,3)','alert(1)','sqrt(-1)'])
    assert.throws(()=>evaluate(expr));
  const gradeDesign={kind:'skirt',script:{parameters:{length:'waist / 2'}}};
  const results=grade(model,chart,['M','42'],gradeDesign,[],['waist']);
  assert.ok(Math.abs(results[1].resolved.length-results[0].resolved.length-25.4)<1e-8);
  const flare=construct(model,{kind:'skirt',script:{operations:[{kind:'spread',piece:'back',amount:55}]}});
  const hems=flare.pieces.map(p=>edgeLength(edges(p)[3]));
  assert.equal(hems[1]-hems[0],55);
  const laid=nest([{...flare,label:'M',quantity:1}],sampleFabric,{fold:true});
  assert.ok(laid.placements.every(p=>p.fold&&p.x===0));
});

test('jersey sewing guide targets generated edges and adapts to sleeveless T-shirts',()=>{
  const project=block=>({pieces:block.pieces,unit:'cm',studio:{
    design:{kind:'tshirt'},seams:block.seams,markings:block.markings
  }});
  const block=draft(model,'tshirt'),doc=project(block),guide=jerseyTshirtGuide(doc);
  assert.deepEqual(guide.steps.map(step=>step.id),
    ['shoulders','sleeves','sides','neckline','sleeve-hems','body-hem']);
  for(const step of guide.steps)for(const pair of step.joins??[]) {
    const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
    const link=block.seams.find(item=>
      same(item.a,pair.a)&&same(item.b,pair.b)||same(item.a,pair.b)&&same(item.b,pair.a));
    assert.ok(link,`${step.id}: ${pair.a} / ${pair.b}`);
    const report=seamReport(block.pieces,[link])[0];
    assert.ok(report.valid&&!report.flipped,step.id);
  }
  const sleeveless=jerseyTshirtGuide(project(draft(model,'tshirt',{sleeveStyle:'none'})));
  assert.deepEqual(sleeveless.steps.map(step=>step.id),['shoulders','sides','neckline','body-hem']);
  assert.equal(jerseyTshirtGuide({...doc,studio:{...doc.studio,design:{kind:'skirt'}}}),null);
});

test('jumpsuit sewing workflow links each operation and adapts to sleeveless blocks',()=>{
  const project=(kind,block)=>({pieces:block.pieces,unit:'cm',studio:{
    design:{kind},seams:block.seams,markings:block.markings
  }});
  const block=draft(model,'jumpsuit'),doc=project('jumpsuit',block),guide=jumpsuitSewingGuide(doc);
  assert.deepEqual(guide.steps.map(step=>step.id),
    ['prepare','shoulders','sleeves','rises','inseams','sides','waist','finish']);
  assert.equal(guide.setup.length,4);
  for(const step of guide.steps)for(const pair of step.joins??[]) {
    const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
    const link=block.seams.find(item=>
      same(item.a,pair.a)&&same(item.b,pair.b)||same(item.a,pair.b)&&same(item.b,pair.a));
    assert.ok(link,`${step.id}: ${pair.a} / ${pair.b}`);
    assert.ok(seamReport(block.pieces,[link])[0].valid,step.id);
  }
  const sleeveless=jumpsuitSewingGuide(project('jumpsuit',draft(model,'jumpsuit',{sleeveStyle:'none'})));
  assert.deepEqual(sleeveless.steps.map(step=>step.id),
    ['prepare','shoulders','rises','inseams','sides','waist','finish']);
  assert.equal(jumpsuitSewingGuide(project('romper',draft(model,'romper'))).title,'Romper sewing guide');
  assert.equal(jumpsuitSewingGuide({...doc,studio:{...doc.studio,design:{kind:'pants'}}}),null);
});

test('sleep-short and wrap-skirt sewing guides follow their generated seams and marks',()=>{
  for(const [kind,create,stepIds] of [
    ['sleepshorts',sleepShortsSewingGuide,['prepare','rises','inseams','sides','casing','elastic','hems']],
    ['wrapskirt',wrapSkirtSewingGuide,['prepare','sides','band','turn-band','hem']]
  ]) {
    const block=draft(model,kind),doc={pieces:block.pieces,unit:'cm',garment_name:templates[kind],
      studio:{design:{kind},seams:block.seams,markings:block.markings}};
    const guide=create(doc);
    assert.ok(guide);
    assert.deepEqual(guide.steps.map(step=>step.id),stepIds);
    assert.equal(guide.sequential,true);
    for(const step of guide.steps)for(const pair of step.joins??[]) {
      const link=block.seams.find(item=>
        item.a[0]===pair.a[0]&&item.a[1]===pair.a[1]&&item.b[0]===pair.b[0]&&item.b[1]===pair.b[1]||
        item.a[0]===pair.b[0]&&item.a[1]===pair.b[1]&&item.b[0]===pair.a[0]&&item.b[1]===pair.a[1]);
      assert.ok(link,`${kind} ${step.id}: ${pair.a} / ${pair.b}`);
      assert.ok(seamReport(block.pieces,[link])[0].valid,`${kind} ${step.id}`);
    }
    assert.ok(guide.steps.some(step=>step.open?.length));
  }
});

test('Tech Pack assembly steps become a reusable guide for any pattern and preserve illustrations',()=>{
  const steps=[
    {id:'prep',title:'Prepare fabric',note:'Wash and press the fabric.',
      image:'data:image/webp;base64,illustration',url:'https://example.com/tutorial'},
    {id:'sew',title:'Join the panels',note:'Match the notches and sew.'}
  ];
  const doc={pieces:[],unit:'cm',studio:{tech:{steps}}};
  const guide=techPackSewingGuide(doc);
  assert.equal(guide.id,'techpack-assembly-v1');
  assert.equal(guide.sequential,true);
  assert.deepEqual(guide.steps,steps);
  assert.deepEqual(techPackSewingGuide({...doc,pieces:[{id:'other-pattern'}]}),guide,
    'pattern geometry does not change the reusable guide identity');
  assert.notEqual(techPackSewingGuide({...doc,studio:{tech:{steps:[{...steps[0],note:'Updated.'},steps[1]]}}}).signature,
    guide.signature,'editing assembly instructions resets stale completion');
  assert.equal(techPackSewingGuide({...doc,studio:{tech:{steps:[{...steps[0],url:'javascript:alert(1)'},steps[1]]}}})
    .steps[0].url,undefined,'only HTTPS tutorial links are exposed');
  assert.equal(techPackSewingGuide({...doc,studio:{tech:{steps:[steps[0],steps[0]]}}}),null,
    'ambiguous duplicate step identifiers are rejected');
  assert.equal(techPackSewingGuide({...doc,studio:{tech:{steps:[]}}}),null);
  const project=prepareProject(legacyStarterProject());
  project.studio.tech??={};
  project.studio.tech.steps=steps;
  project.studio.tech.customSewingProgress={guide:guide.id,signature:guide.signature,completed:['prep']};
  const reopened=prepareProject(JSON.parse(serializeProject(project)));
  assert.deepEqual(reopened.studio.tech.customSewingProgress,project.studio.tech.customSewingProgress,
    'custom progress survives project save/load without changing legacy sewingProgress');
});

test('prototype checks use trusted pattern POMs and invalidate records when size targets change',()=>{
  const design={kind:'tshirt',options:defaultsFor('tshirt')};
  const generated=construct(model,design),doc={pieces:generated.pieces,unit:'cm',garment_name:'Test shirt',
    studio:{...structuredClone(example),design,markings:generated.markings,seams:generated.seams,
      resolved:generated.resolved,nativeEdits:false}};
  const baseline=prototypeCheckTargets(doc);
  assert.equal(baseline.size,'Made to measure');
  assert.ok(Number.isFinite(baseline.targets.chest??baseline.targets.bust));
  assert.ok(Number.isFinite(baseline.targets.waist));
  assert.ok(Object.values(baseline.targets).every(value=>Number.isFinite(value)&&value>0));
  doc.pieces[0].commands[1].p1[0]+=1;
  assert.notEqual(prototypeCheckTargets(doc).signature,baseline.signature);
});

test('detailed fitting samples more finely without changing the pieces or cutting instances',()=>{
  const {pieces,seams,markings}=draft(model,'tshirt');
  const settings={kind:'tshirt',markings},original=structuredClone(pieces);
  const standard=assemble(pieces,seams,settings);
  const detailed=assemble(pieces,seams,{...settings,meshDetail:'detailed'});
  const count=mesh=>mesh.panels.reduce((total,{source})=>total+source.tris.length,0);
  assert.ok(count(detailed)>count(standard)*1.5);
  assert.ok(detailed.stitches.length>standard.stitches.length);
  assert.deepEqual(detailed.panels.map(({source,mirrored})=>[source.id,mirrored]),
    standard.panels.map(({source,mirrored})=>[source.id,mirrored]));
  assert.deepEqual(pieces,original);
  assert.throws(()=>assemble(pieces,seams,{...settings,meshDetail:'unknown'}),/mesh detail/i);
});

test('one-piece waist notches align across sizes and catch offsets, missing marks and reversed joins',()=>{
  const standard={...chart,unit:'cm',rows:[{label:'A',body:{waist:75}},{label:'B',body:{waist:95}}]};
  for(const kind of ['jumpsuit','romper']) {
    const sizes=grade(model,standard,['A','B'],{kind,options:{cut:'straight'}},[],['waist']);
    const report=block=>notchReport(block.pieces,block.seams,{requireWaist:true});
    for(const size of sizes)assert.deepEqual(report(size).map(r=>r.status),['matched','matched']);
    const block=draft(model,kind),back=block.pieces.find(p=>p.id==='upper-back');
    assert.match(back.cut_instruction,/mirrored/);
    assert.ok(back.seams[5].millimeters>0);
    const frontLink=block.seams.find(s=>s.a[0]==='upper-front'&&s.b[0]==='lower-front');
    frontLink.reverse=true;
    assert.equal(report(block)[0].status,'offset');
    frontLink.reverse=false;
    frontLink.ease=4;
    assert.equal(report(block)[0].status,'ease');
    frontLink.ease=0;
    const lower=block.pieces.find(p=>p.id==='lower-front');
    lower.notches[0].position[0]+=8;
    assert.equal(report(block)[0].status,'offset');
    assert.ok(Math.abs(report(block)[0].deviation-8)<.01);
    lower.notches.length=0;
    assert.equal(report(block)[0].status,'missing');
    block.seams=block.seams.filter(s=>s!==frontLink);
    assert.equal(report(block)[0].status,'unlinked');
  }
});

test('jumpsuit 3D assembly joins mirrored center seams and places the legs below the bodice',()=>{
  const block=draft(model,'jumpsuit');
  const settings={...example.simulation,kind:'jumpsuit',markings:block.markings};
  const mesh=assemble(block.pieces,block.seams,settings);
  for(const [id,edge] of [['upper-back',5],['lower-front',1],['lower-back',1]]) {
    const source=mesh.sources.get(id);
    assert.equal(source.instances.length,2);
    assert.ok(source.edges[edge].neighbors.includes(source.edges[edge]),id);
  }
  const {group}=fit(model,block.pieces,block.seams,sampleFabric,settings);
  try {
    const bodice=new Box3().setFromObject(group.children[0]);
    const leg=new Box3().setFromObject(group.children[6]);
    assert.ok(leg.min.y<bodice.min.y-300);
  } finally {disposeObject(group);}
});

test('pull-on blocks clear the hips and have sewn casings and paired jogger cuffs',()=>{
  const standard={...chart,unit:'cm',rows:[{label:'A',body:{waist:74,hip:96}},{label:'B',body:{waist:90,hip:112}}]};
  for(const kind of ['joggers','gatheredskirt','sleepshorts']) {
    const sizes=grade(model,standard,['A','B'],{kind},[],['waist','hip']);
    for(const size of sizes) {
      const get=id=>size.pieces.find(p=>p.id===id);
      const opening=2*['front','back'].reduce((sum,id)=>sum+edgeLength(edges(get(id))[0]),0);
      assert.ok(opening>size.body.hip*10,`${kind} ${size.label}`);
      const band=get('waistband');
      assert.ok(Math.abs(opening-2*edgeLength(edges(band).slice(0,2).flat()))<.01);
      assert.ok(size.markings.some(m=>m.piece===band.id&&m.kind==='fold'));
      assert.equal(size.seams.filter(s=>s.b[0]===band.id).length,2);
      if(kind==='joggers') {
        assert.equal(get('ankle-cuff').cut_instruction,'Cut 2x');
        assert.equal(size.seams.filter(s=>s.b[0]==='ankle-cuff').length,3);
        assert.equal(get('front').seams[3].millimeters,get('front').seams[2].millimeters);
      }
      if(kind==='sleepshorts')assert.ok(get('front').seams[3].millimeters>get('front').seams[2].millimeters);
      assert.ok(size.report.every(r=>r.valid));
    }
  }
  assert.throws(()=>draft(model,'joggers',{ease:-30}),/fit over the hips/);
});

test('wrap skirt has two overlapping fronts, matched side seams and a waistband with tying ends',()=>{
  const design={kind:'wrapskirt',options:{length:520}};
  const standard={...chart,unit:'cm',rows:[{label:'A',body:{waist:74,hip:96}},{label:'B',body:{waist:90,hip:112}}]};
  for(const size of grade(model,standard,['A','B'],design,[],['waist','hip'])) {
    const [under,back,over,band]=size.pieces;
    const [u,b,o]=[under,back,over].map(p=>edgeLength(edges(p)[0]));
    assert.ok(u+o>b*1.4,'fronts extend past center front');
    for(const p of size.pieces)assert.ok(envelope(p).length>3,p.id);
    assert.deepEqual(size.seams.filter(s=>s.b[0]===band.id).map(s=>s.b[1]),[1,2,3]);
    assert.equal(size.seams.filter(s=>s.b[0]===back.id).length,4);
    const lines=edges(band);
    assert.ok(edgeLength(lines[0])>300&&edgeLength(lines[4])>300);
    assert.ok(size.report.every(r=>Math.abs(r.difference)<.01));
  }
  const block=construct(model,design);
  const layout=nest([{...block,label:'M',quantity:1}],sampleFabric,{rotation:'fixed'});
  assert.equal(layout.placements.length,4);
  const {group}=fit(model,block.pieces,block.seams,sampleFabric,
    {...example.simulation,kind:design.kind,markings:block.markings});
  try {
    assert.equal(group.children.length,4);
    for(const mesh of group.children) {
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    }
  } finally {disposeObject(group);}
});

test('fitting adjustments change overlap and rise without breaking graded seams or assembly notches',()=>{
  const standard={...chart,unit:'cm',rows:[{label:'A',body:{waist:74,hip:96}},{label:'B',body:{waist:90,hip:112}}]};
  const sizes=(kind,options)=>grade(model,standard,['A','B'],{kind,options},[],['waist','hip']);
  const path=(block,id,i)=>edges(block.pieces.find(p=>p.id===id))[i];
  const length=(...args)=>edgeLength(path(...args));
  const overlap=block=>length(block,'wrap-under',0)+length(block,'wrap-over',0)-length(block,'back',0);
  const opening=block=>2*(length(block,'front',0)+length(block,'back',0));
  const close=(a,b)=>assert.ok(Math.abs(a-b)<.02,`${a} != ${b}`);
  const baselineSkirts=sizes('wrapskirt',{}),baselineShorts=sizes('sleepshorts',{});
  function verify(block,notches) {
    assert.ok(block.report.every(r=>r.valid));
    const marks=notchReport(block.pieces,block.seams);
    assert.equal(marks.length,notches);
    assert.ok(marks.every(r=>r.status==='matched'));
    assert.ok(block.pieces.every(p=>envelope(p).length>3));
  }
  for(const delta of [-20,35]) {
    sizes('wrapskirt',{overlapAdjustment:delta}).forEach((skirt,i)=>{
      const base=baselineSkirts[i];
      close(overlap(skirt)-overlap(base),delta);
      assert.deepEqual(skirt.pieces[1].commands.map(c=>c.p1),base.pieces[1].commands.map(c=>c.p1));
      close(length(skirt,'wrap-band',3)-length(base,'wrap-band',3),delta/2);
      verify(skirt,2);
    });
    sizes('sleepshorts',{riseAdjustment:delta}).forEach((shorts,i)=>{
      const base=baselineShorts[i];
      close(opening(shorts),opening(base));
      assert.ok(opening(shorts)>shorts.body.hip*10);
      for(const id of ['front','back']) {
        close(path(shorts,id,2)[0][1]-path(base,id,2)[0][1],delta);
        close(length(shorts,id,2),length(base,id,2));
      }
      verify(shorts,1);
    });
  }
  const fixed=draft(model,'sleepshorts',{length:420,riseAdjustment:35});
  assert.equal(path(fixed,'front',3)[0][1],420);
  assert.throws(()=>draft(model,'wrapskirt',{overlapAdjustment:-500}),/Overlap adjustment/);
  assert.throws(()=>draft(model,'sleepshorts',{riseAdjustment:500}),/Rise adjustment/);
});

test('bib apron has cuttable attachments and marks for pocket, neck strap and waist ties',()=>{
  const {pieces,markings}=draft(model,'apron');
  for(const p of pieces)assert.ok(envelope(p).length>3,p.id);
  const apron=pieces.find(p=>p.id==='apron'),outline=edges(apron);
  assert.deepEqual(apron.notches.map(n=>n.position),[outline[5][0],outline[2][0]]);
  assert.ok(markings.some(m=>m.piece==='strap'&&m.kind==='fold'));
  assert.ok(markings.some(m=>m.piece==='ties'&&m.kind==='fold'));
  assert.ok(apron.seams[3].millimeters>apron.seams[2].millimeters);
  const pocket=pieces.find(p=>p.id==='pocket');
  const placement=markings.find(m=>m.piece==='apron'&&m.points.length===4).points;
  assert.ok(Math.abs(edgeLength(edges(pocket)[0])-edgeLength(placement.slice(1,3)))<.01);
});

test('starter blocks, seam matching, geometry and fold-aware nesting',()=>{
  for(const kind of Object.keys(templates).filter(k=>k!=='custom')) {
    const block=draft(model,kind);
    validatePieces(block.pieces);
    for(const p of block.pieces) assert.ok(Math.abs(area(contour(p)))>0);
    for(const row of seamReport(block.pieces,block.seams))assert.ok(Math.abs(row.difference)<.01,kind);
  }
  for(const kind of ['jumpsuit','romper','pajamas']) {
    const block=draft(model,kind);
    const joins=block.seams.filter(s=>s.a[0].startsWith('upper-')&&s.b[0].startsWith('lower-'));
    assert.deepEqual(joins.map(s=>[s.a,s.b]),[
      [['upper-front',4],['lower-front',0]],
      [['upper-back',4],['lower-back',0]]
    ]);
    assert.ok(seamReport(block.pieces,joins).every(s=>s.valid&&!s.flipped));
    for(const [pieceId,type] of [['upper-front','v'],['lower-front','v'],
      ['upper-back','double'],['lower-back','double']]) {
      assert.ok(block.pieces.find(p=>p.id===pieceId).notches.some(n=>n.type===type));
    }
  }
  const block=draft(model,'skirt');
  assert.ok(seamReport(block.pieces,block.seams).every(s=>s.valid));
  block.pieces[1].commands[3].p1[1]+=50;
  assert.ok(seamReport(block.pieces,block.seams).some(s=>!s.valid));
  const p=block.pieces[0];
  assert.ok(Math.abs(area(envelope(p)))>Math.abs(area(contour(p))));
  const batch=[{...block,label:'42',quantity:2}];
  assert.throws(()=>nest(batch,sampleFabric));
  const layout=nest(batch,sampleFabric,{fold:true});
  assert.equal(layout.placements.length,4);
  assert.ok(layout.waste>=0 && layout.waste<1 && layout.placements.every(p=>p.x===0));
  layout.placements[1].y=0;
  assert.throws(()=>checkLayout(layout));
  const shirt=draft(model,'tshirt');
  const cutBatch=nest([{...shirt,label:'M',quantity:2}],sampleFabric,{fold:true});
  assert.equal(cutBatch.placements.length,8,'Honor fold and 2x mirror instructions for each garment');
  const cutPiece=(id,vertices)=>{
    const item=piece(id,id,[command('M',vertices[0]),...vertices.slice(1).map(q=>command('L',q)),command('Z')]);
    item.seams=item.seams.map(seam=>({...seam,millimeters:0}));
    return item;
  };
  const concave=cutPiece('concave',[[0,0],[100,0],[100,100],[65,100],[65,40],[35,40],[35,100],[0,100]]);
  const filler=cutPiece('filler',[[0,0],[15,0],[15,20],[0,20]]);
  const efficient=nest([{pieces:[concave,filler],label:'nest',quantity:1}],{...sampleFabric,width:150});
  const inNotch=efficient.placements.find(row=>row.id.includes('filler'));
  assert.deepEqual([inNotch.x,inNotch.y],[40,45],
    'Use the actual outline to fill a concave cutout while preserving the 5 mm clearance.');
  const narrowU=piece('narrow-u','Concave U',[
    command('M',[0,0]),command('L',[100,0]),command('L',[100,100]),command('L',[65,100]),
    command('L',[65,40]),command('L',[35,40]),command('L',[35,100]),command('L',[0,100]),command('Z')],15);
  assert.throws(()=>envelope(narrowU),/self-intersection/,
    'Reject seam-allowance offsets that cross inside a narrow concave cutout.');
  assert.throws(()=>nest([{pieces:[narrowU],label:'U',quantity:1}],sampleFabric),
    /self-intersection/,'Do not nest a self-intersecting cutting outline.');
  const repeated=draft(model,'skirt').pieces[0];
  repeated.cut_instruction='Couper 3x';
  assert.equal(nest([{pieces:[repeated],label:'sample',quantity:1}],sampleFabric,{fold:true}).placements.length,3);
  assert.throws(()=>nest([{pieces:[repeated],label:'sample',quantity:167}],sampleFabric,{fold:true}));
});

test('seasonal wardrobe: each design regenerates, grades, nests and exchanges as a real pattern',async()=>{
  let doc=JSON.parse(await readFile(new URL('../../../examples/SeasonalWardrobe.patproj',import.meta.url)));
  const w=doc.studio.workshop;
  validateWorkshop(w,doc.studio.fabrics);
  for(const key of ['weekend','resort','movement','occasion']) {
    const collection=w.collections.find(c=>c.id===`wardrobe-${key}`);
    assert.ok(collection?.board.length,key);
    assert.equal(w.projects.filter(p=>p.collectionId===collection.id).length,key==='occasion'?8:3,key);
  }
  const kinds=new Set();
  for(const record of w.projects) {
    if(w.activeId!==record.id)doc=openProject(doc,record.id);
    const s=doc.studio,body=migrateModel(s.models[0]);
    kinds.add(s.design.kind);
    assert.ok(!body.client&&!body.mesh&&s.catalog.standards[0].status==='estimated');
    const result=construct(body,s.design);
    assert.equal(geometryKey(result),geometryKey(doc),record.name);
    assert.deepEqual(result.seams,s.seams,record.name);
    const grades=gradedRows(doc);
    for(const row of grades)assert.ok(row.report.every(link=>Math.abs(link.difference)<.001),record.name);
    const fabric=s.fabrics.find(f=>f.id===s.fabricId);
    checkLayout(nest(grades.map(row=>({...row,quantity:1})),fabric,{fold:true}));
    assert.equal(printPlan(doc).count,doc.pieces.length);
    for(const imported of [readDxf(exportDxf(doc,'AAMA')),readPlt(exportPlt(doc))])
      assert.deepEqual(imported.pieces.map(p=>p.id),doc.pieces.map(p=>p.id));
  }
  assert.ok([...kinds].every(kind=>Object.hasOwn(templates,kind)));
  const original=w.activeId,copy=addExamples(doc,structuredClone(doc),original);
  validateWorkshop(w,copy.studio.fabrics);
  assert.notEqual(w.activeId,original);
  assert.notEqual(copy.studio.fabricId,doc.studio.fabricId);
  assert.deepEqual(openProject(copy,original).pieces,doc.pieces);
});

test('a measured head drives crown size, and the folded band matches four panels across both languages',()=>{
  const body={...model,measurements:{...model.measurements,head:60}};
  const block=draft(body,'beanie',{ease:-20});
  assert.equal(measurePiece(block.pieces[0],'mm').width,145);
  assert.equal(measurePiece(block.pieces[1],'mm').width,580);
  try {
    setLocale('fr-FR');
    const skirt=draft(body,'skirt'),jeans=draft(body,'jeans');
    setLocale('en-US');
    assert.throws(()=>nest([{...skirt,label:'X',quantity:1}],sampleFabric),/enable cutting on the fold/);
    const layout=nest([{...jeans,label:'Y',quantity:1}],sampleFabric,{fold:true});
    assert.equal(layout.placements.length,8);
  } finally {setLocale('en-US');}
});

test('graded sleeve heads match armholes, inseams follow the requested length and removed edges are rejected',()=>{
  const standard={...chart,unit:'cm',rows:[{label:'A',body:{waist:75,upper_arm:27,bust:84}},
    {label:'B',body:{waist:95,upper_arm:37,bust:113}}]};
  for(const row of grade(model,standard,['A','B'],{kind:'shirt',options:{cuff:'band'}},[],['waist','upper_arm','bust'])) {
    for(const link of row.report)assert.ok(Math.abs(link.difference)<.01);
    assert.equal(measurePiece(row.pieces[2],'mm').width,row.finished.upper_arm);
  }
  const trousers=draft(model,'pants');
  for(const p of trousers.pieces)assert.ok(Math.abs(edgeLength(edges(p,.001)[2])-760)<.01);
  const shirt=draft(model,'shirt');
  assert.throws(()=>construct(model,{kind:'shirt',options:{sleeveStyle:'none'},seams:shirt.seams}),/sleeve-pair/);
  assert.throws(()=>draft(model,'tshirt',{armhole:40}),/Armhole/);
});

test('regeneration keeps formulas and recalculates a single notch from the new margin and width',()=>{
  const design={kind:'skirt',script:{parameters:{length:'back_length * 1.6'},variables:{depth:'8'}}};
  const {pieces,markings}=construct(model,design),p=pieces[0];
  const spec={shape:'v',edge:0,width:6,depth:'min(seam / 3, depth)',offset:'edge / 2',angle:0};
  const next=[...markings,{piece:p.id,kind:'notch',spec,points:notchPoints(p,spec,variablesFor(model,design.script))}];
  assert.ok(retainFinishes(design,p,p,markings,next));
  const edited=structuredClone(p);edited.seams[0].millimeters=24;
  assert.ok(retainFinishes(design,p,edited,next,next));
  for(const waist of [80,100,80]) {
    const result=construct({...model,measurements:{...model.measurements,waist}},design);
    assert.equal(result.resolved.length,640);
    assert.deepEqual(result.markings.filter(m=>m.spec).map(m=>m.points[1]),[[(waist*10+40)/8,8]]);
  }
});

test('native finish edits migrate legacy geometry and retain recipes; changed topology detaches indexed data',()=>{
  const design={kind:'skirt',options:{},script:{parameters:{length:'back_length * 1.6'}}};
  const {pieces,markings,seams,resolved}=construct(model,design);
  const s={...structuredClone(example),design,markings,seams,resolved,layout:{length:800},layouts:[{}],
    rules:[{piece:'front',index:2,label:'42',dx:3,dy:0},{piece:'back',index:1,label:'42',dx:4,dy:0}]};
  const doc={pieces,studio:s,ease:'standard'};
  s.geometry=JSON.stringify(pieces.map(p=>[p.id,p.commands.map(c=>[c.type,c.p1,c.p2,c.p3]),
    p.seams.map(x=>x.millimeters),p.grain_start,p.grain_end,p.notches.map(n=>[n.type,n.position])]));
  pieces[0].position[0]+=200;
  reconcileNative(doc);
  assert.equal(s.layout.length,800);
  assert.equal(s.geometry,geometryKey(doc));
  const p=pieces[0];
  p.seams[0].corner='prong';p.grain_ways=4;p.cut_instruction='Couper 2x';
  p.notches.push({type:'t',position:[40,0],label:'A'});
  reconcileNative(doc);
  assert.equal(s.layout,null);assert.deepEqual(s.layouts,[]);
  p.notches[0].label='B';
  reconcileNative(doc);
  const next=construct(model,s.design).pieces[0];
  assert.equal(next.seams[0].corner,'prong');assert.equal(next.grain_ways,4);
  assert.equal(next.cut_instruction,'Couper 2x');assert.deepEqual(next.notches,p.notches);
  assert.equal(s.design.script.parameters.length,'back_length * 1.6');
  s.markings.push({piece:'front',kind:'notch',spec:{edge:2},points:[[10,20],[15,18]]});
  p.commands.splice(1,0,command('L',[20,0]));p.seams.unshift({...p.seams[0]});
  reconcileNative(doc);
  assert.equal(s.design.kind,'custom');
  assert.deepEqual(s.seams,[]);assert.deepEqual(s.rules.map(r=>r.piece),['back']);
  assert.equal(s.markings.at(-1).spec,undefined);
  assert.equal(construct(model,s.design).pieces[0].commands.length,p.commands.length);
});

test('cut layout broad-phase preserves diagonal clearance and polygon containment',()=>{
  const lower=[[0,0],[20,0],[0,20]],upper=[[20,20],[20,0],[0,20]];
  const placement=(id,cut,x=0,y=0)=>({id,cut,x,y,w:20,h:20,area:200});
  const a=placement('a',lower),b=placement('b',upper,4,4);
  const layout={width:60,spacing:5,placements:[a,b]};
  assert.doesNotThrow(()=>checkLayout(layout));
  assert.throws(()=>checkLayout({...layout,spacing:6}),/Overlap or insufficient spacing/);
  const contained={...placement('inside',[[1,1],[3,1],[1,3]]),w:2,h:2,area:2};
  assert.throws(()=>checkLayout({...layout,spacing:0,placements:[a,contained]}),/Overlap or insufficient spacing/);
});

test('cut layouts trim selvages, avoid defect zones and retain restrictions in full-scale print data',()=>{
  const panel=piece('panel','Panel',[command('M'),command('L',[40,0]),command('L',[40,40]),
    command('L',[0,40]),command('Z')]);
  const fabric={...sampleFabric,width:150,shrinkWeft:0};
  const layout=nest([{pieces:[panel],label:'M',quantity:1}],fabric,{spacing:5,
    edgeTrim:{left:10,right:20},obstacles:[{id:'hole',name:'Hole',x:0,y:0,width:45,height:45}]});
  assert.equal(layout.width,150);
  assert.equal(layout.usableWidth,120);
  assert.equal(layout.trimLeft,10);
  assert.equal(layout.trimRight,20);
  assert.equal(layout.obstacles[0].x,10);
  assert.ok(layout.placements[0].x>=60||layout.placements[0].y>=50);
  assert.doesNotThrow(()=>checkLayout(layout));
  const print=printLayoutPlan({garment_name:'Panel',pieces:[],studio:{markings:[]}},layout);
  assert.deepEqual(print.cuttingLayout,{width:150,length:layout.length,trimLeft:10,trimRight:20,
    obstacles:layout.obstacles});
  const project=prepareProject(legacyStarterProject());
  project.studio.cutConstraints={edgeTrim:{left:10,right:20},obstacles:[
    {id:'hole',name:'Hole',x:0,y:0,width:45,height:45}
  ]};
  const saved=serializeProject(project);
  assert.deepEqual(prepareProject(JSON.parse(saved)).studio.cutConstraints,project.studio.cutConstraints);
  project.studio.cutConstraints.obstacles[0].width=0;
  assert.throws(()=>serializeProject(project),/Invalid fabric defect/);
  assert.throws(()=>nest([{pieces:[panel],label:'M',quantity:1}],fabric,
    {edgeTrim:{left:100,right:60}}),/no usable fabric/);
  assert.throws(()=>nest([{pieces:[panel],label:'M',quantity:1}],fabric,
    {edgeTrim:{left:10,right:20},obstacles:[{id:'bad',name:'Bad',x:115,y:0,width:10,height:10}]}),
  /Invalid fabric defect/);
});

test('plaid matching uses pattern anchors and preserves locked jobs on re-optimization',()=>{
  const base=draft(model,'tshirt'),fabric={...sampleFabric,repeatX:25,repeatY:40};
  const piece=base.pieces[2];
  const batch=[{label:'1',quantity:2,pieces:[piece],markings:[{piece:piece.id,kind:'match',points:[[30,50],[31,51]]}]}];
  const plan=nest(batch,fabric,{matching:'plaid',rotation:'step'});
  for(const p of plan.placements) {
    assert.ok(Math.abs((p.x+p.anchor[0])/25-Math.round((p.x+p.anchor[0])/25))<.0001);
    assert.ok(Math.abs((p.y+p.anchor[1])/40-Math.round((p.y+p.anchor[1])/40))<.0001);
    assert.ok([0,180].includes(p.angle));
  }
  const fixed=plan.placements.at(-1);
  fixed.y+=80;
  const rerun=nest(batch,fabric,{matching:'plaid',rotation:'step',locked:[fixed]});
  const copy=rerun.placements.find(p=>p.locked);
  assert.equal(copy.y,fixed.y);copy.y+=1;
  assert.throws(()=>checkLayout(rerun),/pattern repeat/);
  assert.throws(()=>nest(batch,sampleFabric,{matching:'stripes'}),/repeat/);
});

test('arc accuracy, constraints, intersections and independent grading rules',()=>{
  const quarter=arc([100,0],[0,0],90);
  const path={commands:[{type:'M',p1:[100,0]},...quarter,{type:'Z'}]};
  const length=edges(path,.001).slice(0,-1).reduce((s,e)=>s+edgeLength(e),0);
  assert.ok(Math.abs(length-50*Math.PI)<.002);
  assert.ok(intersects([0,0],[20,20],[0,15],[20,0]));
  const p=draft(model,'skirt').pieces[0];
  constrain(p,[{from:0,to:1,kind:'distance',value:300}]);
  assert.equal(p.commands[1].p1[0],300);
  const sizes=grade(model,chart,['M','42','4XL'],{kind:'skirt'},
    [{label:'42',piece:'front',index:1,dx:8,dy:0}],['waist']);
  assert.ok(Math.abs(sizes[1].pieces[0].commands[1].p1[0]-(32*25.4+40)/4-8)<1e-7);
  assert.equal(sizes[0].pieces[0].commands[3].p1[0],sizes[2].pieces[0].commands[3].p1[0]);
});

test('graded POM distinguishes body and target, converts area and scales labels independently',()=>{
  const p=piece('rect','Rectangle',[command('M'),command('L',[25.4,0]),command('L',[25.4,50.8]),command('L',[0,50.8]),command('Z')]);
  const doc={ease:'standard',pieces:[p],studio:{...example,catalog:{standards:[chart]},
    grade:{chart:chart.id,version:'1',labels:['M','42'],dims:['waist']},
    rules:[{piece:p.id,mark:0,label:'42',dx:10,dy:0,scale:2}],
    markings:[{kind:'label',piece:p.id,text:'T {size}',points:[[0,0],[0,5]]}]}};
  assert.ok(Math.abs(measurePiece(p,'in').area-2)<1e-10);
  const rows=gradedRows(doc);
  assert.equal(rows[0].markings[0].text,'T M');
  assert.deepEqual(rows[1].markings[0].points,[[10,0],[10,10]]);
  const table=pomTable(rows,'cm',true);
  assert.deepEqual(table.find(row=>row[0]==='Body · Waist (cm)').slice(1),[76.2,81.28]);
  assert.deepEqual(table.find(row=>row[0]==='Target · Waist (cm)').slice(1),[80.2,85.28]);
});

test('custom POM segments use stable anchors for every graded size and omit stale anchors',()=>{
  const p=piece('rect','Rectangle',[command('M'),command('L',[100,0]),
    command('L',[100,50]),command('L',[0,50]),command('Z')]);
  validatePieces([p]);
  const definition={id:'width',name:'Top edge',piece:p.id,
    startNodeId:p.commands[0].nodeId,endNodeId:p.commands[1].nodeId};
  const doc={ease:'standard',pieces:[p],studio:{...example,catalog:{standards:[chart]},
    grade:{chart:chart.id,version:'1',labels:['M','42'],dims:['waist']},rules:[],markings:[],
    customMeasures:[definition]}};
  const rows=gradedRows(doc);
  assert.equal(rows.length,2);
  assert.deepEqual(rows.map(row=>row.customPOM[0].value),[100,100]);
  assert.deepEqual(pomTable(rows,'cm').find(row=>row[0]==='Custom · Top edge (cm)'),[
    'Custom · Top edge (cm)',10,10
  ]);
  assert.ok(csv(pomTable(rows,'cm',true)).includes('"Custom · Top edge (cm)","10","10"'));
  const stale={...definition,endNodeId:'removed-node'};
  assert.equal(customMeasureSegment(p,stale),-1);
  const staleRows=gradedRows({...doc,studio:{...doc.studio,customMeasures:[stale]}});
  assert.ok(staleRows.every(row=>row.customPOM[0].value===undefined));
  assert.ok(!pomTable(staleRows,'cm').some(row=>row[0]==='Custom · Top edge (cm)'));
  const persisted=prepareProject(legacyStarterProject()),anchor={
    id:'waist-test',name:'Waist seam',piece:persisted.pieces[0].id,startNodeId:'old-start',endNodeId:'old-end'
  };
  persisted.studio.customMeasures=[anchor];
  assert.deepEqual(prepareProject(JSON.parse(serializeProject(persisted))).studio.customMeasures,[anchor]);
  assert.throws(()=>prepareProject({...persisted,studio:{...persisted.studio,
    customMeasures:[{...anchor,endNodeId:undefined}]}}),/Invalid custom measurement anchor/);
});

test('garment measurements refuse to guess from unrelated or edited piece topology',()=>{
  const triangle=id=>piece(id,id,[command('M',[0,0]),command('L',[100,0]),command('L',[50,100]),command('Z')]);
  const front=triangle('front'),back=triangle('back');
  front.cut_instruction=back.cut_instruction='Cut 2x mirrored';
  assert.deepEqual(garmentMeasures({kind:'pants',pieces:[front,back]}),{},
    'Pieces named front and back are not enough to infer trouser measurements.');
  const unrelated=piece('front','Unrelated six-edge shape',[
    command('M',[0,0]),command('L',[100,0]),command('L',[120,40]),command('L',[80,100]),
    command('L',[20,100]),command('L',[-20,40]),command('Z')
  ]);
  unrelated.cut_instruction='Cut 2x mirrored';
  assert.deepEqual(garmentMeasures({kind:'pants',pieces:[unrelated,unrelated]}),{},
    'Matching edge counts and cut instructions do not establish measurement landmarks.');
  const trouser=draft(model,'pants');
  assert.equal(garmentMeasures({kind:'pants',pieces:trouser.pieces,markings:trouser.markings}).inseam,undefined);
  assert.ok(Number.isFinite(garmentMeasures({...trouser,kind:'pants',pomTrusted:true}).inseam));
  trouser.pieces[0].commands.pop();
  assert.deepEqual(garmentMeasures({...trouser,kind:'pants',pomTrusted:true}),{},
    'A replaced boundary invalidates topology-derived points of measure.');
});

test('base POM is available only while the generated construction still matches the live pattern',()=>{
  const design={kind:'pants',options:{ease:40,seam:15,hem:30,length:0,sleeve:0,neckline:0,armhole:0}};
  const generated=construct(model,design),doc={pieces:generated.pieces,studio:{
    ...structuredClone(example),design,markings:generated.markings,resolved:generated.resolved,nativeEdits:false
  }};
  assert.equal(baseSizeRow(doc).pomTrusted,true);
  assert.ok(pomTable([baseSizeRow(doc)],'mm').some(([name])=>name==='Pattern · Inseam (mm)'));
  doc.pieces[0].commands[1].p1[0]+=1;
  assert.equal(baseSizeRow(doc).pomTrusted,false);
  assert.ok(!pomTable([baseSizeRow(doc)],'mm').some(([name])=>name==='Pattern · Inseam (mm)'));
});

test('seam suggestion, drape projection back to 2D, independent colorways and USDZ scene',async()=>{
  const {pieces,markings}=draft(model,'skirt');
  const seams=autoSew(pieces,[],markings,.1);
  assert.ok(seams.length>=2);
  assert.ok(seamReport(pieces,seams).every(r=>r.valid&&!r.flipped));
  assert.ok(seamReport(pieces,seams.map(s=>({...s,reverse:!s.reverse}))).some(r=>r.flipped));
  const studio={fabrics:[sampleFabric],fabricId:'sample',variants:[{id:'v',trim:'#338877'}],variantId:'v'};
  assert.equal(appearance(studio).color,sampleFabric.color);
  studio.variants[0].color='#441122';assert.notEqual(appearance(studio).color,sampleFabric.color);
  const result=fit(model,pieces,seams,appearance(studio),{...example.simulation,map:'tension',threadColor:'#a85b32',
    markings:[...markings,{piece:'front',kind:'zip',points:[[30,45],[32,150]]},
      {piece:'front',kind:'stitch',points:[[30,45],[32,150]]}]});
  const mesh=result.group.children[0],pos=mesh.geometry.attributes.position,uv=mesh.geometry.attributes.uv;
  assert.equal(result.missing,0);assert.ok(mesh.children.length>0);
  const colors=mesh.children.map(child=>child.material.color.getHexString());
  assert.ok(colors.includes('338877'),'the zipper keeps its trim color');
  assert.ok(colors.includes('a85b32'),'topstitching uses the selected thread color');
  const seamPreviews=result.group.children.flatMap(panel=>panel.children.filter(child=>child.name==='seam-thread-preview'));
  assert.ok(seamPreviews.length);
  assert.ok(seamPreviews.every(line=>line.material.color.getHexString()==='a85b32'&&!line.visible));
  result.showMap('fabric');
  assert.ok(seamPreviews.every(line=>line.visible&&line.geometry.attributes.position.count>=2));
  const q=patternPoint({object:mesh,uv:{x:uv.getX(1),y:uv.getY(1)}});
  const world=surfacePoint(mesh,q);
  assert.ok(Math.hypot(world.x-pos.getX(1),world.y-pos.getY(1),world.z-pos.getZ(1))<.01);
  const contents=unzipSync(await exportMesh(result.group,'usdz'));
  assert.match(strFromU8(contents['model.usda']),/front/);
  assert.throws(()=>fit(model,pieces,seams,sampleFabric,{...example.simulation,solver:'provider'}),/not installed/);
});

test('DXF block subsets and HP-GL preserve sheet placement, grain, stitching dimensions and cut outlines',()=>{
  const block=draft(model,'skirt');
  block.pieces[0].position=[350,150];block.pieces[1].position=[880,120];
  block.pieces[0].notches.push({position:[0,100],type:'v',label:'Match'});
  const doc={garment_name:'Jupe',pieces:block.pieces,studio:{...example,markings:block.markings,watermark:'Atelier'}};
  for(const profile of ['DXF','AAMA','ASTM']) {
    const source=exportDxf(doc,profile);
    const data=readDxf(source);
    assert.equal(data.watermark,'Atelier');
    assert.equal(data.pieces[0].id,'front');
    assert.deepEqual(data.pieces[0].position,[350,150]);
    assert.deepEqual(data.pieces[0].grain_end,block.pieces[0].grain_end);
    assert.equal(data.pieces[0].notches[0].position[1],100);
    assert.ok(Math.abs(measurePiece(data.pieces[1],'mm').height-measurePiece(block.pieces[1],'mm').height)<.01);
    assert.equal(data.markings.filter(m=>m.boundary).length,2);
    assert.throws(()=>readDxf(source.replace('$INSUNITS','$UNKNOWN')),/DXF units/);
  }
  const plt=exportPlt(doc),imported=readPlt(plt);
  assert.equal(imported.pieces.length,2);
  assert.ok(Math.abs(measurePiece(imported.pieces[0],'mm').width-measurePiece(block.pieces[0],'mm').width)<.03);
  assert.throws(()=>readPlt('IN;PU0,0;PR10,20;'),/Unsupported/);
  assert.throws(()=>exportPlt(doc,{width:609.6}),/exceeds plotter width/);
});

function exchangeSample() {
  const p=piece('cut-A','Côté',[command('M'),command('L',[100,0]),command('L',[100,115]),command('L',[0,115]),command('Z')]);
  p.position=[80,90];p.grain_end=[0,60];p.grain_ways=4;
  p.notches=[{type:'t',label:'A',position:[0,15]},{type:'double',label:'B',position:[0,45]},
    {type:'v',label:'C',position:[0,75]}];
  return {garment_name:'Été',pieces:[p],layers:[{id:'fabric',name:'Tissu',visible:true,color:'#1e293b'}],
    studio:{patternSize:applyRow(model,chart,'42').designation,watermark:'Atelier',
      models:[{client:{notes:'Private'}}],markings:[
        {piece:p.id,kind:'pleat',points:[[5,4],[15,40]]},
        {piece:p.id,kind:'label',text:'Été · côté',points:[[5,12],[5,6]]},
        {piece:p.id,kind:'notch',points:[[2,0],[5,4],[8,0]]}]}};
}

test('an unlabelled cut keeps its own boundary and never acquires the client’s body or size',()=>{
  const data=readDxf(exportDxf(exchangeSample()));
  const doc={...data,ease:'standard',studio:{...example,models:[applyRow(model,chart,'M')],patternSize:null,
    catalog:{standards:[chart]},markings:data.markings,grade:{chart:chart.id,labels:['42'],dims:['waist']},
    rules:[{label:'42',piece:'cut-A',index:1,dx:4,dy:0}]}};
  assert.equal(readPlt(exportPlt(doc)).designation,null);
  const table=pomTable([baseSizeRow(doc)],'mm');
  assert.equal(table[0][1],'Size not specified');
  assert.ok(!table.some(([name])=>name.startsWith('Body')));
  assert.deepEqual(table.find(([name])=>name.includes('Width')),['Côté · Width (mm)',100]);
  assert.throws(()=>gradedRows(doc),/imported cutting/);
});

test('industrial adapters receive evaluated markings and must return a complete DXF',async t=>{
  const doc=exchangeSample(),source=exportDxf(doc);
  doc.studio.markings.at(-1).spec={depth:'privateDepth'};
  t.after(registerProvider('industrialExport',payload=>{
    assert.doesNotMatch(JSON.stringify(payload),/privateDepth|Private/);
    payload.pieces[0].name='Modified';
    return source;
  }));
  assert.equal(await exportDxf(doc,'ASTM'),source);
  assert.equal(doc.pieces[0].name,'Côté');
  t.after(registerProvider('industrialExport',async()=>undefined));
  await assert.rejects(exportDxf(doc,'AAMA'),/Incomplete DXF/);
});

test('two DXF and PLT exchanges preserve custom layers, lettering, notch types and four-way grain without duplicate strokes',()=>{
  const original=exchangeSample();
  for(const [write,read] of [[doc=>exportDxf(doc,'AAMA',{...layers,grain:'72'}),readDxf],[exportPlt,readPlt]]) {
    let doc=original;
    for(let pass=0;pass<2;pass++) {
      const source=write(doc);
      assert.doesNotMatch(decodeURIComponent(source.replaceAll(/\r?\n999\r?\nPSMETA |";\r?\nCO"PSMETA /g,'')),/Private/);
      const data=read(source.replaceAll('\n','\r\n')),p=data.pieces[0];
      assert.equal(p.id,'cut-A');assert.equal(p.name,'Côté');
      assert.deepEqual(p.notches,original.pieces[0].notches);
      assert.equal(p.grain_ways,4);assert.deepEqual(p.grain_end,[0,60]);
      assert.deepEqual(p.position,[80,90]);
      assert.deepEqual(data.layers,original.layers);
      assert.deepEqual(data.designation,original.studio.patternSize);
      assert.deepEqual(data.markings.map(m=>m.kind).sort(),['cut','label','notch','pleat']);
      assert.equal(data.markings.find(m=>m.kind==='label').text,'Été · côté');
      const cut=data.markings.find(m=>m.boundary);
      assert.deepEqual(cut.points,[[-15,-15],[115,-15],[115,130],[-15,130],[-15,-15]]);
      assert.equal(measurePiece(p,'mm').height,115);
      doc={...data,studio:{markings:data.markings,patternSize:data.designation,watermark:data.watermark}};
    }
  }
  const plain=exportPlt(original,{metadata:false});
  assert.doesNotMatch(plain,/PSMETA/);
  const legacy=readPlt(plain);
  assert.match(legacy.warnings.join(' '),/cannot be recovered/);
  assert.equal(measurePiece(legacy.pieces[0],'mm').width,100);
  assert.ok(!readPlt(exportPlt(original,{labels:false})).markings.some(m=>m.kind==='label'));
  original.studio.markings.push({piece:'cut-A',kind:'button',points:[[11,12],[11.01,12]]});
  const button=readPlt(exportPlt(original)).markings.find(m=>m.kind==='button');
  assert.deepEqual(button.points[0],[11,12]);assert.ok(button.points.length>2);
});

test('DXF uses physical INSERT transformations and units; malformed, open and unsupported paths do not pass silently',()=>{
  const doc=exchangeSample(),source=exportDxf(doc,'ASTM');
  const transformed=source.replace('10\n80\n20\n-90','10\n80\n20\n-90\n50\n90\n41\n2\n42\n3')
    .replace('$INSUNITS\n70\n4','$INSUNITS\n70\n1');
  const data=readDxf(transformed),p=data.pieces[0];
  assert.equal(data.sourceUnit,'in');assert.equal(data.profile,'ASTM');
  assert.deepEqual(p.position,[80*25.4,90*25.4]);
  assert.ok(Math.abs(p.commands[1].p1[1]+200*25.4)<1e-9);
  assert.ok(Math.abs(p.grain_end[0]-180*25.4)<1e-9);
  assert.ok(Math.abs(p.notches[0].position[0]-45*25.4)<1e-9);
  assert.throws(()=>exportDxf(doc,'AAMA',{...layers,grain:layers.fold}),/layer mapping/);
  assert.throws(()=>readDxf(source.replace('P1\n10\n80','MISSING\n10\n80')),/Missing or nested block/);
  assert.throws(()=>readDxf(source.replace('0\nVERTEX','30\n2\n0\nVERTEX')),/3D/);
  assert.throws(()=>readDxf(source.replace('0\nVERTEX','0\nVERTEX\n30\n2')),/3D/);
  assert.throws(()=>readDxf(source.replace('0\nVERTEX','0\nVERTEX\n42\n1')),/DXF arc/);
  assert.throws(()=>readDxf(source.replace('10\n-15','10\n-15x')),/DXF number/);
  assert.throws(()=>readDxf(source.replace('0\nVERTEX','VERTEX')),/Incomplete/);
  assert.throws(()=>readDxf(source.replace('0\nSEQEND','0\nLINE')),/SEQEND/);
  assert.throws(()=>readDxf(source.replace('70\n1\n0\nVERTEX','70\n0\n0\nVERTEX')),/Open DXF/);
  assert.throws(()=>readPlt('IN;PU0,0;PD400,0,400,400;PU;'),/Open PLT/);
  assert.throws(()=>readPlt('IN;PU0,,0;'),/coordinates/);
  assert.throws(()=>readPlt(exportPlt(doc).replace('SP5;','SP4;')),/pen/);
});

test('mesh perimeter, live dimensions, static OBJ and estimated drape',async()=>{
  const body=mannequinMesh(model), ring=body.children[0].geometry.getAttribute('position');
  let sum=0;
  for(let i=0;i<32;i++) {
    const a=64+i,b=64+(i+1)%32;
    sum+=Math.hypot(ring.getX(a)-ring.getX(b),ring.getZ(a)-ring.getZ(b));
  }
  assert.ok(Math.abs(sum-800)<.001);
  const next=applyRow(model,chart,'M');
  assert.notEqual(mannequinMesh(next).children[0].geometry.attributes.position.getX(64),ring.getX(64));
  assert.notEqual(draft(next,'skirt').pieces[0].commands[1].p1[0],draft(model,'skirt').pieces[0].commands[1].p1[0]);
  const data=await importMesh('test.obj',new TextEncoder().encode('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n').buffer,10);
  assert.match(await exportMesh(staticMesh(data),'obj'),/f 1/);
  const {pieces,seams}=draft(model,'tshirt');
  const result=fit(model,pieces,seams,sampleFabric,example.simulation);
  assert.deepEqual(result.group.children.map(mesh=>mesh.userData.pieceId),
    ['front','front','back','back','sleeve-pair','sleeve-pair']);
  assert.ok(result.group.children.slice(0,4).every(mesh=>mesh.userData.fold));
  disposeObject(result.group);
  assert.throws(()=>fit({...model,mesh:data},pieces,seams,sampleFabric,example.simulation));
});

test('folds, mirrored sleeves, armholes and 3D markings retain the original flat coordinates',()=>{
  let block;
  try {setLocale('fr-FR');block=draft(model,'tshirt');}finally {setLocale('en-US');}
  const before=structuredClone(block);
  const settings={...example.simulation,kind:'tshirt',markings:block.markings};
  const {group,showMap}=fit(model,block.pieces,block.seams,sampleFabric,settings);
  const [front,mirror,,,right,left]=group.children;
  assert.ok(new Box3().setFromObject(front).max.x>170&&new Box3().setFromObject(mirror).min.x< -170);
  assert.ok(new Box3().setFromObject(right).min.x>120&&new Box3().setFromObject(left).max.x< -120);
  for(const y of [100,275,500])
    assert.ok(surfacePoint(front,[0,y]).distanceTo(surfacePoint(mirror,[0,y]))<.01);
  const pt=[60,160],hit=surfacePoint(left,pt);
  assert.ok(hit.x<0&&surfacePoint(right,pt).x>0);
  assert.deepEqual(patternPoint({object:left,uv:{x:pt[0]/200,y:-pt[1]/200}}),pt);
  const positions=left.geometry.attributes.position.array.slice(),colors=left.geometry.attributes.color.array.slice();
  showMap('strain');assert.notDeepEqual(left.geometry.attributes.color.array,colors);
  showMap('fabric');assert.deepEqual(left.geometry.attributes.color.array,colors);
  assert.deepEqual(left.geometry.attributes.position.array,positions);
  assert.deepEqual(block,before);
  disposeObject(group);
  assert.throws(()=>fit(model,block.pieces,block.seams,sampleFabric,{...settings,placement:{front:[0,NaN,0]}}),/position/);
});

test('reversed seams join every sample along a straight and curved edge, not just the corners',()=>{
  const a=piece('a','A',[command('M'),command('L',[200,0]),command('L',[200,300]),command('L',[0,300]),command('Z')]);
  const b=piece('b','B',[command('M'),command('L',[200,0]),command('L',[200,300]),
    command('L',[0,300]),command('Q',[-26,150],[0,0]),command('Z')]);
  const result=fit(model,[a,b],[{a:['a',1],b:['b',3],reverse:true}],sampleFabric,example.simulation);
  const edge=(mesh,test)=>{
    const points=[],{position,uv}=mesh.geometry.attributes;
    for(let i=0;i<mesh.userData.perimeter;i++)if(test(uv.getX(i)))points.push(new Vector3().fromBufferAttribute(position,i));
    return points;
  };
  const left=edge(result.group.children[0],x=>x===1),right=edge(result.group.children[1],x=>x<=0);
  assert.ok(left.length>12);assert.equal(left.length,right.length);
  assert.deepEqual(left,[right[0],...right.slice(1).reverse()]);
  disposeObject(result.group);
});

test('legacy block seams are updated without replacing an explicitly edited seam map',()=>{
  const block=draft(model,'jeans');
  const band=block.seams.filter(s=>s.b[0]==='waistband');
  assert.deepEqual(band.map(s=>s.reverse),[true,false]);
  for(const row of band)row.reverse=!row.reverse;
  restoreBlockSeams({...block,design:{kind:'jeans',seams:block.seams}});
  assert.deepEqual(band.map(s=>s.reverse),[false,true]);
  restoreBlockSeams({...block,design:{kind:'jeans'}});
  assert.deepEqual(band.map(s=>s.reverse),[true,false]);
  const briefs=draft(model,'underwear');
  assert.deepEqual(briefs.seams.map(s=>s.a[1]),[5,2]);
});

test('the seasonal wardrobe covers both legs, posed arms and measured head without runaway cloth',async()=>{
  let doc=JSON.parse(await readFile(new URL('../../../examples/SeasonalWardrobe.patproj',import.meta.url)));
  for(const record of doc.studio.workshop.projects) {
    if(record.id!==doc.studio.workshop.activeId)doc=openProject(doc,record.id);
    const s=doc.studio,body=migrateModel(s.models[0]),proxy=skeleton(body),fabric=s.fabrics.find(f=>f.id===s.fabricId);
    const settings={...s.simulation,kind:s.design.kind,markings:s.markings};
    const result=fit(body,doc.pieces,s.seams,fabric,settings);
    const panels=result.group.children;
    assert.ok(Number.isInteger(result.selfContacts)&&result.selfContacts>=0,record.name);
    const bounds=mesh=>new Box3().setFromObject(mesh);
    let peak=0;
    for(const mesh of panels) {
      const {index,attributes:{position,uv}}=mesh.geometry;
      const [rx,ry]=mesh.userData.repeat;
      const v=i=>new Vector3().fromBufferAttribute(position,i);
      for(let i=0;i<position.count;i++) {
        assert.ok(v(i).toArray().every(Number.isFinite),record.name);
        assert.ok(bodyContact(proxy,v(i),0)<.01,record.name);
      }
      for(let i=0;i<index.count;i+=3) {
        const tri=[index.getX(i),index.getX(i+1),index.getX(i+2)];
        for(const [k,a] of tri.entries()) {
          const b=tri[(k+1)%3];
          const mm=Math.hypot((uv.getX(a)-uv.getX(b))*rx,(uv.getY(a)-uv.getY(b))*ry);
          peak=Math.max(peak,v(a).distanceTo(v(b))/mm-1);
        }
      }
    }
    assert.ok(Math.abs(peak-result.peak)<.0001,record.name);
    assert.ok(peak<1.5,record.name);
    if(['pants','jeans','leggings','shorts'].includes(settings.kind)) {
      const [a,b]=panels;
      assert.ok(bounds(a).getCenter(new Vector3()).x>60&&bounds(b).getCenter(new Vector3()).x< -60);
      assert.ok(bounds(a).min.y<proxy.m.inseam-100);
    }
    if(settings.kind==='beanie') {
      const crowns=panels.filter(p=>p.name==='crown');
      assert.equal(crowns.length,4);assert.equal(panels.length,5);
      assert.equal(new Set(crowns.map(mesh=>{
        const {x,z}=bounds(mesh).getCenter(new Vector3());
        return `${Math.sign(x)},${Math.sign(z)}`;
      })).size,4);
      assert.ok(bounds(result.group).max.y>proxy.m.height&&result.contacts>0);
      const small=fit({...body,measurements:{...body.measurements,head:46}},doc.pieces,s.seams,fabric,settings);
      assert.ok(small.contacts<result.contacts);
      disposeObject(small.group);
    }
    if(settings.kind==='scarf')assert.equal(panels.length,2);
    disposeObject(result.group);
  }
});

test('mannequin and cloth adapters receive measurements but cannot mutate the profile or receive client records',t=>{
  const client={...model,client:{notes:'Private',photos:[],appointments:[]}};
  const {pieces,seams}=draft(model,'skirt');
  const scene=mannequinMesh(model);
  function checkProfile(profile) {
    assert.equal(Object.hasOwn(profile,'client'),false);
    assert.equal(profile.measurements.waist,80);
    profile.measurements.waist=120;
  }
  t.after(registerProvider('mannequin',profile=>{checkProfile(profile);return scene;}));
  t.after(registerProvider('cloth',({model})=>{
    checkProfile(model);
    return {group:scene,source:'Test',contacts:0,restrictive:0,peak:0};
  }));
  assert.equal(mannequinMesh(client),scene);
  assert.equal(fit(client,pieces,seams,sampleFabric,{solver:'provider'}).group,scene);
  assert.equal(client.measurements.waist,80);
});
import {forms,statures,buildOptions,mannequin} from '../mannequins.js';
import {tapes} from '../tapes.js';
import {palettes,normalizeColor,findSwatch} from '../palette.js';
import spanish from '../es-ES.json' with {type:'json'};
import german from '../de-DE.json' with {type:'json'};
import {cutSpec} from '../cutting.js';
import {billOfMaterials,validatePack} from '../techpack.js';

test('every interface catalog covers the French key set with identical placeholders and cut keywords',()=>{
  const args=source=>(source.match(/\{\d+\}/g)??[]).sort();
  for(const [name,catalog] of Object.entries({spanish,german})) {
    assert.deepEqual(Object.keys(catalog).sort(),Object.keys(french).sort(),name);
    for(const [source,target] of Object.entries(catalog)) {
      assert.ok(target.trim(),`${name}: ${source}`);
      assert.deepEqual(args(target),args(source),`${name}: ${source}`);
    }
  }
  const piece={id:'p',cut_instruction:'',commands:[]};
  for(const locale of ['es-ES','de-DE']) try {
    setLocale(locale);
    const twins=cutSpec({...piece,cut_instruction:tr('Cut 2x mirrored')});
    assert.deepEqual([twins.copies,twins.mirrored,twins.fold],[2,true,false],locale);
    assert.equal(cutSpec({...piece,cut_instruction:tr('Cut {0}x',4)}).copies,4,locale);
    assert.match(tr('Cut on fold'),/doblez|stoffbruch/i);
  } finally {setLocale('en-US');}
});

test('textile palettes hold valid unique sRGB swatches and the CSS palette matches W3C keywords',()=>{
  assert.ok(palettes.length>=8);
  for(const p of palettes) {
    assert.ok(p.colors.length>=8,p.id);
    assert.equal(new Set(p.colors.map(c=>c.hex)).size,p.colors.length,p.id);
    for(const c of p.colors)assert.equal(normalizeColor(c.hex),c.hex);
  }
  const css=Object.fromEntries(palettes.find(p=>p.id==='css').colors.map(c=>[c.name,c.hex]));
  assert.deepEqual([css.navy,css.teal,css.khaki,css.crimson,css.indigo],['#000080','#008080','#f0e68c','#dc143c','#4b0082']);
  assert.equal(normalizeColor(' 1E2A44 '),'#1e2a44');
  assert.equal(normalizeColor('#12345'),null);
  assert.equal(findSwatch('#1E2A44').palette,'work');
  try {setLocale('de-DE');assert.notEqual(palettes[0].name,'Neutrals');assert.equal(palettes.at(-1).colors[0].name,'white');}
  finally {setLocale('en-US');}
});

test('mannequin presets: 102 estimated combinations with plausible, non-uniform proportions',()=>{
  let count=0;
  for(const form of Object.keys(forms))for(const build of Object.keys(buildOptions(form)))for(const stature of Object.keys(statures)) {
    const m=mannequin(form,build,stature);count++;
    assert.deepEqual(m.preset,{source:'PatternStudio',version:'3',status:'estimated',form,build,stature});
    const v=m.measurements;
    for(const [key,value] of Object.entries(v))assert.ok(Number.isFinite(value)&&value>0,`${form} ${key}`);
    assert.ok(v.inseam<v.outseam&&v.outseam<v.height&&v.back_length<v.torso+5,`${form}-${build}-${stature}`);
    assert.ok(v.wrist<v.upper_arm&&v.ankle<v.calf&&v.calf<v.thigh&&v.neck<v.chest,`${form}-${build}-${stature}`);
    assert.ok(v.underbust<=v.bust+1&&v.head<v.chest,`${form}-${build}-${stature}`);
  }
  assert.equal(count,102);
  const base=mannequin('woman').measurements,tall=mannequin('woman','regular','tall').measurements;
  const full=mannequin('man','full').measurements,man=mannequin('man').measurements;
  // Stature lengthens the leg far more than it widens the waist; a full build adds girth, not height.
  assert.ok((tall.inseam-base.inseam)/base.inseam>2*(tall.waist-base.waist)/base.waist);
  assert.equal(full.height,man.height);
  assert.ok(full.waist/man.waist>full.wrist/man.wrist);
  assert.throws(()=>mannequin('baby','broad'));
  assert.throws(()=>mannequin('girl','athletic'));
  assert.throws(()=>mannequin('man','hourglass'));
});

test('destructive helpers protect active projects and the final pattern piece',()=>{
  assert.deepEqual(removePiece([{id:'front'},{id:'back'}],'front'),[{id:'back'}]);
  assert.throws(()=>removePiece([{id:'front'}],'front'),/at least one piece/i);
  assert.throws(()=>removePiece([{id:'front'},{id:'back'}],'missing'),/Piece not found/);
  const workshop={activeId:'active',projects:[{id:'active'},{id:'old'}],stock:[]};
  removeProject(workshop,'old');
  assert.deepEqual(workshop.projects.map(item=>item.id),['active']);
  assert.throws(()=>removeProject(workshop,'active'),/active project/i);
  assert.throws(()=>removeProject({activeId:'active',projects:[{id:'old'}],
    stock:[{moves:[{projectId:'old',delta:-1}]}]},'old'),/inventory transactions/i);
});

test('thread screening uses fabric weight, stretch and intended thread use without approving a seam',()=>{
  const fabric={gsm:100,structure:'plain',stretchWarp:0,stretchWeft:0};
  const thread={id:'custom-12345678-1234-1234-1234-123456789abc',name:'Studio polyester',type:'polyester',
    tex:24,needle:'70/10',supplier:'',reference:'',color:'#64748b'};
  const project=prepareProject(legacyStarterProject());
  const {workshop,fabrics}=project.studio;
  workshop.threadCatalog=[thread];
  assert.deepEqual(createProject(project,'Second thread project','','').studio.workshop.threadCatalog,[thread]);
  validateWorkshop(workshop,fabrics);
  assert.throws(()=>validateWorkshop({...workshop,threadCatalog:[{...thread,tex:0}]},fabrics),/Invalid value/);
  assert.throws(()=>validateWorkshop({...workshop,threadCatalog:[thread,thread]},fabrics),/Duplicate/);
  assert.deepEqual(threadFit(fabric,thread),{stretch:false,min:18,max:24,assessment:'range'});
  assert.equal(threadFit({...fabric,gsm:300},thread).assessment,'fine');
  assert.equal(threadFit({...fabric,stretchWeft:15},{...thread,tex:35}).assessment,'heavy');
  assert.equal(threadFit(fabric,{...thread,type:'textured'}).assessment,'special');
  assert.equal(threadFit(fabric,{...thread,type:'silk'}).assessment,'range');
  assert.equal(threadFit(fabric,{...thread,type:'metallic'}).assessment,'special');
  validateWorkshop({...workshop,threadCatalog:[{...thread,type:'bobbin'}]},fabrics);
  assert.equal(threadFit(null,thread),null);
});

test('Tajima DST uses centered tenths of a millimeter, splits jumps and emits color stops',()=>{
  const block={mode:'running',color:'#112233',step:4,spacing:.5,satinWidth:3};
  const design={...defaultEmbroidery,name:'Écusson',blocks:[
    {...block,points:[[50,50],[52,51]]},
    {...block,color:'#aabbcc',points:[[82,51],[82,50]]}
  ]};
  const dst=Buffer.from(exportDst(design)),header=dst.subarray(0,512).toString('ascii');
  assert.match(header,/^LA:Ecusson {9}\rST: +8\rCO: +1\r\+X: +320\r-X: +0\r\+Y: +0\r-Y: +10\r/);
  assert.equal(header.indexOf('\x1a')>0,true);
  assert.deepEqual([...dst.subarray(512)],[
    0,0,3, 0x5a,5,3, 0,0,0xc3,
    9,4,0x87, 9,4,0x87, 9,4,0x87,
    0,0,3, 0xa0,0,3, 0,0,0xf3
  ]);
  assert.throws(()=>exportDst({...design,blocks:[]}),/Add stitches/);
  assert.throws(()=>exportDst({...design,width:40}),/Hoop size/);
});

test('tatami rows connect on solid cloth without crossing a concavity; overlock recipes validate fitted channels',()=>{
  const block={mode:'fill',color:'#112233',step:3,spacing:1,satinWidth:3};
  const commands=points=>digitizeEmbroidery({...defaultEmbroidery,blocks:[{...block,points}]});
  const rectangle=commands([[0,0],[12,0],[12,8],[0,8]]);
  assert.equal(rectangle.filter(c=>c.kind==='jump').length,1);
  const uShape=commands([[0,0],[12,0],[12,8],[8,8],[8,3],[4,3],[4,8],[0,8]]);
  assert.ok(uShape.filter(c=>c.kind==='jump').length>1);
  assert.ok(uShape.filter(c=>c.kind==='stitch').every(({point:[x,y]})=>y<3||x<=4||x>=8));
  const five=overlockPreset('safety5'),two=overlockPreset('rolled2');
  validateOverlock(five);
  validateOverlock(two);
  assert.throws(()=>validateOverlock({...two,tensions:five.tensions}),/Invalid overlocker setup/);
  assert.throws(()=>validateOverlock({...five,differential:0}),/Differential feed/);
});

test('tech pack visual supplies and labor costing validate inputs and calculate markup transparently',()=>{
  const pack={items:[{type:'trim',name:'Thread',quantity:2,unit:'spool',cost:3}],
    costing:{minutes:30,hourlyRate:20,markup:50,currency:'CAD'}};
  validatePack(pack);
  validatePack({...pack,sewingProgress:{guide:'jersey-tshirt-v1',signature:'[]',completed:['shoulders']}});
  validatePack({...pack,sewingProgress:{guide:'jumpsuit-v1',signature:'[]',completed:['prepare'],
    setup:{machine:'Overlocker',stitch:'4-thread safety',needle:'Stretch 90/14',notes:'Tested on jersey scrap'}}});
  validatePack({...pack,sewingProgress:{guide:'sleepshorts-v1',signature:'[]',completed:['prepare'],
    setup:{elasticRelaxed:'760',elasticJoin:'20',elasticStretch:'65'}}});
  validatePack({...pack,sewingProgress:{guide:'wrapskirt-v1',signature:'[]',completed:['prepare','sides'],
    setup:{machine:'Lockstitch'}}});
  const fabricTests=[{fabricId:'cotton',samples:[
    {needle:'80/12',thread:'polyester',stitch:'straight',tension:'4',pressing:'medium',
      result:'good',notes:'Flat seam'},
    {needle:'90/14',thread:'cotton',stitch:'zigzag',tension:'3',pressing:'low',
      result:'puckering',notes:'Too tight'}
  ]}];
  validatePack({...pack,fabricTests});
  assert.throws(()=>validatePack({...pack,fabricTests:[...fabricTests,...fabricTests]}),/fabric-scrap test/i);
  assert.throws(()=>validatePack({...pack,fabricTests:[{fabricId:'cotton',samples:[{result:'unknown'},{}]}]}),
    /fabric-scrap setting/i);
  assert.throws(()=>validatePack({...pack,sewingProgress:{guide:'jumpsuit-v1',signature:'[]',completed:['prepare'],
    setup:{unknown:'value'}}}),/sewing setup field/i);
  assert.throws(()=>validatePack({...pack,sewingProgress:{guide:'wrapskirt-v1',signature:'[]',completed:[],
    setup:{elasticJoin:'10'}}}),/sewing setup field/i);
  assert.throws(()=>validatePack({...pack,sewingProgress:{guide:'sleepshorts-v1',signature:'[]',completed:[],
    setup:{elasticRelaxed:'NaN'}}}),/Invalid value/i);
  assert.throws(()=>validatePack({...pack,sewingProgress:{guide:'jersey-tshirt-v1',signature:'[]',completed:[],
    setup:{machine:'Overlocker'}}}),/sewing setup/i);
  validatePack({...pack,cutPreparation:{guide:'cut-preparation-v1',signature:'[]',
    checked:{instructions:true,layout:false}}});
  validatePack({...pack,cutProgress:{guide:'cut-progress-v1',signature:'[]',
    items:{'["M","front"]':{cut:5,recut:1,note:'Fabric flaw'}}}});
  assert.throws(()=>validatePack({...pack,cutPreparation:{guide:'cut-preparation-v1',signature:'[]',
    checked:{unknown:true}}}),/cutting preparation check/i);
  assert.throws(()=>validatePack({...pack,cutPreparation:{guide:'cut-preparation-v1',signature:'[]',
    checked:{fabric:'yes'}}}),/cutting preparation check/i);
  assert.throws(()=>validatePack({...pack,cutProgress:{guide:'cut-progress-v1',signature:'[]',
    items:{front:{cut:1,recut:2,note:''}}}}),/cut progress item/i);
  validatePack({...pack,prototypeCheck:{guide:'jersey-tshirt-v1',signature:'[]',size:'M',
    measurements:{chest:{sample:500,tolerance:5}},visual:{neckline:true},notes:'Sample reviewed'}});
  assert.throws(()=>validatePack({...pack,prototypeCheck:{guide:'jersey-tshirt-v1',signature:'[]',size:'M',
    measurements:{chest:{sample:-1,tolerance:5}},visual:{},notes:''}}),/prototype sample measurement/i);
  assert.throws(()=>validatePack({...pack,prototypeCheck:{guide:'jersey-tshirt-v1',signature:'[]',size:'M',
    measurements:{chest:{sample:500,tolerance:-1}},visual:{},notes:''}}),/prototype measurement tolerance/i);
  assert.throws(()=>validatePack({...pack,sewingProgress:{guide:'jersey-tshirt-v1',signature:'[]',completed:['unknown']}}),/sewing step/i);
  assert.throws(()=>validatePack({...pack,sewingProgress:{guide:'jersey-tshirt-v1',signature:'[]',completed:['shoulders','shoulders']}}),/duplicate sewing step/i);
  assert.throws(()=>validatePack({...pack,costing:{...pack.costing,currency:'XYZ'}}),/currency/i);
  const root={pieces:[],studio:{fabrics:[{...sampleFabric}],fabricId:sampleFabric.id,markings:[],
    workshop:{activeId:'project',stock:[]},tech:pack}};
  const rows=billOfMaterials(root);
  assert.deepEqual(rows.slice(-2).map(row=>row[4]),[10,16]);
  assert.ok(rows.slice(-2).every(row=>row[5]==='CAD'));
  assert.ok(rows.some(row=>row[0]===tr('Direct cost · excluding unknown fabric cost')));
  assert.ok(!rows.some(row=>String(row[0]).includes('Suggested')));
});

test('tech pack aggregates saved cutting plans by material without counting alternate layouts twice',()=>{
  const pieces=draft(model,'skirt').pieces;
  const main={...sampleFabric,id:'main',name:'Main fabric',cost:5};
  const lining={...sampleFabric,id:'lining',name:'Lining',cost:3};
  const batch=[{pieces:[pieces[0]],quantity:1,label:'M'}];
  const mainLayout=nest(batch,main,{fold:true,rotation:'fixed'});
  const liningLayout=nest(batch,lining,{fold:true,rotation:'fixed'});
  const pack={costing:{minutes:30,hourlyRate:20,markup:50,currency:'CAD'}};
  const root={pieces,studio:{fabrics:[main,lining],fabricId:main.id,layout:mainLayout,
    layouts:[{id:'lining-plan',name:'Lining plan',layout:liningLayout}],
    markings:[],workshop:{activeId:'project',stock:[]},tech:pack}};
  const rows=billOfMaterials(root);
  const materials=rows.filter(row=>row[0]===tr('Cutting plan'));
  assert.deepEqual(materials.map(row=>row[1]),['Lining','Main fabric']);
  const expected=mainLayout.length*main.cost/1000+liningLayout.length*lining.cost/1000+10;
  assert.equal(rows.find(row=>row[0]===tr('Direct cost'))[4],+expected.toFixed(2));
  assert.equal(rows.filter(row=>String(row[0]).startsWith('Suggested')).length,1);
});

test('material specifications validate and keep supplier shade codes separate from screen colors',()=>{
  const fabric={...sampleFabric,category:'Viscose',structure:'twill',color:'#16334e',
    colorCode:'042',supplier:'Textile Mill',reference:'TW-100',lot:'L-24',finish:'Brushed'};
  const thread={type:'thread',name:'Assembly thread',quantity:2,unit:'spool',cost:3,threadType:'corespun',
    specification:'Tex 30',application:'Inseams',color:'#223344',colorCode:'008',supplier:'Thread Mill',reference:'CT-30'};
  const elastic={type:'elastic',name:'Waist elastic',quantity:1,unit:'m',cost:2,specification:'25 mm'};
  validateFabric(fabric);
  validatePack({items:[thread,elastic]});
  assert.throws(()=>validateFabric({...fabric,structure:'unknown'}),/Unknown fabric structure/);
  assert.throws(()=>validateFabric({...fabric,lot:24}),/Invalid fabric details/);
  assert.throws(()=>validatePack({items:[{...thread,color:'Navy'}]}),/Invalid color/);
  assert.throws(()=>validatePack({items:[{...elastic,threadType:'corespun'}]}),/Invalid thread type/);
  const [header,...rows]=billOfMaterials({pieces:[],studio:{fabrics:[fabric],fabricId:fabric.id,markings:[],
    tech:{items:[thread,elastic]},workshop:{stock:[]}}});
  const [cloth,spool,waist]=rows.map(row=>Object.fromEntries(header.map((key,i)=>[key,row[i]])));
  assert.equal(cloth['Fabric structure / thread type'],'Twill');
  assert.equal(cloth['Item reference'],'TW-100');
  assert.equal(cloth['Dye lot'],'L-24');
  assert.equal(cloth['Fabric finish'],'Brushed');
  assert.equal(cloth['Supplier shade code'],'042');
  assert.equal(spool['Fabric structure / thread type'],'Core-spun thread');
  assert.equal(spool.Specification,'Tex 30');
  assert.equal(spool['Intended use'],'Inseams');
  assert.equal(spool.Color,'#223344');
  assert.equal(spool['Supplier shade code'],'008');
  assert.equal(spool.Supplier,'Thread Mill');
  assert.equal(spool.Cost,6);
  assert.equal(waist.Color,'');
  assert.ok(rows.every(row=>row.length===header.length));
});

test('sketch layer migration preserves legacy strokes and validates visibility and locking',()=>{
  const sketch=migrateSketch({figure:'blank',lines:[{tool:'pen',width:2,color:'#000000',points:[[0,0],[10,10]]}]});
  validateSketch(sketch);
  assert.equal(sketch.lines[0].layer,sketch.layers[0].id);
  sketch.layers.push({id:'overlay',name:'Overlay',visible:false,locked:true});
  validateSketch(sketch);
  sketch.lines[0].layer='missing';
  assert.throws(()=>validateSketch(sketch),/layer not found/i);
});

test('legacy front sketches round-trip with separate view documents and reject invalid view data',()=>{
  const project=prepareProject(legacyStarterProject());
  const legacy={tool:'pen',width:2,color:'#000000',points:[[10,20],[30,40]]};
  project.studio.sketch={figure:'woman',lines:[legacy]};
  const old=prepareProject(JSON.parse(serializeProject(project))).studio.sketch;
  assert.equal(old.views,undefined);
  assert.deepEqual(old.lines[0].points,legacy.points);

  const profile={tool:'tee',width:2,color:'#000000',points:[[300,254]],stampAngle:'left'};
  project.studio.sketch.views={back:{lines:[{...legacy,color:'#aa0000'}]},left:{lines:[profile]}};
  const saved=prepareProject(JSON.parse(serializeProject(project))).studio.sketch;
  assert.equal(saved.views.back.lines[0].color,'#aa0000');
  assert.equal(saved.lines[0].color,'#000000');
  assert.equal(saved.views.left.lines[0].stampAngle,'left');
  assert.throws(()=>validateSketch({...saved,views:{front:saved.views.back}}),/Invalid sketch views/);
  const broken={...saved.views.back,lines:[{...legacy,layer:'missing'}]};
  assert.throws(()=>validateSketch({...saved,views:{left:broken}}),/Sketch stroke layer not found/);
  const left=saved.views.left,line=left.lines[0];
  for(const invalid of [{stampAngle:'above'},{tool:'ellipse'},{tool:'pen'},{points:[[300,254],[320,254]]}]) {
    left.lines[0]={...line,...invalid};
    assert.throws(()=>validateSketch(saved),/Invalid sketch stroke/);
  }
});

test('sketches retain legacy symbols and reject invalid scaled elements',()=>{
  const legacy={tool:'collar',width:2,color:'#000000',points:[[300,200]]};
  const sketch=migrateSketch({figure:'blank',lines:[legacy]});
  const proposed={...legacy,tool:'dress',scale:1.75};
  sketch.lines.push(proposed);
  validateSketch(sketch);
  for(const tool of ['constructor','pen']) {
    sketch.lines[1]={...proposed,tool};
    assert.throws(()=>validateSketch(sketch),/Unknown tool|Invalid sketch stroke/);
  }
  sketch.lines[1]={...proposed,scale:3.1};
  assert.throws(()=>validateSketch(sketch),/Symbol size/);
  const pen={...legacy,tool:'bezier',points:[[0,0],[20,10]],handles:[[0,0],[3,4]],closed:false};
  sketch.lines[1]=pen;
  validateSketch(sketch);
  sketch.lines[1]={...pen,closed:true};
  assert.throws(()=>validateSketch(sketch),/Invalid pen path/);
  sketch.lines[1]={...pen,handles:[[0,0]]};
  assert.throws(()=>validateSketch(sketch),/Invalid pen path/);
  sketch.lines[1]={...pen,dash:'stitch',opacity:.6};
  validateSketch(sketch);
  for(const invalid of [{...pen,dash:'solid'},{...pen,dash:'wavy'},{...legacy,dash:'dashed'},{...legacy,opacity:.5}]) {
    sketch.lines[1]=invalid;
    assert.throws(()=>validateSketch(sketch),/Invalid sketch stroke/);
  }
});

test('legacy profiles migrate missing measurements with explicit estimated provenance',()=>{
  const legacy=structuredClone(model);
  for(const key of ['head','rise','front_length','hip_depth','front_shoulder','back_shoulder'])
    delete legacy.measurements[key];
  assert.throws(()=>validateModel(legacy),/provenance/i);
  migrateModel(legacy);
  validateModel(legacy);
  assert.equal(legacy.measurements.head,legacy.measurements.height/3);
  assert.equal(legacy.measurements.rise,legacy.measurements.outseam-legacy.measurements.inseam);
  assert.equal(legacy.measurements.front_length,legacy.measurements.torso);
  assert.equal(legacy.measurements.hip_depth,legacy.measurements.rise*.75);
  for(const key of ['head','rise','front_length','hip_depth','front_shoulder','back_shoulder'])
    assert.equal(legacy.measurement_sources[key],'estimated');
});

test('grading anchors survive regeneration and fail instead of rebinding when removed',()=>{
  const pieces=draft(model,'skirt').pieces;
  validatePieces(pieces);
  const source={pieces},design={kind:'skirt',options:{}};
  const anchor=pieces[0].commands[1].nodeId;
  const regenerated=construct(model,design,source);
  assert.equal(regenerated.pieces[0].commands[1].nodeId,anchor);
  const standard={unit:'cm',definitions:[{key:'waist'}],rows:[{label:'M',body:model.measurements}]};
  const rule={piece:pieces[0].id,nodeId:anchor,index:1,dx:0,dy:0,label:'M'};
  assert.equal(grade(model,standard,['M'],design,[rule],['waist'],source)[0].pieces[0].commands[1].nodeId,anchor);
  const changedSource=structuredClone(source);
  delete changedSource.pieces[0].commands[1].nodeId;
  assert.throws(()=>grade(model,standard,['M'],design,[rule],['waist'],changedSource),/point not found/i);
});

test('adult body types meet published shape criteria at every stature',()=>{
  const inch=2.54;
  // Female Figure Identification Technique (Simmons, Istook & Devarajan 2004), in inches.
  const ffit={
    hourglass:({bust:b,waist:w,hip:h})=>Math.abs(b-h)<=1&&(b-w>=9||h-w>=10),
    pear:({bust:b,waist:w,hip:h})=>h-b>=3.6&&h-w<9,
    broad:({bust:b,waist:w,hip:h})=>b-h>=3.6&&b-w<9,
    straight:({bust:b,waist:w,hip:h})=>Math.abs(h-b)<3.6&&b-w<9&&h-w<10
  };
  // Tailoring drop (chest minus waist) for men; WHO waist-to-hip risk thresholds 0.85 (women) and 0.90 (men).
  const male={
    regular:m=>m.chest-m.waist>=13&&m.chest-m.waist<=17,slim:m=>m.chest-m.waist>=13,
    athletic:m=>m.chest-m.waist>=20,broad:m=>m.chest-m.waist>=20&&m.chest-m.hip>=10&&m.shoulder>=48,
    full:m=>m.chest-m.waist<=6,pear:m=>m.hip-m.chest>=5,straight:m=>Math.abs(m.chest-m.hip)<=3&&m.chest-m.waist<=10,
    apple:m=>m.waist>=m.chest&&m.waist/m.hip>=.9
  };
  for(const stature of Object.keys(statures)) {
    for(const build of Object.keys(buildOptions('woman'))) {
      const m=mannequin('woman',build,stature).measurements,inches={bust:m.bust/inch,waist:m.waist/inch,hip:m.hip/inch};
      if(ffit[build])assert.ok(ffit[build](inches),`woman ${build} ${stature}`);
      if(build==='apple')assert.ok(m.waist/m.hip>=.85,`woman apple ${stature} WHR`);
      else if(build!=='broad')assert.ok(m.waist/m.hip<.85,`woman ${build} ${stature} WHR`);
      assert.ok(m.underbust<m.bust&&m.chest<m.bust&&m.upper_arm<=40,`woman ${build} ${stature}`);
    }
    for(const build of Object.keys(buildOptions('man'))) {
      const m=mannequin('man',build,stature).measurements;
      assert.ok(male[build](m),`man ${build} ${stature}`);
      if(['apple','full'].includes(build))assert.ok(m.waist/m.hip>=.9,`man ${build} ${stature} WHR`);
      else if(build!=='straight')assert.ok(m.waist/m.hip<.9,`man ${build} ${stature} WHR`);
      assert.ok(m.upper_arm<=42&&m.neck<=46,`man ${build} ${stature}`);
    }
  }
  const [short,tall]=['short','tall'].map(s=>mannequin('woman','regular',s).measurements.height);
  assert.deepEqual([short,tall],[156,176]);
  const [baby,toddler]=['short','tall'].map(s=>mannequin('baby','regular',s).measurements.head);
  assert.ok(baby>=43&&baby<=44&&toddler>=46.5&&toddler<=47.5);
});

test('rendered infant heads occupy more of the stature than child and adult heads',()=>{
  for(const stature of Object.keys(statures)) {
    const infant=mannequin('baby','regular',stature);
    const [baby,child,adult]=[infant,mannequin('girl','regular',stature),mannequin('woman','regular',stature)].map(skeleton);
    const ratio=({head,m})=>2*head.ry/m.height;
    assert.ok(ratio(baby)>=.23&&ratio(baby)<=.29);
    assert.ok(ratio(baby)>ratio(child)&&ratio(child)>ratio(adult));
    assert.ok(baby.head.rx/baby.m.shoulder>child.head.rx/child.m.shoulder);
    assert.ok(baby.m.inseam/baby.m.height<child.m.inseam/child.m.height);
    assert.ok(baby.m.arm_length/baby.m.height<child.m.arm_length/child.m.height);
    assert.ok(baby.head.rows[0][0]<baby.torso.at(-1)[0],'neck joins the head');
    const mesh=mannequinMesh(infant);
    const box=new Box3().setFromObject(mesh);
    assert.ok(Math.abs(box.max.y-baby.m.height)<.001&&Math.abs(box.min.y)<.001);
    disposeObject(mesh);
  }
});

test('measuring tapes follow the rendered polygons and limb landmarks of each preset',()=>{
  for(const [form,build,stature] of [['man','athletic','tall'],['baby','full','short'],['teenGirl','slim','regular']]) {
    const model=mannequin(form,build,stature),m=model.measurements;
    for(const key of ['height','bust','waist','hip','neck','head','shoulder','back_length','outseam','arm_length','wrist',
      'upper_arm','inseam','thigh','knee','calf','ankle','rise','front_length','hip_depth','front_shoulder','back_shoulder']) {
      const guides=tapes(model,key);
      assert.ok(guides.length,key);
      for(const guide of guides)assert.ok(Math.abs(guide.length-m[key]*10)<1e-6,`${form} ${key} ${guide.length}`);
    }
    assert.equal(tapes(model,'arm_length').length,2);
    assert.equal(tapes(model,'head').length,1);
    assert.deepEqual(tapes(model,'core').map(t=>t.key),['height','bust','waist','hip']);
  }
});
