import {tr,localized} from './i18n.js';
export const fields = localized(()=>({
  height: tr('Body height'), neck: tr('Neck'), shoulder: tr('Shoulder width'), chest: tr('Chest'),
  bust: tr('Bust'), underbust: tr('Underbust'), waist: tr('Waist'), hip: tr('Hips'),
  arm_length: tr('Arm length'), upper_arm: tr('Upper arm'), wrist: tr('Wrist'),
  torso: tr('Torso length'), back_length: tr('Back length'), inseam: tr('Inseam'),
  outseam: tr('Outseam'), thigh: tr('Thigh'), knee: tr('Knee'), calf: tr('Calf'), ankle: tr('Ankle'),
  head: tr('Head circumference'), rise: tr('Crotch rise'), front_length: tr('Front length'),
  hip_depth: tr('Hip depth'), front_shoulder: tr('Front shoulder'), back_shoulder: tr('Back shoulder')
}));
export const nativeFields = ['bust', 'waist', 'hip', 'arm_length', 'upper_arm', 'back_length'];
export const families = ['ISO 8559-1', 'ISO 8559-2', 'EN 13402', 'ASTM', 'North America',
  'Europe', 'Asia', 'Manufacturer', 'Custom'];
export const units = {mm: 0.1, cm: 1, in: 2.54};

export function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function text(value, field) {
  check(typeof value === 'string' && value.trim() && value === value.trim(),
    tr('Missing or invalid field: {0}',field));
  return value;
}

export function number(value, field, min = 0, max = Infinity) {
  check(Number.isFinite(value) && value >= min && value <= max,
    tr('Invalid value: {0} ({1} to {2})',field,min,max));
  return value;
}

export function lengths(values, unit, required = []) {
  check(Object.hasOwn(units, unit), tr('Expected unit: mm, cm or in'));
  check(values && typeof values === 'object' && !Array.isArray(values) &&
    Object.keys(values).length, tr('Empty measurement table'));
  for (const name of required) check(Object.hasOwn(values, name), tr('Missing measurement: {0}',name));
  return Object.fromEntries(Object.entries(values).map(([name, value]) => {
    check(/^[a-z][a-z0-9_]*$/.test(name), tr('Invalid measurement identifier: {0}',name));
    return [name, number(number(value,name) * units[unit], name, 0.001, 2000)];
  }));
}

export function unique(items, property) {
  check(Array.isArray(items), tr('Expected a list: {0}',property));
  const keys = new Set();
  for (const item of items) {
    const key = text(item[property], property);
    check(!keys.has(key), tr('Duplicate: {0}',key));
    keys.add(key);
  }
}

function provenance(record) {
  for (const key of ['source', 'version']) text(record[key], key);
  check(['estimated', 'custom', 'licensed'].includes(record.status),
    tr('Expected source type: estimated, custom or licensed'));
  if (record.status === 'licensed') text(record.license, tr('License reference'));
}

export function validateCatalog(catalog) {
  check(catalog?.schema === 1, tr('Unsupported catalog version'));
  unique(catalog.standards, 'id');
  check(catalog.standards.length,tr('At least one standard is required'));
  for (const standard of catalog.standards) {
    provenance(standard);
    for (const key of ['region', 'name', 'population']) text(standard[key], key);
    check(families.includes(standard.family), tr('Unknown standards family'));
    check(Object.hasOwn(units, standard.unit), tr('Unknown unit'));
    check(Array.isArray(standard.definitions) && standard.definitions.length, tr('Definitions required'));
    unique(standard.definitions, 'key');
    for (const def of standard.definitions) {
      check(/^[a-z][a-z0-9_]*$/.test(def.key), tr('Invalid measurement key'));
      text(def.name, tr('Measurement name'));
      text(def.method, tr('Measurement method'));
    }
    const keys = new Set(standard.definitions.map(d => d.key));
    check(Array.isArray(standard.primary) && standard.primary.length &&
      new Set(standard.primary).size === standard.primary.length &&
      standard.primary.every(key => keys.has(key)), tr('Invalid primary dimensions'));
    unique(standard.rows, 'label');
    check(standard.rows.length>0, tr('At least one size is required'));
    for (const row of standard.rows) {
      check(row.body || row.garment, tr('Missing measurements: {0}',row.label));
      for (const kind of ['body', 'garment']) {
        if (!row[kind]) continue;
        const values = lengths(row[kind], standard.unit, kind === 'body' ? standard.primary : []);
        for (const key of Object.keys(values)) check(keys.has(key), tr('Undefined measurement: {0}',key));
      }
    }
  }
  const destinations = new Set();
  check(Array.isArray(catalog.conversions), tr('Provide a conversion table, even if empty'));
  for (const mapping of catalog.conversions) {
    provenance(mapping);
    for (const end of [mapping.from, mapping.to]) {
      const standard = catalog.standards.find(item => item.id === end.id);
      check(standard && standard.version === end.version &&
        standard.rows.some(row => row.label === end.label), tr('Conversion reference not found'));
    }
    const key = JSON.stringify([mapping.from.id, mapping.from.label, mapping.to.id]);
    check(!destinations.has(key), tr('Ambiguous mapping'));
    destinations.add(key);
  }
  return catalog;
}

export function convertSize(catalog, id, label, destination) {
  const match = catalog.conversions.find(row => row.from.id === id &&
    row.from.label === label && row.to.id === destination);
  check(match, tr('No explicit conversion. Size labels are not universal.'));
  return match;
}

