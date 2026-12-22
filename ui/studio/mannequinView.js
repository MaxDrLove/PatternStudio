import {tr} from './i18n.js';
import {fields,units,validateModel} from './library.js';
import {forms,buildOptions,statures,mannequin} from './mannequins.js';
import {tapeOptions,drawTapes} from './tapes.js';
import {mannequinMesh} from './mannequin.js';
import {available} from './providers.js';
import {el,note,button,guard,select,input,lengthInput,status,iconLabel} from './controls.js';
import {foldout} from './cad.js';

export function mannequinEditor(current,{unit,displayUnits,show,save,editMore,editable}) {
  let base=current,visible=current;
  const actions=el('div',null,undefined,'draft-action-row');
  const presets=foldout(tr('Mannequin setup'));
  const form=select(tr('Starting form'),{'':tr('Assigned measurements'),...forms},'',null,presets);
  const build=select(tr('Build'),buildOptions('woman'),'regular',null,presets);
  const stature=select(tr('Stature'),statures,'regular',null,presets);
  const advice=note('',false,presets);
  const name=input(tr('Mannequin name'),current.name,'text',presets);
  const appearance=foldout(tr('Appearance and pose'));
  const finish=select(tr('Finish'),{
    '#9baec1':tr('Slate blue'),'#e5d6bd':tr('Natural canvas'),'#395c60':tr('Deep teal'),
    '#495367':tr('Graphite'),'#eceef3':tr('Porcelain')
  },current.finish??'#9baec1',null,appearance);
  if(!finish.value)el('option',current.finish,finish).value=current.finish;
  const guide=available('mannequin')?null:select(tr('Measuring tape'),tapeOptions(),'core',null,appearance);
  const slider=input(tr('Arm angle'),current.pose,'range',appearance);
  slider.min=0;slider.max=90;
  const pose=input(tr('Arms (°)'),current.pose,'number',appearance);
  pose.min=0;pose.max=90;pose.step=1;
  const live=foldout(tr('Adjust measurements live'));
  const depth=input(tr('Depth / width'),current.depth,'number',live);
  depth.min=.4;depth.max=1.5;depth.step=.01;
  const filter=input(tr('Find a measurement'),'','search',live);
  const empty=note(tr('No matching measurements'),false,live);
  empty.hidden=true;
  const grid=el('div',null,live,'mannequin-measure-grid');
  const measurements={};
  const labels={...fields,head:tr('Head circumference')};
  for(const [key,label] of Object.entries(labels))
    measurements[key]=lengthInput(label,0,unit(),grid);
  filter.oninput=()=>{
    const query=filter.value.trim().toLocaleLowerCase();
    for(const [key,field] of Object.entries(measurements))
      field.node.parentElement.hidden=!labels[key].toLocaleLowerCase().includes(query);
    empty.hidden=Object.values(measurements).some(field=>!field.node.parentElement.hidden);
  };
  const estimate=note(tr('Head circumference is estimated until you enter a measurement.'),false,live);
  const update=button('',()=>save(read(),false,false),actions);
  const fit=button('',()=>save(read(),true,false),actions);
  fit.className='active';
  const compare=button('',()=>save(read(),true,true),actions);
  iconLabel(compare,'save-project-as',tr('Save and compare'));
  note(tr('Assigning a mannequin resizes the pattern. Save and compare creates another profile and keeps the current pattern.'),false,presets);
  iconLabel(button('',editMore,actions),'Measurements',tr('Edit proportions'));
  for(const node of [name,update,fit,compare])node.disabled=!editable;

  function read() {
    const next={...base,depth:depth.valueAsNumber,pose:pose.valueAsNumber,finish:finish.value,
      name:name.value.trim(),measurements:{...base.measurements},measurement_sources:{...base.measurement_sources}};
    for(const [key,field] of Object.entries(measurements))if(field.node.dataset.dirty) {
      next.measurements[key]=field.mm/10;
      next.measurement_sources[key]='measured';
      delete next.designation;
    }
    return validateModel(next);
  }
  function reset() {
    const choices=buildOptions(form.value);
    const value=Object.hasOwn(choices,build.value)?build.value:'regular';
    build.replaceChildren();
    for(const [key,label] of Object.entries(choices))el('option',label,build).value=key;
    build.value=value;
    build.disabled=stature.disabled=!form.value;
    base=form.value?mannequin(form.value,build.value,stature.value):current;
    advice.textContent=base.preset?.status==='estimated'?
      tr('Estimated fitting block · {0} v{1}. Verify with a tape before cutting.',base.preset.source,base.preset.version):
      tr('Choose a starting form to preview a new mannequin.');
    iconLabel(update,'save-project',form.value?tr('Add and assign'):tr('Update mannequin'));
    iconLabel(fit,'Fitting',form.value?tr('Add and fit'):tr('Update and fit'));
    name.value=base.name;
    depth.value=base.depth;pose.value=slider.value=base.pose;
    for(const [key,field] of Object.entries(measurements)) {
      field.mm=(base.measurements[key]??base.measurements.height/3)*10;
      delete field.node.dataset.dirty;
    }
    estimate.hidden=base.measurement_sources.head!=='estimated';
  }
  reset();
  const scene=show(current);
  const summary=el('dl',null,presets,'review-metrics');
  const cards=['height','bust','waist','hip'].map(key=>{
    const box=el('div',null,summary);
    el('dt',fields[key],box);
    return [key,el('dd',null,box)];
  });
  const draw=()=>{
    for(const [key,card] of cards)card.textContent=`${+(visible.measurements[key]/units[unit()]).toFixed(2)} ${tr(unit())}`;
    if(guide)drawTapes(scene.cameras[0],visible,guide.value,unit());
  };
  displayUnits(draw);
  if(guide)guide.onchange=guard(draw);
  function preview() {
    const next=read(),body=mannequinMesh(next);
    scene.replace(body);
    visible=next;draw();
    status(tr('3D preview · save the mannequin to keep your changes.'));
  }
  for(const control of [form,build,stature])control.onchange=guard(()=>{reset();preview();});
  for(const field of [pose,slider,depth,finish])field.oninput=guard(()=>{
    if(field===slider)pose.value=slider.value;
    if(field===pose)slider.value=pose.value;
    preview();
  });
  for(const [key,field] of Object.entries(measurements))field.node.oninput=guard(()=>{
    field.node.dataset.dirty='true';
    if(key==='head')estimate.hidden=true;
    if(guide&&key!=='torso')guide.value=key;
    preview();
  });
}
