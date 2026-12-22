import {tr} from './i18n.js';
import {check,number,units,fields,patternDesignation} from './library.js';
import {edges,edgeLength,bounds,seamReport,autoSew,notchReport} from './geometry.js';
import {drawing,pathData,svgElement} from './exchange.js';
import {el,note,button,guard,select,choices,input,lengthInput,editor,pretty,table,status,iconLabel} from './controls.js';
import {baseSizeRow,garmentMeasures,gradedRows} from './grading.js';
import {dimensions} from './construction.js';
import {printPlan,renderSheets} from './printing.js';
import {foldout,patternIssues} from './cad.js';
import {allowed} from './providers.js';
import {gradeReference} from './production.js';
import {fabricTestOutcomes,projectThread,threadCatalog,threadFit,threadSpecification,threadTypes} from './threads.js';

function panelPicker(parent,label,pieces,paths,initial,format,onChange) {
  const card=el('div',null,parent,'seam-card');
  const piece=select(tr('Piece {0}',label),choices(pieces),initial,null,card);
  const segment=select(tr('Segment {0}',label),{},'',null,card);
  const drawing=svgElement('svg',{'aria-label':tr('Select an edge on piece {0}',label)});
  card.append(drawing);
  const selected=()=>[piece.value,Number(segment.value)];
  function load([id,index]) {
    piece.value=id;
    segment.replaceChildren();
    paths.get(id).forEach((line,i)=>{
      const size=edgeLength(line);
      if(size>0)el('option',`${i+1} · ${format(size)}`,segment).value=i;
    });
    if(index!==undefined)segment.value=index;
  }
  function draw(reverse) {
    const [id,index]=selected(),lines=paths.get(id);
    const {x,y,w,h}=bounds(lines.flat()),pad=Math.max(w,h)*.08;
    drawing.setAttribute('viewBox',`${x-pad} ${y-pad} ${w+2*pad} ${h+2*pad}`);
    drawing.replaceChildren();
    const color=label==='A'?'#1d4ed8':'#047857';
    const marker=svgElement('marker',{id:`sew-${label}`,orient:'auto',refX:4,refY:3,markerWidth:6,markerHeight:6});
    marker.append(svgElement('path',{d:'M0 0L5 3L0 6Z',fill:color}));
    drawing.append(marker,svgElement('path',{d:pathData(pieces.find(p=>p.id===id)),fill:color,'fill-opacity':.07}));
    for(const [i,line] of lines.entries()) {
      const length=edgeLength(line);
      if(!length)continue;
      const active=index===i,points=active&&reverse?[...line].reverse():line;
      const edge=svgElement('polyline',{points:points.join(' '),fill:'none',stroke:active?color:'#64748b',
        'vector-effect':'non-scaling-stroke','stroke-width':active?4:2,'data-edge':i});
      if(active) {
        edge.setAttribute('marker-end',`url(#sew-${label})`);
        drawing.append(svgElement('circle',{cx:points[0][0],cy:points[0][1],r:pad*.16,fill:color}));
      }
      const target=svgElement('polyline',{points:line.join(' '),fill:'none',stroke:'transparent',
        'stroke-width':15,'vector-effect':'non-scaling-stroke','data-pick-edge':i});
      target.append(svgElement('title',{},`${tr('Segment {0}',i+1)} · ${format(length)}`));
      target.onclick=guard(()=>{segment.value=i;onChange();});
      drawing.append(edge,target);
    }
  }
  piece.onchange=guard(()=>{load([piece.value]);onChange();});
  segment.onchange=guard(onChange);
  load([initial]);
  return {load,draw,selected};
}

export function seamEditor(doc,{view,selection,change,navigate,displayUnits}) {
  const {pieces,studio:s}=doc,editable=allowed(s,'edit');
  check(pieces.length,tr('Import or draw a piece in the native editor first'));
  const paths=new Map(pieces.map(p=>[p.id,edges(p,.005)]));
  const value=mm=>+(mm/(10*units[doc.unit])).toFixed(4);
  const format=mm=>`${value(mm)} ${tr(doc.unit)}`;
  const first=pieces.find(p=>p.id===selection)??pieces[0];
  const other=pieces.find(p=>p!==first)??first;
  view.classList.add('validation-workspace');
  const overview=el('div',null,view,'validation-panel');
  const heading=el('h2',null,overview);
  iconLabel(heading,'Validation',tr('Geometry and assembly'));
  const metrics=el('dl',null,overview,'review-metrics');
  const metric=(label,value)=>{
    const box=el('div',null,metrics);
    el('dt',tr(label),box);
    return el('dd',value,box);
  };
  const outlines=pieces.map(p=>({piece:p,issues:patternIssues(p)}));
  metric('Pattern pieces',pieces.length);
  metric('Pieces with geometry warnings',outlines.filter(({issues})=>issues.length).length);
  const compatible=metric('Compatible',0),outside=metric('Outside tolerance',0);
  const overviewActions=el('div',null,overview,'draft-action-row');
  const pairing=foldout(tr('Seam pairing'));
  note(tr('Click one edge on each piece. Match the arrows from start to finish, then check the length difference.'),false,pairing);
  const pair=el('div',null,view,'seam-pickers');
  const left=panelPicker(pair,'A',pieces,paths,first.id,format,suggest);
  const right=panelPicker(pair,'B',pieces,paths,other.id,format,suggest);
  const reverse=input(tr('Reverse edge B'),false,'checkbox',pairing);
  const ease=lengthInput(tr('Ease on A'),0,doc.unit,pairing);
  const tolerance=lengthInput(tr('Tolerance limit'),2,doc.unit,pairing);
  const feedback=note('',false,pairing);
  feedback.setAttribute('role','status');
  const actions=el('div',null,pairing,'draft-action-row');
  let editing=-1;
  const save=button('',()=>{
    const next=read(),link=current();
    if(editing<0)next.push(link);else next[editing]={...next[editing],...link};
    persist(next);
  },actions);
  save.classList.add('active');
  const cancel=button(tr('New pair'),()=>{selectRow(-1);ease.mm=0;tolerance.mm=2;suggest();},actions);
  cancel.hidden=true;
  save.disabled=!editable;
  iconLabel(button('',()=>navigate('Fitting'),overviewActions),'Fitting',tr('Inspect fit in 3D'));
  const print=button('',()=>{
    const report=el('div',null,document.body,'print-report');
    const bar=el('div',null,report,'bar');
    button(tr('Print / PDF'),()=>window.print(),bar);
    button(tr('Close report'),()=>report.remove(),bar);
    el('h2',tr('Geometry and assembly'),report);
    el('p',tr('{0} · {1} piece(s)',doc.garment_name,pieces.length),report);
    const names=choices(pieces),name=([id,index])=>`${names[id]} · ${index+1}`;
    table([tr('Edge A'),tr('Edge B'),tr('Difference ({0})',doc.unit),tr('Length'),tr('Estimated direction')],
      seamReport(pieces,read()).map(row=>[name(row.a),name(row.b),format(row.difference),
        row.valid?tr('Compatible'):tr('Outside tolerance'),row.flipped?tr('Possible reversal'):'—']),report);
    table([tr('Piece'),tr('Edges'),tr('Result')],outlines.map(({piece,issues})=>
      [piece.name,piece.commands.length-1,issues.join(' · ')||tr('Simple outline')]),report);
  },overviewActions);
  iconLabel(print,'print',tr('Print validation report'));
  const results=el('div',null,view,'seam-report');
  const tools=foldout(tr('Seam tools'));
  const suggestMatches=button(tr('Suggest seams'),()=>{
    const current=read(),next=autoSew(pieces,current,s.markings,tolerance.mm);
    preview([...current,...next]);
    status(tr('{0} unambiguous length match(es). Check the edges before saving.',next.length));
  },tools);
  const orient=button(tr('Reorient suggested edges'),()=>{
    const current=read(),report=seamReport(pieces,current);
    preview(current.map((row,i)=>report[i].flipped?{...row,reverse:report[i].suggested}:row));
    status(tr('Estimated orientation in the starting pose. Check before saving.'));
  },tools);
  const advanced=foldout(tr('Seam data · JSON'));
  const raw=editor(tr('Seam pairs · a, b = [piece, zero-based edge index]'),s.seams,advanced);
  note(tr('Example: {"a":["front",1],"b":["back",1],"ease":0,"tolerance":2}. Lengths and tolerances in mm.'),false,advanced);
  const confirm=button(tr('Validate and save'),()=>persist(read()),advanced);
  raw.readOnly=!editable;
  for(const node of [suggestMatches,orient,confirm])node.disabled=!editable;
  const geometry=foldout(tr('Pattern pieces'),view);
  table([tr('Piece'),tr('Edges'),tr('Result')],outlines.map(({piece,issues})=>
    [piece.name,piece.commands.length-1,issues.join(' · ')||tr('Simple outline')]),geometry);
  function current() {
    return {a:left.selected(),b:right.selected(),ease:ease.mm,tolerance:tolerance.mm,reverse:reverse.checked};
  }
  function refresh(auto=false) {
    const link=current();
    if(link.a[0]===link.b[0]&&link.a[1]===link.b[1]) {
      left.draw(false);right.draw(reverse.checked);
      feedback.textContent=tr('Choose two different edges.');feedback.className='warning';
      return;
    }
    const [result]=seamReport(pieces,[link]);
    if(auto)reverse.checked=result.suggested;
    left.draw(false);right.draw(reverse.checked);
    feedback.textContent=`${tr('Difference')}: ${format(result.difference)} · ${result.valid?tr('Compatible'):tr('Outside tolerance')}`;
    feedback.className=result.valid?'seam-ok':'warning';
  }
  function suggest() {
    refresh(true);
  }
  function read() {
    const value=JSON.parse(raw.value);
    seamReport(pieces,value);
    return value;
  }
  function persist(next) {
    seamReport(pieces,next);
    change(state=>{
      state.seams=next;
      if(state.design)state.design.seams=next;
    });
  }

  function selectRow(i) {
    editing=i;iconLabel(save,'save-project',i<0?tr('Add seam'):tr('Update seam'));cancel.hidden=i<0;
    results.querySelectorAll('tr').forEach((row,index)=>row.setAttribute('aria-selected',index===i+1&&i>=0));
  }
  function edit(row,i,focus=true) {
    selectRow(i);
    left.load(row.a);right.load(row.b);
    reverse.checked=row.reverse??true;ease.mm=row.ease??0;tolerance.mm=row.tolerance??2;
    refresh();
    if(focus){view.scrollTop=0;reverse.focus();}
  }
  function report() {
    results.replaceChildren();
    if(raw.value!==pretty(s.seams))note(tr('Preview only. Choose Validate and save before leaving.'),true,results);
    let list,rows;
    try {
      list=JSON.parse(raw.value);
      rows=seamReport(pieces,list);
    }
    catch(error) {
      compatible.textContent=outside.textContent='—';
      outside.parentElement.classList.remove('review-attention');
      advanced.parentElement.open=true;
      note(error.message,true,results);status(error.message,true);
      return;
    }
    const passing=rows.filter(row=>row.valid).length;
    compatible.textContent=passing;
    outside.textContent=rows.length-passing;
    outside.parentElement.classList.toggle('review-attention',passing!==rows.length);
    if(!list.length){note(tr('No seams linked yet.'),true,results);return;}
    const names=choices(pieces),name=([id,i])=>`${names[id]} · ${i+1}`;
    const t=el('table',null,results),head=el('tr',null,t);
    for(const title of [tr('Edge A'),tr('Edge B'),tr('Difference ({0})',doc.unit),tr('Length'),tr('Estimated direction'),''])
      el('th',title,head);
    for(const [i,r] of rows.entries()) {
      const line=el('tr',null,t);
      for(const text of [name(r.a),name(r.b),value(r.difference),r.valid?tr('Compatible'):tr('Outside tolerance'),
        r.flipped?tr('Possible reversal'):'—'])el('td',text,line);
      if(!r.valid)line.className='warning';
      const actions=el('td',null,line);
      button(tr('Inspect seam'),()=>edit(list[i],i),actions);
      button(tr('Remove seam'),()=>persist(read().filter((_,j)=>j!==i)),actions).disabled=!editable;
    }
    selectRow(editing);
    return list;
  }
  function preview(next) {raw.value=pretty(next);selectRow(-1);report();}
  raw.onchange=guard(()=>{selectRow(-1);report();});
  for(const field of [reverse,ease.node,tolerance.node])field.onchange=guard(()=>refresh());
  selectRow(-1);
  let initial=true;
  displayUnits(()=>{
    const list=report();
    if(initial) {
      initial=false;
      const i=list?.findIndex(({a,b})=>a[0]===first.id||b[0]===first.id);
      if(i>=0)edit(list[i],i,false);
      else suggest();
    } else {
      left.load(left.selected());right.load(right.selected());refresh();
    }
  });
}

