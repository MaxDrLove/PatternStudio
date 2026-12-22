import {tr} from './i18n.js';
import {check,units,fields,patternDesignation,validateMeasurements,text,unique} from './library.js';
import {grade,options,dimensions,dimensionsFromMeasurements,construct,retainFinishes,circumferenceKeys} from './construction.js';
import {refreshNotches} from './formula.js';
import {area,contour,edges,edgeLength,bounds,distance} from './geometry.js';
import {cutSpec} from './cutting.js';

export const nativeEase={fitted:0,standard:40,loose:100};

export function patternSource(doc,measurements) {
  const s=doc.studio,body=s.models.find(m=>m.id===s.modelId);
  const ease=s.resolved?.ease??nativeEase[doc.ease];
  const base=measurements===undefined?dimensions(body,ease):
    dimensionsFromMeasurements(validateMeasurements(measurements),ease);
  return {base,pieces:doc.pieces,
    seams:s.seams,markings:s.markings,options:{...options,ease}};
}

export function freeDesign(doc) {
  const s=doc.studio,source=structuredClone(patternSource(doc));
  const {variables,increments,aliases}=s.design?.script??{};
  return {kind:'custom',options:source.options,source,script:{variables,increments,aliases},restricted:!!s.restricted};
}

// Native editing changes the live pieces, not the embedded drafting recipe.
// Keep sheet translations out of this key: they don't affect a cutting layout.
function geometryEntry(p) {
  const commands=p.commands.map(c=>[c.type,c.p1,c.p2,c.p3]);
  const seams=p.seams.map(({millimeters,corner})=>({millimeters,corner}));
  const notches=p.notches.map(({type,position,label})=>({type,position,label}));
  return [p.id,commands,{seams,grain_start:p.grain_start,grain_end:p.grain_end,notches,
    grain_ways:p.grain_ways??2,cut_instruction:p.cut_instruction,layer:p.layer}];
}
export const geometryKey=doc=>JSON.stringify(doc.pieces.map(geometryEntry));

function previousFinishes(row,current) {
  if(!Array.isArray(row[2]))return row[2];
  // Older projects recorded only margin values, grain endpoints and notch positions.
  const [,,values,grain_start,grain_end,marks]=row;
  const seams=values.map((millimeters,i)=>({millimeters,corner:current.seams[i]?.corner}));
  const notches=marks.map(([type,position],i)=>({type,position,label:current.notches[i]?.label}));
  return {...current,seams,grain_start,grain_end,notches};
}

export function reconcileNative(doc) {
  const s=doc.studio;
  if(!s?.geometry)return;
  const entries=doc.pieces.map(geometryEntry),key=JSON.stringify(entries);
  if(key===s.geometry)return;
  const rows=JSON.parse(s.geometry);
  check(Array.isArray(rows)&&rows.every(r=>Array.isArray(r)&&Array.isArray(r[1])),tr('Invalid geometry reference'));
  const previous=new Map(rows.map(row=>[row[0],row]));
  const ids=new Set(doc.pieces.map(p=>p.id));
  const outlines=new Set([...previous.keys()].filter(id=>!ids.has(id)));
  const reindexed=new Set(outlines),margins=new Set();
  const different=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
  let finishesChanged=false;
  for(const [i,[id,commands,current]] of entries.entries()) {
    const old=previous.get(id);
    if(!old||different(old[1],commands)) {
      outlines.add(id);
      if(!old||different(old[1].map(c=>c[0]),commands.map(c=>c[0])))reindexed.add(id);
      continue;
    }
    const before=previousFinishes(old,current);
    if(!different(before,current))continue;
    finishesChanged=true;
    if(different(before.seams,current.seams))margins.add(id);
    const piece=doc.pieces[i];
    if(s.design)retainFinishes(s.design,{...piece,...before},{...piece,...current},[],[]);
  }
  s.geometry=key;
  if(!outlines.size&&!finishesChanged)return;
  s.layout=null;s.layouts=[];
  const keep=m=>ids.has(m.piece)&&!(m.boundary&&(margins.has(m.piece)||outlines.has(m.piece)));
  s.markings=s.markings.filter(keep);
  if(outlines.size) {
    s.seams=s.seams.filter(({a,b})=>!reindexed.has(a[0])&&!reindexed.has(b[0]));
    s.rules=s.rules.filter(r=>!reindexed.has(r.piece));
    for(const m of s.markings)if(reindexed.has(m.piece))delete m.spec;
    for(const [name,list] of Object.entries(s.groups??{}))s.groups[name]=list.filter(id=>ids.has(id));
    if(s.design)s.design=freeDesign(doc);
    s.nativeEdits=true;
  } else if(s.design?.source) {
    s.design.source.markings=s.design.source.markings.filter(keep);
  }
  refreshNotches(doc.pieces,s.markings,s.models.find(m=>m.id===s.modelId),s.design?.script);
}