export function applyRow(model, standard, label) {
  const row = standard.rows.find(r => r.label === label);
  check(row?.body, tr('Finished dimensions cannot replace body measurements.'));
  const measurements = {...model.measurements, ...lengths(row.body, standard.unit)};
  const measurement_sources={...model.measurement_sources};
  const measurementSource=standard.status==='estimated'?'estimated':'imported';
  for(const key of Object.keys(row.body))measurement_sources[key]=measurementSource;
  const {id, version, source, status, region, family} = standard;
  return {...model, measurements,measurement_sources, designation: {id, version, source, status, region, family, label}};
}

// An unlabelled import (null) must not inherit the active client's size.
export function patternDesignation(studio) {
  return studio.patternSize===undefined
    ?studio.models?.find(m=>m.id===studio.modelId)?.designation:studio.patternSize;
}

const demoSizes=[
  ['XS',80,64,88,37,55,25],['S',84,68,92,38,56,27],['M',92,76,100,40,58,30],
  ['L',100,84,108,42,60,33],['XL',110,94,118,44,62,36],['XXL',122,106,130,46,64,40]
];

export function initialStudio(project, estimates=demoSizes.map(([label,bust,waist,hip,back_length,arm_length,upper_arm])=>
  ({label,body:{bust,waist,hip,back_length,arm_length,upper_arm}}))) {
  const sample = {height: 168, neck: 36, shoulder: 40, chest: 90, underbust: 78, head: 56,
    wrist: 16, torso: 44, inseam: 76, outseam: 102, thigh: 56, knee: 38, calf: 36, ankle: 23};
  const measurement_sources=Object.fromEntries(Object.keys(sample).map(key=>[key,'estimated']));
  for (const key of nativeFields) sample[key] = project.measurements[key + '_cm'];
  const standard = {id: 'patternstudio-demo', family: 'Custom', name: 'PatternStudio',
    source: 'PatternStudio · estimated sample', version: '1', status: 'estimated',
    population: tr('Example adult'), region: tr('Not region-specific'), unit: 'cm', primary: ['bust', 'waist', 'hip'],
    definitions: nativeFields.map(key => ({key, name: fields[key], method: tr('Nonstandard example')})),
    rows: estimates};
  const initialModel=migrateModel({id: 'original', name: tr('Initial model · estimated additional measurements'), library: tr('Project'),
    age: 'adult', measurements: sample, measurement_sources, pose: 15, depth: 0.78});
  return {schema: 1, catalog: {schema: 1, standards: [standard], conversions: []},
    models: [initialModel],
    modelId: 'original', fabrics: [], fabricId: null, design: null, seams: [], rules: [],
    markings: [], layout: null, notes: '', simulation: {steps: 18, gravity: 1}};
}

const measurementSources=['measured','imported','estimated'];

export function migrateModel(model) {
  const m=model.measurements;
  const sources=model.measurement_sources??={};
  for(const key of Object.keys(sources))if(!Object.hasOwn(m,key))delete sources[key];
  const estimate=(key,value)=>{
    if(Object.hasOwn(m,key))return;
    m[key]=value;sources[key]='estimated';
  };
  estimate('head',m.height/3);
  estimate('rise',m.outseam-m.inseam);
  estimate('front_length',m.torso);
  estimate('hip_depth',(m.outseam-m.inseam)*.75);
  estimate('front_shoulder',m.shoulder*.45);
  estimate('back_shoulder',m.shoulder*.55);
  const fallback=model.preset?.status==='estimated'?'estimated':'imported';
  for(const key of Object.keys(m))sources[key]??=fallback;
  return model;
}

export function validateMeasurements(m) {
  lengths(m,'cm',Object.keys(fields));
  check(m.outseam > m.inseam && m.outseam < m.height && m.back_length < m.height &&
        m.shoulder < m.height && m.torso < m.height, tr('Inconsistent proportions'));
  for(const side of ['left','right']) {
    const leg=m['inseam_'+side];
    check(leg===undefined||leg<m.outseam,tr('Inseam must be shorter than outseam.'));
  }
  return m;
}

export function validateModel(model) {
  for (const key of ['id', 'name', 'library']) text(model[key], key);
  check(['adult','child','custom'].includes(model.age), tr('Unknown category'));
  check(model.measurement_sources&&typeof model.measurement_sources==='object'&&!Array.isArray(model.measurement_sources),
    tr('Invalid measurement provenance'));
  for(const [key,source] of Object.entries(model.measurement_sources)) {
    check(Object.hasOwn(model.measurements,key)&&measurementSources.includes(source),
      tr('Invalid measurement provenance: {0}',key));
  }
  for(const key of Object.keys(model.measurements))
    check(measurementSources.includes(model.measurement_sources[key]),tr('Missing measurement provenance: {0}',key));
  validateMeasurements(model.measurements);
  if(model.finish!==undefined)check(/^#[\da-f]{6}$/i.test(model.finish),tr('Invalid mannequin finish'));
  number(model.pose, tr('Arm angle'), 0, 90);
  number(model.depth, tr('Relative depth'), 0.4, 1.5);
  return model;
}

export function comparison(first, second) {
  const a = first.measurements, b = second.measurements;
  return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(key =>
    [key, Object.hasOwn(a, key) && Object.hasOwn(b, key) ? b[key] - a[key] : null]));
}