const tshirtGuideId='jersey-tshirt-v1';
const jumpsuitGuideId='jumpsuit-v1';
const sleepShortsGuideId='sleepshorts-v1';
const wrapSkirtGuideId='wrapskirt-v1';
const customAssemblyGuideId='techpack-assembly-v1';
const guideEdge=(piece,index)=>[piece,index];
const sameGuideEdge=(a,b)=>a?.[0]===b?.[0]&&a?.[1]===b?.[1];
const prototypeVisualChecks=[
  {id:'neckline',label:'Neckline lies flat'},
  {id:'shoulders',label:'Shoulder seams align'},
  {id:'sides',label:'Side seams align'},
  {id:'sleeves',label:'Sleeves are symmetrical'},
  {id:'hem',label:'Lower hem is even'}
];

export function prototypeCheckTargets(doc) {
  const row=baseSizeRow(doc),targets=garmentMeasures(row);
  return {size:row.label,targets,signature:JSON.stringify([
    jerseyTshirtGuide(doc)?.signature,row.label,targets
  ])};
}

function prototypeRecord(doc,guide) {
  const {size,targets,signature}=prototypeCheckTargets(doc);
  const saved=doc.studio.tech?.prototypeCheck;
  const current=saved?.guide===guide.id&&saved.signature===signature?saved:null;
  return {size,targets,signature,record:current??{
    guide:guide.id,signature,size,measurements:{},visual:{},notes:''
  }};
}

function changePrototypeRecord(guide,signature,size,change,update) {
  change(state=>{
    state.tech??={};
    const saved=state.tech.prototypeCheck;
    const record=saved?.guide===guide.id&&saved.signature===signature?
      structuredClone(saved):{guide:guide.id,signature,size,measurements:{},visual:{},notes:''};
    update(record);
    state.tech.prototypeCheck=record;
  });
}

function measurementStatus(target,sample,tolerance) {
  if(!Number.isFinite(sample)||sample<=0||!Number.isFinite(tolerance)||tolerance<0)return null;
  return {difference:sample-target,valid:Math.abs(sample-target)<=tolerance};
}

function formatPrototypeLength(mm,unit,precision=1) {
  return `${+(mm/(10*units[unit])).toFixed(precision)} ${tr(unit)}`;
}

function printPrototypeReport(doc,guide,data) {
  const report=el('div',null,document.body,'print-report prototype-print'),bar=el('div',null,report,'bar');
  button(tr('Print / PDF'),()=>window.print(),bar);
  button(tr('Close document'),()=>report.remove(),bar);
  el('h1',tr('Prototype quality check'),report);
  el('p',tr('Pattern: {0} · Size: {1}',doc.garment_name,data.size),report);
  const rows=Object.entries(data.targets).map(([key,target])=>{
    const values=data.record.measurements[key]??{},sample=values.sample,tolerance=values.tolerance;
    const result=measurementStatus(target,sample,tolerance);
    return [fields[key]??key,formatPrototypeLength(target,doc.unit),
      Number.isFinite(sample)?formatPrototypeLength(sample,doc.unit):'—',
      Number.isFinite(tolerance)?formatPrototypeLength(tolerance,doc.unit):'—',
      result?formatPrototypeLength(result.difference,doc.unit):'—',
      result?tr(result.valid?'Compatible':'Outside tolerance'):tr('Pending')];
  });
  if(rows.length)table([tr('Point of measure'),tr('Target'),tr('Sample'),tr('Tolerance'),
    tr('Difference'),tr('Result')],rows,report);
  else note(tr('No trusted measurement targets are available for this pattern.'),true,report);
  const checks=prototypeVisualChecks.filter(item=>item.id!=='sleeves'||doc.pieces.some(piece=>piece.id==='sleeve-pair'));
  table([tr('Visual checks'),tr('Result')],checks.map(item=>
    [tr(item.label),data.record.visual[item.id]?tr('Done'):tr('Pending')]),report);
  if(data.record.notes)note(data.record.notes,false,report);
  el('style','@page{size:A4 portrait;margin:12mm}',report);
}