export function gradedRows(doc,settings=doc.studio.grade,rules=doc.studio.rules) {
  const s=doc.studio;
  const chart=s.catalog.standards.find(c=>c.id===settings?.chart);
  check(chart&&(!settings.version||settings.version===chart.version),tr('Grading chart missing or changed'));
  const body=s.models.find(m=>m.id===s.modelId);
  const design=s.design??{kind:'custom',source:patternSource(doc)};
  const result=grade(body,chart,settings.labels,{...design,options:design.options??design.source.options},rules,settings.dims);
  for(const row of result) {
    row.kind=design.kind;
    row.pomTrusted=design.kind!=='custom';
    row.designation={id:chart.id,version:chart.version,source:chart.source,status:chart.status,
      region:chart.region,family:chart.family,label:row.label};
    for(const p of row.pieces) {
      const original=doc.pieces.find(item=>item.id===p.id);
      check(original,tr('Reference piece missing: {0}',p.name));
      p.position=[...original.position];
    }
    for(const mark of row.markings)if(mark.kind==='label')
      mark.text=mark.text.replaceAll('{size}',row.label);
    row.customPOM=(s.customMeasures??[]).map(definition=>{
      const piece=row.pieces.find(item=>item.id===definition.piece);
      const segment=customMeasureSegment(piece,definition);
      const edge=segment<0?null:edges(piece,.002)[segment];
      return {id:definition.id,name:definition.name,
        value:edge?edgeLength(edge):undefined};
    });
  }
  return result;
}

export function baseSizeRow(doc) {
  const s=doc.studio,designation=patternDesignation(s);
  const row={pieces:doc.pieces,markings:s.markings,seams:s.seams,designation};
  // Unlike a locally graded size, a CAD import has no resolved body-to-pattern construction.
  if(s.patternSize!==undefined&&!s.resolved)return {...row,label:designation?.label??tr('Size not specified')};
  const model=s.models?.find(m=>m.id===s.modelId);
  const ease=s.resolved?.ease??s.design?.options?.ease;
  const generated=s.resolved&&model&&s.design&&s.design.kind!=='custom'&&!s.nativeEdits?
    construct(model,s.design):null;
  const pomTrusted=!!generated&&geometryKey({...doc,pieces:generated.pieces})===geometryKey(doc)&&
    JSON.stringify(generated.markings)===JSON.stringify(s.markings);
  return {...row,kind:s.design?.kind,pomTrusted,label:designation?.label??tr('Made to measure'),body:model?.measurements,
    finished:model&&ease!==undefined?dimensions(model,ease,s.design?.kind):undefined};
}

export function measurePiece(p,unit) {
  check(Object.hasOwn(units,unit),tr('Invalid measurement unit'));
  const factor=10*units[unit],outline=contour(p,.002),box=bounds(outline);
  const segments=edges(p,.002).map(edge=>edgeLength(edge)/factor);
  return {width:box.w/factor,height:box.h/factor,perimeter:segments.reduce((a,b)=>a+b,0),
    area:Math.abs(area(outline))/factor**2,segments};
}

