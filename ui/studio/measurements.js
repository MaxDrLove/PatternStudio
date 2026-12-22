import {tr,localized} from './i18n.js';
import {check,fields,text,unique,validateCatalog} from './library.js';

// Illustration landmarks are drawing coordinates, not anthropometric reference values.
export const guides=localized(()=>({
  height:['M12 5V188 M8 5H48 M8 188H48',tr('Stand barefoot. Measure from the floor to the top of the head.')],
  neck:['M48 30Q58 34 68 30',tr('Measure around the base of the neck without tightening the tape.')],
  shoulder:['M33 38L58 31L83 38',tr('Measure between the shoulder tips across the base of the neck.')],
  chest:['M36 51Q58 57 80 51',tr('Measure around the chest just below the armpits.')],
  bust:['M36 60Q58 68 80 60',tr('Keep the tape level around the fullest part of the bust.')],
  underbust:['M39 70Q58 75 77 70',tr('Measure horizontally just below the bust.')],
  waist:['M41 82Q58 87 75 82',tr('Measure around the natural waist while breathing normally.')],
  hip:['M33 101Q58 107 83 101',tr('Measure around the fullest part of the hips and seat.')],
  arm_length:['M83 38L95 72L102 100',tr('Measure shoulder to wrist with the elbow slightly bent.')],
  upper_arm:['M81 53L94 49',tr('Measure the fullest part of the relaxed upper arm.')],
  wrist:['M97 101L107 98',tr('Measure around the wrist joint.')],
  torso:['M48 32Q35 60 47 82',tr('Measure from the neck base over the bust to the waist.')],
  back_length:['M58 28V83',tr('Measure down the center back from the nape to the waist.')],
  inseam:['M58 110L63 182',tr('Measure down the inside leg from the crotch to the floor.')],
  outseam:['M75 82Q86 99 80 121L78 188',tr('Measure down the side from the waist to the floor.')],
  thigh:['M59 116Q70 121 82 116',tr('Measure around the thigh just below the seat.')],
  knee:['M62 144Q70 148 78 144',tr('Measure around the knee at the kneecap.')],
  calf:['M62 157Q70 161 78 157',tr('Measure around the fullest part of the calf.')],
  ankle:['M64 179Q70 182 76 179',tr('Measure around the ankle above the ankle bones.')],
  head:['M40 12Q58 3 76 12Q87 25 78 39Q58 50 38 39Q29 25 40 12',
    tr('Measure horizontally around the largest part of the head, above the eyebrows and ears.')],
  rise:['M45 99Q58 109 71 99',tr('Measure vertically from the natural waist to the crotch level.')],
  front_length:['M52 31Q39 58 47 83',tr('Measure from the shoulder-neck point over the fullest bust to the natural waist.')],
  hip_depth:['M43 83V103',tr('Measure vertically from the natural waist to the fullest hip level.')],
  front_shoulder:['M42 34L58 40L74 34',tr('Measure from shoulder tip to shoulder tip across the front.')],
  back_shoulder:['M32 36L58 28L84 36',tr('Measure from shoulder tip to shoulder tip across the back.')]
}));
export const knownMeasurements=localized(()=>(Object.entries(fields).map(([key,name])=>({key,name,method:guides[key][1],guide:key}))));

export function csv(rows) {
  return rows.map(row=>row.map(cell=>`"${String(cell??'').replaceAll('"','""')}"`).join(',')).join('\r\n')+'\r\n';
}

function records(source,columns) {
  check(source.length<=8000000,tr('CSV file too large'));
  const input=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const rows=[];
  let row=[],field='',quoted=false,closed=false;
  for(let i=0;i<=input.length;i++) {
    const c=input[i]??'\n';
    if(quoted) {
      if(c!=='"') field+=c;
      else if(input[i+1]==='"') {field+='"';i++;}
      else {quoted=false;closed=true;}
    } else if(c===',' || c==='\n') {
      row.push(field);field='';closed=false;
      if(c==='\n') {
        if(row.length>1||row[0]) rows.push(row);
        row=[];
      }
    } else {
      check(!closed && (c!=='"'||!field),tr('Misplaced CSV quotes'));
      if(c==='"') quoted=true;else field+=c;
    }
  }
  check(!quoted && rows.length>1,tr('Empty CSV or unclosed quotes'));
  const header=rows.shift();
  check(header.length===columns.length && columns.every(key=>header.includes(key)),
    tr('Expected CSV header: {0}',columns.join(',')));
  return rows.map((values,i)=>{
    check(values.length===header.length,tr('CSV: wrong number of fields on line {0}',i+2));
    return Object.fromEntries(header.map((name,j)=>[name,values[j]]));
  });
}

const definitionColumns=['key','name','method','guide'];
export function validateDefinitions(definitions) {
  unique(definitions,'key');
  check(definitions.length,tr('Empty measurement dictionary'));
  for(const d of definitions) {
    check(/^[a-z][a-z0-9_]*$/.test(d.key),tr('Invalid measurement code'));
    text(d.name,tr('Measurement'));text(d.method,tr('Method'));
    check(!d.guide || Object.hasOwn(guides,d.guide),tr('Unknown guide: {0}',d.guide));
  }
  return definitions;
}
export const definitionsCsv=defs=>csv([definitionColumns,...validateDefinitions(defs).map(d=>definitionColumns.map(k=>d[k]))]);
export const readDefinitions=source=>validateDefinitions(records(source,definitionColumns));

const meta=['id','family','name','region','population','unit','source','version','status','license'];
const columns=[...meta,'primary','key','measurement','method','guide','label','kind','value'];
export function standardCsv(standard) {
  const rows=[columns], origin=[...meta.map(k=>standard[k]),standard.primary.join('|')];
  const prefix=d=>[...origin,d.key,d.name,d.method,d.guide];
  for(const d of standard.definitions)rows.push([...prefix(d),'','','']);
  for(const r of standard.rows) for(const kind of ['body','garment']) if(r[kind])
    for(const d of standard.definitions)if(Object.hasOwn(r[kind],d.key))
      rows.push([...prefix(d),r.label,kind,r[kind][d.key]]);
  return csv(rows);
}

export function readStandard(source) {
  const data=records(source,columns),first=data[0];
  const standard=Object.fromEntries(meta.map(key=>[key,first[key]]));
  if(!standard.license)delete standard.license;
  standard.primary=first.primary.split('|');
  const defs=new Map(),sizes=new Map();
  for(const row of data) {
    check(meta.every(k=>row[k]===first[k])&&row.primary===first.primary,tr('Different standards or versions in one file'));
    const {key,measurement:name,method,guide,label,kind,value}=row;
    const def={key,name,method};
    if(guide)def.guide=guide;
    check(!defs.has(key)||JSON.stringify(defs.get(key))===JSON.stringify(def),tr('Conflicting definition: {0}',key));
    defs.set(key,def);
    if(!label&&!kind&&!value)continue;
    text(label,tr('Size'));
    check(['body','garment'].includes(kind)&&/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value),
      tr('Invalid type or value: {0} / {1}',label,key));
    if(!sizes.has(label))sizes.set(label,{label});
    check(/^[a-z][a-z0-9_]*$/.test(key),tr('Invalid measurement code'));
    const group=sizes.get(label)[kind]??={};
    check(!Object.hasOwn(group,key),tr('Duplicate measurement: {0} / {1}',key,label));
    group[key]=Number(value);
  }
  standard.definitions=validateDefinitions([...defs.values()]);
  standard.rows=[...sizes.values()];
  validateCatalog({schema:1,standards:[standard],conversions:[]});
  return standard;
}