function prototypeCheckSection(doc,guide,change,allowExport,parent) {
  const data=prototypeRecord(doc,guide),record=data.record;
  const card=el('section',null,parent,'prototype-check');
  el('h2',tr('Prototype quality check'),card);
  note(tr('Measure a sewn sample for the current pattern size. Set tolerances from your specification; blank measurements stay pending.'),false,card);
  el('p',tr('Pattern: {0} · Size: {1}',doc.garment_name,data.size),card);
  if(allowExport)button(tr('Print prototype report'),()=>printPrototypeReport(doc,guide,data),card);
  const entries=Object.entries(data.targets);
  if(entries.length) {
    const tableNode=el('table',null,card),head=el('tr',null,el('thead',null,tableNode));
    for(const title of [tr('Point of measure'),tr('Target'),tr('Sample'),tr('Tolerance'),tr('Difference'),tr('Result')])
      el('th',title,head);
    const body=el('tbody',null,tableNode);
    let passed=0;
    for(const [key,target] of entries) {
      const row=el('tr',null,body);el('th',fields[key]??key,row);
      el('td',formatPrototypeLength(target,doc.unit),row);
      const values=record.measurements[key]??{sample:null,tolerance:null};
      for(const field of ['sample','tolerance']) {
        const cell=el('td',null,row);
        const label=tr(field==='sample'?'Sample':'Tolerance');
        const control=input(`${label} · ${fields[key]??key}`,
          Number.isFinite(values[field])?+(values[field]/(10*units[doc.unit])).toFixed(3):'',
          'number',cell);
        control.min=field==='sample'?'0.001':'0';
        control.max=String(1e6/(10*units[doc.unit]));
        control.onchange=guard(()=>{
          check(control.value===''||control.validity.valid,
            tr(field==='sample'?'Sample measurement must be greater than zero.':'Tolerance cannot be negative.'));
          const value=control.value===''?null:control.valueAsNumber*10*units[doc.unit];
          changePrototypeRecord(guide,data.signature,data.size,change,current=>{
            current.measurements[key]??={sample:null,tolerance:null};
            current.measurements[key][field]=value;
          });
        });
      }
      const result=measurementStatus(target,values.sample,values.tolerance);
      const difference=el('td',result?formatPrototypeLength(result.difference,doc.unit):'—',row);
      const resultCell=el('td',result?tr(result.valid?'Compatible':'Outside tolerance'):tr('Pending'),row);
      if(result) {
        row.classList.toggle('prototype-pass',result.valid);
        row.classList.toggle('warning',!result.valid);
        if(result.valid)passed++;
      }
      difference.setAttribute('aria-label',tr('Difference'));
      resultCell.setAttribute('aria-label',tr('Result'));
    }
    note(tr('Measurements within tolerance: {0}/{1}',passed,entries.length),false,card);
  } else note(tr('No trusted measurement targets are available for this pattern.'),true,card);
  const checks=prototypeVisualChecks.filter(item=>item.id!=='sleeves'||doc.pieces.some(piece=>piece.id==='sleeve-pair'));
  const visual=el('fieldset',null,card,'prototype-visual-checks');
  el('legend',tr('Visual checks'),visual);
  for(const item of checks) {
    const control=input(tr(item.label),record.visual[item.id]===true,'checkbox',visual);
    control.onchange=guard(()=>{
      changePrototypeRecord(guide,data.signature,data.size,change,current=>{
        current.visual[item.id]=control.checked;
      });
    });
  }
  const notes=editor(tr('Prototype notes'),record.notes,card);
  notes.onchange=guard(()=>{
    changePrototypeRecord(guide,data.signature,data.size,change,current=>{current.notes=notes.value;});
  });
}

function linkedGuideSeam(doc,pair) {
  const link=(doc.studio.seams??[]).find(item=>
    (sameGuideEdge(item.a,pair.a)&&sameGuideEdge(item.b,pair.b))||
    (sameGuideEdge(item.a,pair.b)&&sameGuideEdge(item.b,pair.a)));
  return link?{link,report:seamReport(doc.pieces,[link])[0]}:null;
}

export function jerseyTshirtGuide(doc) {
  if(doc.studio.design?.kind!=='tshirt')return null;
  const byId=new Map(doc.pieces.map(item=>[item.id,item]));
  if(!byId.has('front')||!byId.has('back'))return null;
  const sleeves=byId.has('sleeve-pair'),pair=(a,b)=>({a:guideEdge(...a),b:guideEdge(...b)});
  const steps=[
    {id:'shoulders',title:tr('Close the shoulder seams'),
      note:tr('Place front and back right sides together. Stitch both shoulder edges, match the neckline and armhole ends, then press the allowances toward the back.'),
      joins:[pair(['front',1],['back',1])]},
    ...(sleeves?[{id:'sleeves',title:tr('Attach sleeves flat'),
      note:tr('With the garment pieces open, match each sleeve cap to its front and back armhole. Align the notches, keep right sides together and press the allowances toward the bodice.'),
      joins:[pair(['front',2],['sleeve-pair',0]),pair(['back',2],['sleeve-pair',1])]}]:[]),
    {id:'sides',title:tr('Close the side seams'),
      note:tr(sleeves?
        'Fold the garment right sides together. Match the underarm junctions and side notches; stitch continuously from each sleeve hem to the body hem, then press toward the back.':
        'Fold the garment right sides together. Match the side notches, stitch both sides from the armhole to the body hem, then press toward the back.'),
      joins:[pair(['front',3],['back',3]),pair(['front',4],['back',4]),
        ...(sleeves?[pair(['sleeve-pair',2],['sleeve-pair',4])]:[])]},
    {id:'neckline',title:tr('Finish the neckline'),
      note:tr('The basic block has no separate neckband piece. Measure the neckline on the seam line, prepare stretch binding to suit the fabric, test the stitch on a scrap and press the finished binding toward the bodice.'),
      open:[guideEdge('front',0),guideEdge('back',0)]},
    ...(sleeves?[{id:'sleeve-hems',title:tr('Finish the sleeve hems'),
      note:tr('Turn up both sleeve hems evenly. Test a stretch stitch or coverstitch on a scrap, sew the hems and press them toward the sleeve.'),
      open:[guideEdge('sleeve-pair',3)]}]:[]),
    {id:'body-hem',title:tr('Finish the lower hem'),
      note:tr('Turn up the lower hem evenly. Test a stretch stitch or coverstitch on a scrap, sew the hem and press it toward the bodice.'),
      open:[guideEdge('front',5),guideEdge('back',5)]}
  ];
  const signature=JSON.stringify([doc.pieces.map(item=>[item.id,item.commands]),doc.studio.seams]);
  return {id:tshirtGuideId,title:tr('Jersey T-shirt guide'),
    intro:tr('This guide assumes stretch jersey. Test the needle, thread and stitch on a fabric scrap and follow the fabric and machine manufacturers’ instructions.'),
    signature,steps,byId};
}

export function jumpsuitSewingGuide(doc) {
  const kind=doc.studio.design?.kind;
  if(!['jumpsuit','romper'].includes(kind))return null;
  const byId=new Map(doc.pieces.map(item=>[item.id,item]));
  if(!['upper-front','upper-back','lower-front','lower-back'].every(id=>byId.has(id)))return null;
  const pair=(a,b)=>({a:guideEdge(...a),b:guideEdge(...b)});
  const sleeves=byId.has('upper-sleeve-pair');
  const splitBack=byId.get('upper-back').seams[5]?.millimeters>0;
  const steps=[
    {id:'prepare',title:tr('Prepare pieces and machine'),
      note:tr(splitBack?
        'Match the waist notches and test the machine on a scrap. Plan a center-back zipper long enough for dressing; confirm its length and finish on a toile before cutting.':
        'Check every cut piece, identify front and back and match the single front and double back waist notches. Record settings tested on a fabric scrap. The starter block has no closure; add and validate any planned zipper or opening before cutting.')},
    {id:'shoulders',title:tr('Sew bodice shoulders'),
      note:tr('Place the bodice fronts and backs right sides together. Match the shoulder ends, stitch both seams and press the allowances toward the back.'),
      joins:[pair(['upper-front',1],['upper-back',1])]},
    ...(sleeves?[{id:'sleeves',title:tr('Attach sleeves flat'),
      note:tr('With the bodice open, match each sleeve cap to the corresponding front and back armhole. Align the notches, sew flat and press the allowances toward the bodice.'),
      joins:[pair(['upper-front',2],['upper-sleeve-pair',0]),
        pair(['upper-back',2],['upper-sleeve-pair',1])]}]:[]),
    {id:'rises',title:tr('Join the trouser rises'),
      note:tr('Join the two mirrored fronts at center front and the two mirrored backs at center back, not front to back. Leave the planned zipper opening unsewn.'),
      open:[guideEdge('lower-front',1),guideEdge('lower-back',1)]},
    {id:'inseams',title:tr('Sew the trouser inseams'),
      note:tr('With right sides together, match and sew the inner-leg edges. Keep the crotch junction aligned and press the allowances open.'),
      joins:[pair(['lower-front',2],['lower-back',2])]},
    {id:'sides',title:tr('Close the bodice and trouser sides'),
      note:tr('Match the bodice side edges and the trouser outer-leg edges. If sleeves are included, close their underarm edges in the same pass. Align notches, sew and press toward the back.'),
      joins:[pair(['upper-front',3],['upper-back',3]),pair(['lower-front',4],['lower-back',4]),
        pair(['lower-front',5],['lower-back',5]),
        ...(sleeves?[pair(['upper-sleeve-pair',2],['upper-sleeve-pair',4])]:[])]},
    {id:'waist',title:tr('Join the bodice to the trousers'),
      note:tr(splitBack?
        'Match the waist notches and side seams, then join bodice and trousers. Baste the center-back zipper and check that the waist seams meet on both sides before stitching it permanently.':
        'Match the single front waist notches and double back waist notches. Sew the front and back waist seams, distribute any ease without stretching the fabric and press the allowances toward the bodice.'),
      joins:[pair(['upper-front',4],['lower-front',0]),pair(['upper-back',4],['lower-back',0])]},
    {id:'finish',title:tr('Finish the neckline and hems'),
      note:tr('Finish the neckline and any open armholes. Hem the legs and any sleeves, then check that the waist notches and seams still align.'),
      open:[guideEdge('upper-front',0),guideEdge('upper-back',0),
        ...(sleeves?[guideEdge('upper-sleeve-pair',3)]:[guideEdge('upper-front',2),guideEdge('upper-back',2)]),
        guideEdge('lower-front',3),guideEdge('lower-back',3)]}
  ];
  const signature=JSON.stringify([kind,doc.pieces.map(item=>
    [item.id,item.commands,item.seams,item.notches]),doc.studio.seams]);
  return {id:jumpsuitGuideId,title:tr(kind==='romper'?'Romper sewing guide':'Jumpsuit sewing guide'),
    intro:tr('Follow the steps in order. Resolve every seam warning before marking that operation complete.'),
    setup:[['machine','Machine',120],['stitch','Stitch',120],['needle','Needle',120],['notes','Workshop notes',5000]],
    sequential:true,signature,steps,byId};
}