export function customMeasureSegment(piece,definition) {
  if(!piece||!definition?.startNodeId||!definition?.endNodeId||
    definition.startNodeId===definition.endNodeId)return -1;
  const commands=piece.commands??[];
  for(let i=0;i<commands.length-1;i++) {
    const start=commands[i],end=commands[i+1]?.type==='Z'?commands[0]:commands[i+1];
    if(start?.nodeId===definition.startNodeId&&end?.nodeId===definition.endNodeId)return i;
  }
  return -1;
}

export function validateCustomMeasures(definitions) {
  if(definitions===undefined)return;
  check(Array.isArray(definitions)&&definitions.length<=100&&definitions.every(item=>
    item&&typeof item==='object'&&!Array.isArray(item)),tr('Invalid custom measurements'));
  unique(definitions,'id');unique(definitions,'name');
  for(const item of definitions) {
    for(const [value,label,max] of [[item.id,tr('Custom measurement ID'),100],
      [item.name,tr('Measurement name'),80],[item.piece,tr('Piece'),100]]) {
      text(value,label);
      check(value.length<=max,tr('Invalid custom measurements'));
    }
    const hasStart=item.startNodeId!==undefined,hasEnd=item.endNodeId!==undefined;
    check(hasStart===hasEnd,tr('Invalid custom measurement anchor'));
    if(hasStart) {
      text(item.startNodeId,tr('Custom measurement anchor'));
      text(item.endNodeId,tr('Custom measurement anchor'));
      check(item.startNodeId.length<=100&&item.endNodeId.length<=100,tr('Invalid custom measurement anchor'));
    }
  }
}

// Measure the authored stitching lines, not the nominal body + ease targets.
// Only report landmarks with a known construction and cutting method.
export function garmentMeasures({kind,pieces,markings=[],body,pomTrusted=false}) {
  const values={};
  if(!pomTrusted||!kind||kind==='custom')return values;
  const find=id=>pieces.find(p=>p.id===id);
  if(kind==='beanie') {
    const band=find('band');
    if(band?.commands.length===8)values.head=edges(band,.002).slice(0,4).reduce((sum,e)=>sum+edgeLength(e),0);
    return values;
  }
  const pair=[find('front'),find('back')];
  if(pair.some(p=>!p))return values;
  const expectedEdges={
    pants:6,jeans:6,leggings:6,joggers:6,shorts:6,underwear:6,skirt:5,
    shirt:7,tshirt:7,dress:7,jacket:7,coat:7,sportswear:7,workwear:7,hoodie:7,swimsuit:8
  }[kind];
  if(!expectedEdges)return values;
  const validShape=p=>{
    if(!Array.isArray(p?.commands)||p.commands.length!==expectedEdges+1||
      !Array.isArray(p.seams)||p.seams.length!==expectedEdges||
      typeof p.cut_instruction!=='string')return false;
    const commands=p.commands;
    if(commands[0]?.type!=='M'||commands.at(-1)?.type!=='Z')return false;
    return commands.slice(0,-1).every(command=>{
      const keys=command.type==='C'?['p1','p2','p3']:command.type==='Q'?['p1','p2']:
        ['M','L'].includes(command.type)?['p1']:[];
      return keys.length>0&&keys.every(key=>Array.isArray(command[key])&&command[key].length===2&&
        command[key].every(value=>Number.isFinite(value)&&Math.abs(value)<1e6));
    })&&(/^\s*(?:cut|couper|cortar|schneide)\s+\d+\s*x\b/i.test(p.cut_instruction)||
      /^\s*\d+\s*x\b/i.test(p.cut_instruction)||
      /\b(pli|fold|doblez|stoffbruch)\b/i.test(p.cut_instruction));
  };
  if(!pair.every(validShape)||!Array.isArray(markings))return values;
  const sides=pair.map(p=>{
    const spec=cutSpec(p,markings),lines=edges(p,.002);
    const center=spec.fold?lines[spec.foldEdge]:markings.find(m=>m.piece===p.id&&m.kind==='fold')?.points;
    return {lines,center,count:spec.copies*(spec.fold?2:1)};
  });
  if(!sides.every(s=>s.count===2&&s.lines.length===expectedEdges&&
    s.lines.every(line=>line.every(point=>point.every(Number.isFinite)))))return values;
  if(kind==='skirt'||expectedEdges>=7) {
    if(!sides.every(s=>s.center?.length===2&&distance(...s.center)>.01))return values;
  }
  const across=i=>sides.reduce((sum,{lines,center})=>{
    const [[a,b],[c,d]]=center,[x,y]=lines[i].at(-1);
    return sum+2*Math.abs((x-a)*(d-b)-(y-b)*(c-a))/distance(...center);
  },0);
  const hasCenter=sides.every(({center})=>center?.length===2&&distance(...center)>.01);
  if(['pants','jeans','leggings','joggers','shorts','underwear','skirt'].includes(kind)) {
    if(kind!=='joggers')values.waist=sides.reduce((sum,s)=>sum+2*edgeLength(s.lines[0]),0);
    if(kind==='skirt'&&hasCenter)values.hip=across(1);
    if(['pants','jeans','leggings'].includes(kind))values.inseam=edgeLength(sides[0].lines[2]);
  } else if(hasCenter&&sides.every(s=>s.lines.length>=7)) {
    values[kind!=='swimsuit'&&body?.chest>body?.bust?'chest':'bust']=across(2);
    values.waist=across(3);
    if(kind==='swimsuit')values.hip=across(4);
    const sleeve=find('sleeve-pair');
    if(sleeve?.commands.length===6) {
      const lines=edges(sleeve,.002);
      values.upper_arm=distance(lines[0][0],lines[1].at(-1));
    }
  }
  return values;
}