export function sleepShortsSewingGuide(doc) {
  if(doc.studio.design?.kind!=='sleepshorts')return null;
  const byId=new Map(doc.pieces.map(item=>[item.id,item]));
  if(!['front','back','waistband'].every(id=>byId.has(id)))return null;
  const pair=(a,b)=>({a:guideEdge(...a),b:guideEdge(...b)});
  const steps=[
    {id:'prepare',title:tr('Prepare the shorts and test the stitch'),
      note:tr('Identify the front, back and casing pieces. Compare two machine settings on the fabric-scrap card below before sewing the garment. The elastic calculator estimates the stretch needed to pull the finished elastic over the hips; confirm comfort on the wearer.')},
    {id:'rises',title:tr('Sew the front and back rises'),
      note:tr('With right sides together, sew the two mirrored front rise edges to each other, then sew the two mirrored back rise edges. Do not join the front rise to the back rise. Press the curves as appropriate for the fabric.'),
      open:[guideEdge('front',1),guideEdge('back',1)]},
    {id:'inseams',title:tr('Sew the inseams'),
      note:tr('Place the front and back right sides together. Match the inseam junctions and sew the inner-leg edges, then press the allowances open or toward the back according to the fabric bulk.'),
      joins:[pair(['front',2],['back',2])]},
    {id:'sides',title:tr('Close the side seams'),
      note:tr('Match the side edges from waist to hem, keeping the front and back notches together. Stitch both sides and check that the hems remain level.'),
      joins:[pair(['front',4],['back',4]),pair(['front',5],['back',5])]},
    {id:'casing',title:tr('Attach and fold the elastic casing'),
      note:tr('Match the front and back waist edges to the corresponding casing edges. Join the casing ends to form a tunnel, leaving a short opening for the elastic. Fold on the marked line and press without stretching the shorts.'),
      joins:[pair(['front',0],['waistband',0]),pair(['back',0],['waistband',1])]},
    {id:'elastic',title:tr('Insert and try the elastic'),
      note:tr('Cut elastic to the calculator’s suggested length only after stretching and trying it on the wearer. Feed it through the casing without twisting, overlap and secure the ends, then check comfort standing and sitting. Keep the insertion opening unsewn until the fit is approved.'),
      open:[guideEdge('waistband',2),guideEdge('waistband',4)]},
    {id:'hems',title:tr('Finish the leg hems'),
      note:tr('Turn up both leg hems evenly and test the stitch and pressing on a scrap. Finish the hems, then confirm the crotch feels comfortable seated and the elastic does not roll.'),
      open:[guideEdge('front',3),guideEdge('back',3)]}
  ];
  const signature=JSON.stringify([doc.pieces.map(item=>
    [item.id,item.commands,item.seams,item.notches]),doc.studio.seams]);
  return {id:sleepShortsGuideId,title:tr('Sleep shorts sewing guide'),
    intro:tr('This guide follows the generated pull-on shorts pieces. The elastic length is an estimate based on your measurement and a stretch test, not a substitute for fitting.'),setup:[
      ['machine','Machine',120],['stitch','Stitch',120],['needle','Needle',120],['notes','Workshop notes',5000]
    ],sequential:true,signature,steps,byId};
}

export function wrapSkirtSewingGuide(doc) {
  if(doc.studio.design?.kind!=='wrapskirt')return null;
  const byId=new Map(doc.pieces.map(item=>[item.id,item]));
  if(!['wrap-under','back','wrap-over','wrap-band'].every(id=>byId.has(id)))return null;
  const pair=(a,b)=>({a:guideEdge(...a),b:guideEdge(...b)});
  const steps=[
    {id:'prepare',title:tr('Prepare the skirt pieces'),
      note:tr('Identify the underlap, overlap, back and continuous tie band. Check which front goes inside, transfer the band opening mark for the inside tie, and baste the overlap on the wearer before final stitching.')},
    {id:'sides',title:tr('Join the skirt side seams'),
      note:tr('With right sides together, join each front to its matching back side. Match the side notches and keep the underlap and overlap in their planned positions. Press the allowances for a flat finish.'),
      joins:[pair(['wrap-under',1],['back',5]),pair(['wrap-under',2],['back',4]),
        pair(['wrap-over',1],['back',1]),pair(['wrap-over',2],['back',2])]},
    {id:'band',title:tr('Attach the continuous tie band'),
      note:tr('Match the three waist sections to the band in order: underlap, back, then overlap. Leave the marked opening at the inside-tie junction; it is needed to pass the inner tie through. Distribute the band without stretching the skirt waist.'),
      joins:[pair(['wrap-under',0],['wrap-band',1]),pair(['back',0],['wrap-band',2]),
        pair(['wrap-over',0],['wrap-band',3])]},
    {id:'turn-band',title:tr('Fold and finish the ties'),
      note:tr('Fold the band on its lengthwise fold mark, turn the tie ends and press. Secure the marked opening after routing the inside tie, then tie the garment and check that the overlap stays closed while walking and sitting.'),
      open:[guideEdge('wrap-band',5),guideEdge('wrap-band',7)]},
    {id:'hem',title:tr('Hem the skirt panels'),
      note:tr('Check the hem level with the skirt tied on the wearer. Turn and finish the lower edges evenly, using a scrap to test the stitch and pressing first.'),
      open:[guideEdge('wrap-under',3),guideEdge('back',3),guideEdge('wrap-over',3)]}
  ];
  const signature=JSON.stringify([doc.pieces.map(item=>
    [item.id,item.commands,item.seams,item.notches]),doc.studio.seams]);
  return {id:wrapSkirtGuideId,title:tr('Wrap skirt sewing guide'),
    intro:tr('The overlap, inside tie and band opening affect how securely this skirt wraps. Baste and test the movement on a toile before finishing the opening.'),setup:[
      ['machine','Machine',120],['stitch','Stitch',120],['needle','Needle',120],['notes','Workshop notes',5000]
    ],sequential:true,signature,steps,byId};
}

export function techPackSewingGuide(doc) {
    const steps=doc.studio.tech?.steps;
    if(!Array.isArray(steps)||!steps.length)return null;
    const ids=new Set();
    for(const step of steps) {
      if(!step||typeof step.id!=='string'||!step.id||ids.has(step.id)||
        typeof step.title!=='string'||typeof step.note!=='string'||
        step.image!==undefined&&typeof step.image!=='string'||
        step.url!==undefined&&typeof step.url!=='string')return null;
      ids.add(step.id);
    }
    const guideSteps=steps.map(({id,title,note,image,url})=>{
      let safeUrl;
      try {
        const parsed=new URL(url);
        if(parsed.protocol==='https:'&&!parsed.username&&!parsed.password)safeUrl=url;
      } catch {}
      return {id,title,note,...(image!==undefined?{image}:{}),...(safeUrl?{url:safeUrl}:{})};
    });
    const signature=JSON.stringify(guideSteps.map(({id,title,note,url})=>({id,title,note,url})));
    return {id:customAssemblyGuideId,title:tr('Reusable sewing guide'),
      intro:tr('This interactive guide uses the assembly sequence saved in this project’s Tech Pack. It can be followed with any pattern.'),
      signature,steps:guideSteps,sequential:true};
}

function sewingGuide(doc) {
  return jerseyTshirtGuide(doc)??jumpsuitSewingGuide(doc)??sleepShortsSewingGuide(doc)??wrapSkirtSewingGuide(doc);
}

function guideEdgeLabel(doc,guide,ref) {
  const item=guide.byId.get(ref[0]),length=edgeLength(edges(item,.005)[ref[1]]);
  return `${item.name} · ${tr('Segment {0}',ref[1]+1)} · ${+(length/(10*units[doc.unit])).toFixed(1)} ${tr(doc.unit)}`;
}

function guideAllowance(doc,guide,ref) {
  const value=guide.byId.get(ref[0]).seams[ref[1]]?.millimeters??0;
  return `${+(value/(10*units[doc.unit])).toFixed(1)} ${tr(doc.unit)}`;
}

function guideArtwork(doc,guide,step) {
  const svg=drawing(doc.pieces,doc.studio.markings);
  svg.classList.add('sewing-guide-drawing');
  svg.setAttribute('role','img');svg.setAttribute('aria-label',step.title);
  const lines=[];
  for(const pair of step.joins??[]) {
    const linked=linkedGuideSeam(doc,pair);
    lines.push({ref:pair.a,color:'#2563eb',reverse:!!(linked?.link&&
      !sameGuideEdge(linked.link.a,pair.a)&&linked.link.reverse)});
    lines.push({ref:pair.b,color:'#059669',reverse:!!(linked?.link&&
      sameGuideEdge(linked.link.a,pair.a)&&linked.link.reverse)});
  }
  for(const ref of step.open??[])lines.push({ref,color:'#d97706',reverse:false});
  const defs=svgElement('defs'),scope=`sewing-${crypto.randomUUID()}`;
  for(const [index,line] of lines.entries()) {
    const [id,edgeIndex]=line.ref,item=guide.byId.get(id);
    const path=edges(item,.005)[edgeIndex];
    check(path,tr('Missing sewing edge'));
    const points=(line.reverse?[...path].reverse():path).map(([x,y])=>[x+item.position[0],y+item.position[1]]);
    const markerId=`${scope}-${index}`;
    const marker=svgElement('marker',{id:markerId,orient:'auto',refX:4,refY:3,markerWidth:6,markerHeight:6});
    marker.append(svgElement('path',{d:'M0 0L5 3L0 6Z',fill:line.color}));defs.append(marker);
    svg.append(svgElement('polyline',{points:points.join(' '),fill:'none',stroke:line.color,
      'stroke-width':3,'vector-effect':'non-scaling-stroke','marker-end':`url(#${markerId})`,
      'data-guide-edge':`${id}:${edgeIndex}`}));
  }
  if(lines.length)svg.prepend(defs);
  return svg;
}

export function notchCheckSection(doc,parent,{expandResults=false}={}) {
  const form=foldout(tr('Notch alignment before cutting'),parent);
  const output=el('div',null,form,'notch-check-results');
  const checkNotches=button('',()=>{
    output.replaceChildren();
    const base={pieces:doc.pieces,markings:doc.studio.markings,seams:doc.studio.seams,label:tr('Base pattern')};
    const sizes=[base,...(doc.studio.grade?gradedRows(doc):[])];
    const requireWaist=['jumpsuit','romper'].includes(doc.studio.design?.kind);
    const labels={matched:'Notches aligned',offset:'Notches offset',missing:'Missing or unmatched notches',
      type:'Notch types differ',ease:'Intentional ease: check notches manually',unlinked:'Missing seam link'};
    for(const size of sizes) {
      const byId=new Map(size.pieces.map(p=>[p.id,p]));
      el('h3',size.label,output);
      const rows=notchReport(size.pieces,size.seams,{requireWaist});
      if(!rows.length)note(tr('No paired interior notches to check.'),false,output);
      for(const row of rows) {
        const label=([id,i])=>`${byId.get(id)?.name??id} · ${tr('Segment {0}',i+1)}`;
        const card=el('details',null,output,'tool-group notch-check-card');
        card.open=expandResults;
        const deviation=row.deviation===undefined?'':` · ${+row.deviation.toFixed(2)} mm`;
        el('summary',`${label(row.a)} / ${label(row.b)} · ${tr(labels[row.status])}${deviation}`,card,
          row.status==='matched'?'':'warning');
        card.addEventListener('toggle',guard(()=>{
          if(!card.open||card.querySelector('svg'))return;
          const pieces=[...new Set([byId.get(row.a[0]),byId.get(row.b[0])])].filter(Boolean);
          const refs=[row.a,row.b].filter(([id,i])=>byId.get(id)?.commands.length>i+1);
          if(refs.length)card.append(guideArtwork({...doc,pieces,studio:{...doc.studio,
            markings:size.markings,seams:row.link?[row.link]:[]}}, {byId},
          {title:tr(labels[row.status]),...(refs.length===2?{joins:[row]}:{open:refs})}));
        }));
      }
    }
  },form);
  iconLabel(checkNotches,'Validation',tr('Check notches by size'));
  form.prepend(checkNotches);
}

function guideStepCard(doc,guide,step,index,completed,canStart,editable,onComplete,parent) {
  const card=el('article',null,parent,'sewing-step');
  const header=el('div',null,card,'sewing-step-header');
  const heading=el('h3',`${index+1}. ${step.title}`,header);
  const badge=el('span',null,header,'sewing-step-status');
  note(step.note,false,card);
  card.append(guideArtwork(doc,guide,step));
  let valid=true;
  const joins=(step.joins??[]).map(pair=>{
    const linked=linkedGuideSeam(doc,pair);
    if(!linked?.report.valid)valid=false;
    const allowances=tr('Seam allowance A: {0} · B: {1}',
      guideAllowance(doc,guide,pair.a),guideAllowance(doc,guide,pair.b));
    if(!linked)return [guideEdgeLabel(doc,guide,pair.a),guideEdgeLabel(doc,guide,pair.b),allowances,
      tr('Missing seam link; match these edges in Validation before sewing this step.')];
    const {link,report}=linked;
    return [guideEdgeLabel(doc,guide,pair.a),guideEdgeLabel(doc,guide,pair.b),allowances,
      tr('Residual difference: {0} · intended ease: {1} · tolerance: {2} ({3})',
        +(report.difference/(10*units[doc.unit])).toFixed(1),+(link.ease/(10*units[doc.unit])).toFixed(1),
        +(link.tolerance/(10*units[doc.unit])).toFixed(1),tr(doc.unit))+
        (report.valid?` · ${tr('Compatible')}`:` · ${tr('Outside tolerance')}`)];
  });
  if(joins.length)table([tr('Edge A'),tr('Edge B'),tr('Seam allowance'),tr('Seam check')],joins,card);
  if(step.open?.length)table([tr('Open edge'),tr('Seam allowance')],step.open.map(ref=>
    [guideEdgeLabel(doc,guide,ref),guideAllowance(doc,guide,ref)]),card);
  const status=completed?'complete':!valid||!canStart?'blocked':'ready';
  card.dataset.stepStatus=status;
  badge.textContent=tr({complete:'Complete',blocked:'Blocked',ready:'Ready'}[status]);
  if(!valid)note(tr('Resolve the seam warning in Validation before completing this step.'),true,card)
    .classList.add('sewing-seam-warning');
  if(!canStart)note(tr('Complete the previous operation before continuing.'),true,card);
  const done=input(tr('Done'),completed,'checkbox',card);
  done.disabled=!valid||!canStart||!editable;
  done.onchange=guard(()=>onComplete(step.id,done.checked));
  return {card,heading,status};
}