export function pomTable(rows,unit,detail=false) {
  check(rows.length,tr('No sizes for the measurement table'));
  const table=[[tr('Point of measure'),...rows.map(r=>r.label)]];
  const add=(name,values)=>table.push([name,...values.map(value=>+value.toFixed(3))]);
  for(const k of circumferenceKeys(rows[0].kind)) {
    const label=fields[k]??tr('Head circumference');
    if(rows.every(r=>r.body?.[k]!==undefined))add(tr('Body · {0} ({1})',label,unit),rows.map(r=>r.body[k]/units[unit]));
    if(rows.every(r=>r.finished?.[k]!==undefined))add(tr('Target · {0} ({1})',label,unit),rows.map(r=>r.finished[k]/(10*units[unit])));
  }
  const measured=rows.map(row=>garmentMeasures({...row,pomTrusted:row.pomTrusted}));
  for(const key of Object.keys(measured[0]))if(measured.every(values=>Number.isFinite(values[key])))
    add(tr('Pattern · {0} ({1})',fields[key]??tr('Head circumference'),unit),measured.map(values=>values[key]/(10*units[unit])));
  for(const p of rows[0].pieces) {
    const measures=rows.map(r=>measurePiece(r.pieces.find(item=>item.id===p.id),unit));
    for(const [key,name] of Object.entries({width:tr('Width'),height:tr('Height'),perimeter:tr('Perimeter'),area:tr('Area')}))
      add(`${p.name} · ${name} (${unit}${key==='area'?'²':''})`,measures.map(m=>m[key]));
    if(detail)measures[0].segments.forEach((_,i)=>add(`${p.name} · Segment ${i+1} (${unit})`,measures.map(m=>m.segments[i])));
  }
  for(const measure of rows[0].customPOM??[]) {
    const values=rows.map(row=>row.customPOM?.find(item=>item.id===measure.id)?.value);
    if(values.every(Number.isFinite))
      add(tr('Custom · {0} ({1})',measure.name,unit),values.map(value=>value/(10*units[unit])));
  }
  return table;
}