function customAssemblyGuideCard(doc,change,editable,navigate,parent) {
  const guide=techPackSewingGuide(doc);
  const card=el('section',null,parent,'custom-sewing-guide');
  el('h2',tr('Reusable sewing guide'),card);
  if(!guide) {
    note(tr('Add steps to the Assembly sequence in Tech Pack to create a reusable interactive guide.'),false,card);
    button(tr('Edit Tech Pack assembly sequence'),()=>navigate('Tech pack'),card);
    return;
  }
  note(guide.intro,false,card);
  const progress=doc.studio.tech?.customSewingProgress;
  const saved=progress?.guide===guide.id&&progress.signature===guide.signature?progress:null;
  const completed=new Set((Array.isArray(saved?.completed)?saved.completed:[])
    .filter(id=>guide.steps.some(step=>step.id===id)));
  const label=el('strong',tr('Progress: {0} / {1}',completed.size,guide.steps.length),card);
  label.id='custom-sewing-progress-label';
  const meter=el('progress',null,card,'custom-sewing-progress');
  meter.max=guide.steps.length;meter.value=completed.size;
  meter.setAttribute('aria-labelledby',label.id);
  if(progress)button(tr('Reset custom guide progress'),()=>change(state=>{
    delete state.tech?.customSewingProgress;
  }),card).disabled=!editable;
  for(const [index,step] of guide.steps.entries()) {
    const done=completed.has(step.id),canStart=index===0||completed.has(guide.steps[index-1].id);
    const stepCard=el('article',null,card,'sewing-step custom-sewing-step');
    const header=el('div',null,stepCard,'sewing-step-header');
    el('h3',`${index+1}. ${step.title}`,header);
    el('span',tr(done?'Complete':canStart?'Ready':'Blocked'),header,'sewing-step-status');
    stepCard.dataset.stepStatus=done?'complete':canStart?'ready':'blocked';
    note(step.note,false,stepCard);
    if(step.image) {
      const figure=el('figure',null,stepCard,'custom-sewing-illustration');
      const image=el('img',null,figure);
      image.src=step.image;image.alt=tr('Assembly illustration: {0}',step.title);
      el('figcaption',step.title,figure);
    }
    if(step.url) {
      const tutorial=el('a',tr('Open tutorial: {0}',step.title),stepCard,'custom-sewing-tutorial');
      tutorial.href=step.url;tutorial.target='_blank';tutorial.rel='noopener noreferrer';
    }
    const control=input(tr('Done'),done,'checkbox',stepCard);
    control.disabled=!editable||!canStart;
    control.onchange=guard(()=>{
      const checks=new Set(completed);
      if(control.checked)checks.add(step.id);
      else for(const later of guide.steps.slice(index))checks.delete(later.id);
      change(state=>{
        state.tech??={};
        state.tech.customSewingProgress={
          guide:guide.id,signature:guide.signature,
          completed:guide.steps.filter(item=>checks.has(item.id)).map(item=>item.id)
        };
      });
    });
  }
}

function printAssemblyTemplates(doc) {
  const report=el('div',null,document.body,'print-report sewing-template-print'),bar=el('div',null,report,'bar');
  button(tr('Print / PDF'),()=>window.print(),bar);
  button(tr('Close document'),()=>report.remove(),bar);
  el('h1',tr('Full-scale sewing templates'),report);
  note(tr('Print at 100% with printer scaling, headers and margins disabled. Measure the 50 × 50 mm calibration square before cutting. Pattern pages include their construction marks, notches and grainlines.'),true,report);
  const sheets=el('div',null,report,'print-sheets'),style=el('style','',report);
  const plan=printPlan(doc,{scope:'all',paper:'A4',margin:12,overlap:10,allowances:true,
    markings:true,names:true,calibration:true,scale:1});
  renderSheets(plan,sheets,style);
  sheets.firstElementChild?.classList.add('current');
}

function elasticCalculator(doc,guide,change,editable,parent) {
  const card=el('section',null,parent,'sewing-tool elastic-calculator');
  el('h3',tr('Elastic length calculator'),card);
  const model=doc.studio.models.find(item=>item.id===doc.studio.modelId)??doc.studio.models[0];
  const body=dimensions(model,0,'sleepshorts');
  const progress=doc.studio.tech?.sewingProgress;
  const setup=progress?.guide===guide.id&&progress.signature===guide.signature?progress.setup??{}:{};
  const relaxed=lengthInput(tr('Comfortable elastic circumference after joining'),Number(setup.elasticRelaxed)||body.waist,doc.unit,card);
  const join=lengthInput(tr('Elastic joining overlap'),Number(setup.elasticJoin)||20,doc.unit,card);
  const maxStretch=input(tr('Maximum stretch tested (%)'),Number(setup.elasticStretch)||60,'number',card);
  maxStretch.min=0;maxStretch.max=500;maxStretch.step=1;
  const output=el('div',null,card,'elastic-result');
  function calculate() {
    output.replaceChildren();
    const circumference=relaxed.mm,overlap=join.mm,stretch=maxStretch.valueAsNumber;
    check(Number.isFinite(circumference)&&circumference>0,tr('Enter a positive elastic circumference.'));
    number(overlap,tr('Elastic joining overlap'),0,1000);
    number(stretch,tr('Maximum stretch tested'),0,500);
    const cut=circumference+overlap,required=Math.max(0,(body.hip/circumference-1)*100);
    table([tr('Item'),tr('Estimate')],[
      [tr('Elastic cut length'),formatPrototypeLength(cut,doc.unit)],
      [tr('Estimated stretch to pass the hips'),`${required.toFixed(1)}%`],
      [tr('Available stretch tested'),`${stretch.toFixed(1)}%`],
      [tr('Result'),required<=stretch?tr('Within tested stretch'):tr('Test fit or use different elastic')]
    ],output);
    note(tr('Estimate only: stretch the elastic on a scrap and test the finished waist on the wearer before closing the casing.'),true,output);
  }
  const save=()=>{
    calculate();
    change(state=>{
      state.tech??={};
      const saved=state.tech.sewingProgress;
      const next=saved?.guide===guide.id&&saved.signature===guide.signature?
        structuredClone(saved):{guide:guide.id,signature:guide.signature,completed:[]};
      next.setup??={};
      next.setup.elasticRelaxed=String(relaxed.mm);
      next.setup.elasticJoin=String(join.mm);
      next.setup.elasticStretch=String(maxStretch.valueAsNumber);
      state.tech.sewingProgress=next;
    });
  };
  relaxed.node.onchange=guard(save);join.node.onchange=guard(save);maxStretch.onchange=guard(save);
  for(const field of [relaxed.node,join.node,maxStretch])field.disabled=!editable;
  calculate();
}

export function fabricFinishAdvice(fabric) {
  const {stretch}=threadFit(fabric);
  if(stretch)return {finish:'overlock',seam:tr('Four-thread overlock seam'),
    needle:tr('Jersey ballpoint 75/11'),thread:tr('Polyester thread Tex 24–30'),
    stitch:tr('Four-thread overlock; test stretch recovery')};
  if(fabric.gsm>=300)return {finish:'flatfell',seam:tr('Flat-felled seam or reinforced overlock'),
    needle:tr('Jeans needle 100/16'),thread:tr('Strong polyester thread Tex 40'),
    stitch:tr('Straight stitch 3 mm; test thickness at intersections')};
  if(fabric.gsm<120)return {finish:'french',seam:tr('French seam or narrow bound edge'),
    needle:tr('Microtex 70/10'),thread:tr('Fine polyester thread Tex 18–24'),
    stitch:tr('Straight stitch 2–2.5 mm; test puckering')};
  return {finish:'overlock',seam:tr('Overlock or enclosed zigzag edge'),
    needle:tr('Universal needle 80/12'),thread:tr('All-purpose polyester thread Tex 27–35'),
    stitch:tr('Straight stitch 2.5–3 mm; test seam strength')};
}

function fabricFinishCard(doc,change,editable,parent) {
  const fabric=doc.studio.fabrics?.find(item=>item.id===doc.studio.fabricId);
  if(!fabric)return;
  const card=el('section',null,parent,'sewing-tool finish-library');
  el('h3',tr('Fabric-aware finish library'),card);
  const advice=fabricFinishAdvice(fabric),saved=doc.studio.tech?.finishChoices?.[fabric.id]??advice;
  note(tr('Suggestions use fabric stretch and weight as a starting point. Verify the manufacturer’s needle and thread guidance and test on a scrap.'),false,card);
  el('p',tr('Suggested seam: {0}',advice.seam),card);
  const finishes={overlock:tr('Overlock'),french:tr('French seam'),bound:tr('Bound seam'),
    flatfell:tr('Flat-felled seam'),cover:tr('Coverstitch hem'),zigzag:tr('Zigzag finish')};
  const finish=select(tr('Chosen finish'),finishes,saved.finish??advice.finish,null,card);
  const needle=input(tr('Needle specification'),saved.needle??advice.needle,'text',card);
  const thread=input(tr('Thread specification'),saved.thread??advice.thread,'text',card);
  const stitch=input(tr('Stitch setting to test'),saved.stitch??advice.stitch,'text',card);
  for(const field of [needle,thread,stitch]){field.maxLength=120;field.disabled=!editable;}
  finish.disabled=!editable;
  button(tr('Save finish selection'),()=>change(state=>{
    state.tech??={};state.tech.finishChoices??={};
    state.tech.finishChoices[fabric.id]={finish:finish.value,needle:needle.value.trim(),
      thread:thread.value.trim(),stitch:stitch.value.trim(),updatedAt:new Date().toISOString()};
  }),card).disabled=!editable;
}

function fabricScrapCard(doc,change,editable,allowExport,parent) {
  const card=el('section',null,parent,'sewing-tool fabric-scrap-card');
  const heading=el('h3',tr('Thread and seam quality check'),card);
  heading.tabIndex=-1;
  el('h4',tr('Compare stitches on a fabric scrap'),card);
  note(tr('Use two scraps from the actual fabric. Change one machine setting at a time; follow the fabric, needle and machine manufacturers’ instructions.'),false,card);
  const fabricId=doc.studio.fabricId??'';
  const fabric=doc.studio.fabrics?.find(item=>item.id===fabricId);
  const baseline=threadFit(fabric);
  if(fabric) {
    el('strong',`${fabric.name} · ${fabric.gsm} g/m²`,card);
    note(tr('Warp stretch: {0}% · Weft stretch: {1}%',fabric.stretchWarp??0,fabric.stretchWeft??0),false,card);
    note(tr('Indicative assembly range: Tex {0}–{1}. Confirm stitch formation, seam opening and stretch on the actual layers.',
      baseline.min,baseline.max),false,card);
  }
  const threads=threadCatalog(doc.studio.workshop.threadCatalog);
  const selected=projectThread(doc.studio,threads);
  const sizes=[patternDesignation(doc.studio)?.label,...(gradeReference(doc)?doc.studio.grade.labels:[])]
    .filter(Boolean);
  const saved=doc.studio.tech?.fabricTests?.find(item=>item.fabricId===fabricId);
  const samples=structuredClone(saved?.samples??[{},{}].map(()=>({
    needle:'',thread:'',stitch:'',tension:'',pressing:'',result:'untested',notes:''
  })));
  const fields=[
    ['needle','Needle',120],['thread','Thread',120],['stitch','Stitch',120],
    ['tension','Tension',120],['pressing','Pressing',200],['notes','Sample notes',500]
  ];
  const rows=[];
  const swatches=el('div',null,card,'fabric-scrap-samples');
  function persist(index,settings) {
    change(state=>{
      state.tech??={};
      state.tech.fabricTests??=[];
      let record=state.tech.fabricTests.find(item=>item.fabricId===fabricId);
      if(!record) {
        record={fabricId,samples:[{},{}].map(()=>({
          needle:'',thread:'',stitch:'',tension:'',pressing:'',result:'untested',notes:''
        }))};
        state.tech.fabricTests.push(record);
      }
      const current=record.samples[index];
      if(Object.entries(settings).some(([key,value])=>!['result','notes'].includes(key)&&(current[key]??'')!==value))
        current.result='untested';
      Object.assign(current,settings);
    });
  }
  for(let i=0;i<2;i++) {
    const sample=el('fieldset',null,swatches,'fabric-scrap-sample');
    el('legend',tr('Sample {0}',i+1),sample);
    const prior=samples[i];
    const size=select(tr('Garment size'),Object.fromEntries([
      ['',tr('Not specified')],...[...new Set([...sizes,prior.size].filter(Boolean))].map(label=>[label,label])
    ]),prior.size??'',value=>persist(i,{size:value}),sample);
    size.disabled=!editable;
    const picker=select(tr('Thread profile'),{'':tr('Not specified'),...Object.fromEntries(
      threads.map(thread=>[thread.id,threadSpecification(thread)]))},
      (saved?threads.find(thread=>thread.id===prior.threadProfileId&&
        (thread.example||threadSpecification(thread)===prior.thread)):selected)?.id??'',null,sample);
    const assessment=el('div',null,sample,'thread-fit');
    assessment.setAttribute('role','status');
    const apply=button(tr('Apply thread profile'),()=>{
      const thread=threads.find(item=>item.id===picker.value);
      check(thread,tr('Choose a thread profile'));
      persist(i,{threadProfileId:thread.id,thread:threadSpecification(thread),
        ...(thread.needle?{needle:thread.needle}:{})});
    },sample);
    const refresh=()=>{
      const thread=threads.find(item=>item.id===picker.value);
      assessment.replaceChildren();
      apply.disabled=!editable||!thread;
      if(!thread)return;
      el('small',threadTypes[thread.type],assessment);
      const fit=threadFit(fabric,thread);
      if(fit) {
        const messages={
          special:tr('Special-purpose thread: check its intended use and machine placement.'),
          fine:tr('Finer than the starting range. Check seam opening and thread breakage.'),
          heavy:tr('Heavier than the starting range. Check puckering and needle marks.'),
          range:tr('Within the starting range. A physical test is still required.')
        };
        note(messages[fit.assessment],fit.assessment!=='range',assessment);
        if(fit.stretch)
          note(tr('Stretch fabric: check that the sewn seam stretches and recovers without breaking.'),false,assessment);
      }
      if(thread.needle)el('small',`${tr('Needle specification')}: ${thread.needle}`,assessment);
    };
    picker.onchange=guard(refresh);refresh();
    const controls={size};
    for(const [key,label,max] of fields) {
      controls[key]=input(tr(label),samples[i][key]??'','text',sample);
      controls[key].maxLength=max;controls[key].disabled=!editable;
      controls[key].onchange=guard(()=>persist(i,{[key]:controls[key].value,
        ...(key==='thread'?{threadProfileId:''}:{})}));
    }
    controls.result=select(tr('Test result'),fabricTestOutcomes,samples[i].result??'untested',null,sample);
    controls.result.disabled=!editable;
    controls.result.onchange=guard(()=>persist(i,{result:controls.result.value}));
    rows.push({controls});
  }
  if(allowExport)button(tr('Print fabric-scrap comparison'),()=>{
    const report=el('div',null,document.body,'print-report fabric-scrap-print'),bar=el('div',null,report,'bar');
    button(tr('Print / PDF'),()=>window.print(),bar);button(tr('Close document'),()=>report.remove(),bar);
    el('h1',tr('Fabric-scrap comparison'),report);
    el('p',tr('Garment: {0} · Fabric: {1}',doc.garment_name,fabric?.name??tr('Not specified')),report);
    table([tr('Setting'),tr('Sample 1'),tr('Sample 2')],[
      [tr('Garment size'),...rows.map(row=>row.controls.size.value||tr('Not specified'))],
      ...fields.map(([key,label])=>[tr(label),...rows.map(row=>row.controls[key].value||'________________')]),
      [tr('Test result'),...rows.map(row=>tr(fabricTestOutcomes[row.controls.result.value]))]
    ],report);
    note(tr('Record the preferred setting only after checking stitching, stretch recovery and pressing on the fabric.'),false,report);
  },card);
  return heading;
}

function sewingEdgeComparator(doc,parent) {
  if(doc.pieces.length<2)return;
  const card=el('section',null,parent,'sewing-tool edge-comparator');
  el('h3',tr('Compare sewing edges'),card);
  note(tr('Select the two edges to compare. Length and existing notch positions are checked without changing the saved seam map.'),false,card);
  const byId=new Map(doc.pieces.map(item=>[item.id,item]));
  const paths=new Map(doc.pieces.map(item=>[item.id,edges(item,.005)]));
  const left=select(tr('Piece A'),choices(doc.pieces),doc.pieces[0].id,null,card);
  const edgeA=select(tr('Edge A'),{},'',null,card);
  const right=select(tr('Piece B'),choices(doc.pieces),doc.pieces[1].id,null,card);
  const edgeB=select(tr('Edge B'),{},'',null,card);
  const reverse=input(tr('Reverse edge B'),false,'checkbox',card);
  const ease=lengthInput(tr('Ease on A'),0,doc.unit,card);
  const tolerance=lengthInput(tr('Tolerance limit'),2,doc.unit,card);
  const output=el('div',null,card,'edge-comparison-result');
  function load(control,id,prior) {
    control.replaceChildren();
    paths.get(id).forEach((line,index)=>{
      const length=edgeLength(line);
      if(length>0)el('option',`${index+1} · ${formatPrototypeLength(length,doc.unit)}`,control).value=index;
    });
    if([...control.options].some(option=>Number(option.value)===prior))control.value=prior;
  }
  function refresh() {
    load(edgeA,left.value,Number(edgeA.value));
    load(edgeB,right.value,Number(edgeB.value));
  }
  left.onchange=right.onchange=guard(refresh);
  refresh();
  button(tr('Compare selected edges'),()=>{
    output.replaceChildren();
    const a=[left.value,Number(edgeA.value)],b=[right.value,Number(edgeB.value)];
    number(ease.mm,tr('Ease'),-100,100);
    number(tolerance.mm,tr('Tolerance limit'),0,100);
    const report=seamReport(doc.pieces,[{a,b,ease:ease.mm,tolerance:tolerance.mm,reverse:reverse.checked}])[0];
    const marks=notchReport(doc.pieces,[{a,b,ease:ease.mm,tolerance:tolerance.mm,reverse:reverse.checked}]);
    table([tr('Measure'),tr('Result')],[
      [tr('Edge A length'),formatPrototypeLength(edgeLength(paths.get(a[0])[a[1]]),doc.unit)],
      [tr('Edge B length'),formatPrototypeLength(edgeLength(paths.get(b[0])[b[1]]),doc.unit)],
      [tr('Length difference'),formatPrototypeLength(edgeLength(paths.get(a[0])[a[1]])-
        edgeLength(paths.get(b[0])[b[1]]),doc.unit)],
      [tr('Residual difference'),formatPrototypeLength(report.difference,doc.unit)],
      [tr('Length check'),report.valid?tr('Compatible'):tr('Outside tolerance')],
      [tr('Notch check'),marks.length?tr(marks[0].status):tr('No paired notches on these edges')],
      [tr('Orientation'),report.flipped?tr('Possible reversal'):reverse.checked?tr('Reversed'):tr('Forward')]
    ],output);
    const pair={a,b};
    output.append(guideArtwork(doc,{byId},{title:tr('Compared edges'),joins:[pair]}));
  },card);
}

function printSewingGuide(doc,guide,completed,setup={}) {
  const report=el('div',null,document.body,'print-report sewing-print'),bar=el('div',null,report,'bar');
  button(tr('Print / PDF'),()=>window.print(),bar);
  button(tr('Close document'),()=>report.remove(),bar);
  el('h1',guide.title,report);
  el('p',guide.intro,report);
  if(guide.setup)table([tr('Workshop setting'),tr('Value')],guide.setup.map(([id,label])=>
    [tr(label),setup[id]||'—']),report);
  el('p',tr('Progress: {0} / {1}',completed.size,guide.steps.length),report);
  for(const [index,step] of guide.steps.entries()) {
    const card=el('article',null,report,'assembly-step');
    el('h2',`${index+1}. ${step.title} · ${completed.has(step.id)?tr('Done'):tr('Pending')}`,card);
    note(step.note,false,card);card.append(guideArtwork(doc,guide,step));
    const joins=(step.joins??[]).map(pair=>{
      const linked=linkedGuideSeam(doc,pair);
      if(!linked)return [guideEdgeLabel(doc,guide,pair.a),guideEdgeLabel(doc,guide,pair.b),tr('Missing seam link')];
      return [guideEdgeLabel(doc,guide,pair.a),guideEdgeLabel(doc,guide,pair.b),
        tr('Residual difference: {0} · intended ease: {1} · tolerance: {2} ({3})',
          +(linked.report.difference/(10*units[doc.unit])).toFixed(1),
          +(linked.link.ease/(10*units[doc.unit])).toFixed(1),
          +(linked.link.tolerance/(10*units[doc.unit])).toFixed(1),tr(doc.unit))];
    });
    if(joins.length)table([tr('Edge A'),tr('Edge B'),tr('Seam check')],joins,card);
    if(step.open?.length)table([tr('Open edge'),tr('Seam allowance')],step.open.map(ref=>
      [guideEdgeLabel(doc,guide,ref),guideAllowance(doc,guide,ref)]),card);
  }
  el('style','@page{size:A4 portrait;margin:12mm}',report);
}

export function sewingGuidePage(doc,{view,sidebar,change,navigate,displayUnits,allowExport=true}) {
  view.className='sewing-guide';
  const indexList=el('ol',null,sidebar,'sewing-index');
  indexList.setAttribute('aria-label',tr('Sewing operations'));
  const jumpTo=heading=>{
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'start'});
  };
  function render() {
    view.replaceChildren();indexList.replaceChildren();
    const state=doc.studio,editable=allowed(state,'edit'),guide=sewingGuide(doc);
    indexList.hidden=!guide;
    const overview=el('div',null,view,'production-overview');
    el('h2',guide?.title??tr('Sewing'),overview);
    const actions=el('div',null,overview,'production-actions');
    const quickAction=(label,icon,run)=>{
      const control=button('',run,actions);
      iconLabel(control,icon,tr(label));
      return control;
    };
    const tools=()=>{
      const panel=foldout(tr('Sewing tools'),view);
      quickAction('Sewing tools','Sewing',()=>{
        panel.parentElement.open=true;
        jumpTo(panel.previousElementSibling);
      });
      sewingEdgeComparator(doc,panel);
      const quality=fabricScrapCard(doc,change,editable,allowExport,panel);
      quickAction('Thread and seam quality check','Validation',()=>{
        panel.parentElement.open=true;
        jumpTo(quality);
      });
      fabricFinishCard(doc,change,editable,panel);
      if(guide?.id===tshirtGuideId)prototypeCheckSection(doc,guide,change,allowExport,panel);
    };
    if(!guide) {
      note(tr(state.design?.kind==='tshirt'||['jumpsuit','romper'].includes(state.design?.kind)?
        'Generated pattern pieces are missing. Rebuild the pattern before using this checklist.':
        'No guided sewing workflow is available for this garment yet.'),true,overview);
      if(doc.pieces.length) {
        const figure=el('figure',null,view,'sewing-piece-overview');
        el('figcaption',tr('Pattern preview'),figure);
        const artwork=drawing(doc.pieces,state.markings);
        artwork.setAttribute('role','img');
        artwork.setAttribute('aria-label',tr('Pattern preview'));
        figure.append(artwork);
        const pieces=el('ul',null,figure,'sewing-piece-legend');
        for(const piece of doc.pieces)el('li',piece.name,pieces);
      }
      quickAction('2D pattern','2D pattern',()=>navigate('2D pattern'));
      if(allowExport)quickAction('Print sewing templates at full scale','print',()=>printAssemblyTemplates(doc));
      customAssemblyGuideCard(doc,change,editable,navigate,view);
      tools();
      return;
    }
    const progress=state.tech?.sewingProgress;
    const hasProgress=progress?.guide===guide.id&&progress.signature===guide.signature;
    const completed=new Set(hasProgress?progress.completed:[]);
    const setup=hasProgress?progress.setup??{}:{},next=guide.steps.find(step=>!completed.has(step.id));
    note(guide.intro,false,overview);
    const count=el('strong',tr('Progress: {0} / {1}',completed.size,guide.steps.length),overview);
    count.id='sewing-progress-label';
    const meter=el('progress',null,overview,'sewing-progress');
    meter.max=guide.steps.length;meter.value=completed.size;
    meter.setAttribute('aria-labelledby',count.id);
    note(next?tr('Next operation: {0}',next.title):tr('All sewing operations are complete.'),false,overview);
    overview.append(actions);
    let nextHeading;
    if(next)quickAction('Go to next operation','Sewing',()=>jumpTo(nextHeading)).className='active';
    if(allowExport)quickAction('Print sewing guide','print',()=>printSewingGuide(doc,guide,completed,setup));
    if(allowExport)quickAction('Print sewing templates at full scale','print',()=>printAssemblyTemplates(doc));
    quickAction('Open seam validation','Validation',()=>navigate('Validation'));
    if(hasProgress)button(tr('Reset progress'),()=>change(current=>{delete current.tech?.sewingProgress;}),actions).disabled=!editable;
    if(guide.setup) {
      const card=el('section',null,view,'sewing-setup');
      el('h3',tr('Machine setup'),card);
      note(tr('Record the machine, stitch and needle settings tested on a fabric scrap.'),false,card);
      for(const [id,label,maxLength] of guide.setup) {
        const field=id==='notes'?editor(tr(label),setup[id]??'',card):
          input(tr(label),setup[id]??'','text',card);
        field.maxLength=maxLength;field.disabled=!editable;
        field.onchange=guard(()=>{
          change(current=>{
            current.tech??={};
            const saved=current.tech.sewingProgress;
            const next=saved?.guide===guide.id&&saved.signature===guide.signature?
              structuredClone(saved):{guide:guide.id,signature:guide.signature,completed:[]};
            next.setup??={};
            next.setup[id]=field.value;
            current.tech.sewingProgress=next;
          });
        });
      }
    }
    if(guide.id===sleepShortsGuideId)elasticCalculator(doc,guide,change,editable,view);
    for(const [index,step] of guide.steps.entries()) {
      const canStart=!guide.sequential||index===0||completed.has(guide.steps[index-1].id);
      const {card,heading,status}=guideStepCard(doc,guide,step,index,completed.has(step.id),canStart,editable,(id,done)=>{
        change(current=>{
          current.tech??={};
          const saved=current.tech.sewingProgress;
          const next=saved?.guide===guide.id&&saved.signature===guide.signature?
            structuredClone(saved):{guide:guide.id,signature:guide.signature,completed:[]};
          const completedSteps=new Set(next.completed);
          if(done)completedSteps.add(id);
          else {
            const index=guide.steps.findIndex(step=>step.id===id);
            for(const step of guide.sequential?guide.steps.slice(index):[guide.steps[index]])
              completedSteps.delete(step.id);
          }
          next.completed=guide.steps.filter(step=>completedSteps.has(step.id)).map(step=>step.id);
          current.tech.sewingProgress=next;
        });
      },view);
      heading.tabIndex=-1;
      const link=button(step.title,()=>jumpTo(heading),el('li',null,indexList));
      if(step===next) {
        nextHeading=heading;
        card.setAttribute('aria-current','step');
        link.setAttribute('aria-current','step');
        el('span',tr('Next'),link);
      } else if(completed.has(step.id)) {
        el('span',tr('Complete'),link);
      } else if(status==='blocked')el('span',tr('Blocked'),link);
    }
    customAssemblyGuideCard(doc,change,editable,navigate,view);
    tools();
  }
  displayUnits(render);
}
