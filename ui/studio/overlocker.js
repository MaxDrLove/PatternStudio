import {tr,localized} from './i18n.js';
import {check,number} from './library.js';
import {button,el,iconLabel,input,note,select,upload} from './controls.js';
import {svgElement} from './exchange.js';

const recipes={
  rolled2:{channels:['right','lower'],length:1.5,width:3,differential:1},
  rolled3:{channels:['right','upper','lower'],length:1.5,width:3.5,differential:1},
  edge3:{channels:['right','upper','lower'],length:2.5,width:5,differential:1},
  flat3:{channels:['right','upper','lower'],length:2.5,width:5,differential:1},
  seam4:{channels:['left','right','upper','lower'],length:2.5,width:6,differential:1},
  safety5:{channels:['right','upper','lower','chainNeedle','chainLooper'],length:3,width:7,differential:1}
};
const labels=localized(()=>({rolled2:tr('2-thread rolled hem'),rolled3:tr('3-thread rolled hem'),
  edge3:tr('3-thread overlock edge'),flat3:tr('3-thread flatlock'),seam4:tr('4-thread overlock seam'),
  safety5:tr('5-thread safety stitch')}));
const channelLabels=localized(()=>({left:tr('Left needle'),right:tr('Right needle'),upper:tr('Upper looper'),
  lower:tr('Lower looper'),chainNeedle:tr('Chain stitch needle'),chainLooper:tr('Chain stitch looper')}));
const threadColors={left:'#1d4ed8',right:'#7c3aed',upper:'#b91c1c',lower:'#166534',
  chainNeedle:'#92400e',chainLooper:'#0e7490'};
const fields=localized(()=>({length:tr('Stitch length (mm)'),width:tr('Stitch width (mm)'),
  differential:tr('Differential feed'),allowance:tr('Seam allowance (mm)'),sample:tr('Test length (mm)')}));
const uses=localized(()=>({rolled2:tr('Requires a 2-thread converter if the machine specifies one.'),
  rolled3:tr('For a narrow wrapped edge. Check the rolled-hem finger setting.'),
  edge3:tr('Finish a raw edge; check the seam separately if it is load-bearing.'),
  flat3:tr('Sew a test seam and pull it open to check the flatlock ladder.'),
  seam4:tr('Test seam stretch and recovery before sewing the garment.'),
  safety5:tr('Requires a machine with a separate chain-stitch mechanism.')}));

export function overlockPreset(type='seam4') {
  const {channels,length,width,differential}=recipes[type];
  return {type,length,width,differential,allowance:8,sample:120,machine:'',needle:'',fabric:'',
    tensions:Object.fromEntries(channels.map(channel=>[channel,4]))};
}

export function validateOverlock(setup) {
  const error=tr('Invalid overlocker setup');
  check(setup&&Object.hasOwn(recipes,setup.type)&&setup.tensions&&typeof setup.tensions==='object'&&
    !Array.isArray(setup.tensions),error);
  for(const field of ['machine','needle','fabric'])
    check(typeof setup[field]==='string'&&setup[field].length<=80&&!/[\u0000-\u001f]/.test(setup[field]),error);
  for(const [key,min,max] of [['length',.5,5],['width',2,12],['differential',.5,2.5],['allowance',2,25],['sample',40,180]])
    number(setup[key],fields[key],min,max);
  const {channels}=recipes[setup.type];
  check(Object.keys(setup.tensions).length===channels.length,error);
  for(const channel of channels)number(setup.tensions[channel],channelLabels[channel],0,9);
}

function stitchDiagram(setup) {
  const {type,length,width,sample}=setup;
  const left=10,edge=16,last=left+sample;
  const canvas=svgElement('g',{class:'overlock-diagram'});
  const needle=edge+width,folded=type==='flat3';
  canvas.append(svgElement('rect',{x:left,y:edge,width:sample,height:23,fill:'#ece4d7'}));
  canvas.append(svgElement('line',{x1:left,y1:edge,x2:last,y2:edge,stroke:'#455768','stroke-width':.28}));
  canvas.append(svgElement('line',{x1:left,y1:edge+setup.allowance,x2:last,y2:edge+setup.allowance,
    stroke:'#455768','stroke-width':.25,'stroke-dasharray':'1.4 1'}));
  for(const channel of recipes[type].channels) {
    let d='';
    for(let x=left;x+length<=last+1e-8;x+=length) {
      const end=x+length,mid=x+length/2;
      if(channel==='upper')d+=`M${x} ${needle}Q${mid} ${edge+1} ${mid} ${edge}T${end} ${needle}`;
      else if(channel==='lower')d+=`M${x} ${edge}Q${mid} ${folded?needle:edge-1.6} ${end} ${edge}`;
      else if(channel==='chainLooper')d+=`M${x} ${needle+3}Q${mid} ${needle+1.5} ${end} ${needle+3}`;
      else {
        const y=channel==='left'?needle+1.4:channel==='chainNeedle'?needle+3:needle;
        d+=`M${x} ${y}H${end-.18}`;
      }
    }
    canvas.append(svgElement('path',{d,fill:'none',stroke:threadColors[channel],'stroke-width':.35}));
  }
  return canvas;
}

export function overlockTemplate(setup) {
  validateOverlock(setup);
  const svg=svgElement('svg',{width:'210mm',height:'110mm',viewBox:'0 0 210 110'});
  svg.append(svgElement('rect',{width:210,height:110,fill:'#fff'}),stitchDiagram(setup));
  const line=(y,text,size=3.5)=>svg.append(svgElement('text',{x:10,y,fill:'#111',
    'font-family':'sans-serif','font-size':size},text));
  line(10,labels[setup.type],5);
  line(45,`${tr('Machine model')}: ${setup.machine||'-'}  |  ${tr('Needle specification')}: ${setup.needle||'-'}`);
  line(51,`${tr('Fabric')}: ${setup.fabric||'-'}  |  ${tr('Test length (mm)')}: ${setup.sample}`);
  line(57,`${fields.length}: ${setup.length}  |  ${fields.width}: ${setup.width}  |  ${fields.differential}: ${setup.differential}`);
  line(63,`${fields.allowance}: ${setup.allowance}`);
  const channels=recipes[setup.type].channels;
  channels.forEach((channel,i)=>{
    const x=10+Math.floor(i/3)*86,y=70+i%3*5;
    svg.append(svgElement('text',{x,y,fill:threadColors[channel],'font-family':'sans-serif','font-size':3.5},
      `${channelLabels[channel]}: ${setup.tensions[channel]}`));
  });
  svg.append(svgElement('path',{d:'M10 88v5h50v-5',stroke:'#111','stroke-width':.35,fill:'none'}));
  line(100,tr('Print at 100%; the calibration line must measure 50 mm.'));
  return svg;
}

export function overlockerPage({side,view,setup=overlockPreset(),save,download,editable,canExport}) {
  el('h2',tr('Overlocker stitch setup'),view);
  note(tr('This is a manual setup guide, not a machine program. Check supported stitches, threading and dial ranges in your machine manual.'),true,view);
  const form=el('div',null,side,'form-stack');
  let draft=structuredClone(setup);
  const type=select(tr('Stitch type'),labels,draft.type,null,form);
  type.disabled=!editable;
  const machine=input(tr('Machine model'),draft.machine,'text',form);
  const needle=input(tr('Needle specification'),draft.needle,'text',form);
  const fabric=input(tr('Fabric'),draft.fabric,'text',form);
  const numeric=Object.fromEntries(Object.entries(fields).map(([key,label])=>[key,input(label,draft[key],'number',form)]));
  for(const field of [machine,needle,fabric])field.maxLength=80;
  for(const field of [machine,needle,fabric,...Object.values(numeric)])field.disabled=!editable;
  const tensionPanel=el('div',null,form,'form-stack');
  const panel=el('div',null,view,'overlock-stitch-panel');
  el('h3',tr('Overlock stitch library'),panel);
  const library=el('div',null,panel,'machine-stitch-library');
  library.setAttribute('role','group');library.setAttribute('aria-label',tr('Overlock stitch library'));
  const cards=Object.keys(recipes).map(key=>{
    const preset=overlockPreset(key),card=button('',()=>loadPreset(key),library);
    card.className='machine-stitch-card';card.disabled=!editable;
    const art=svgElement('svg',{viewBox:'7 11 56 26','aria-hidden':'true'});
    const diagram=stitchDiagram({...preset,sample:50});diagram.removeAttribute('class');
    art.append(diagram);card.append(art);
    el('strong',labels[key],card);
    const locale=document.documentElement.lang;
    el('small',tr('{0} mm long · {1} mm wide',preset.length.toLocaleString(locale),preset.width.toLocaleString(locale)),card);
    return [key,card];
  });
  const hint=note('',false,panel);
  const feedback=note('',true,panel);
  feedback.setAttribute('role','status');
  const preview=el('div',null,view,'overlock-preview');
  let tensions;
  function read() {
    return {...draft,machine:machine.value.trim(),needle:needle.value.trim(),fabric:fabric.value.trim(),
      ...Object.fromEntries(Object.entries(numeric).map(([key,field])=>[key,field.valueAsNumber])),
      tensions:Object.fromEntries(Object.entries(tensions).map(([key,field])=>[key,field.valueAsNumber]))};
  }
  function refresh() {
    const current=read();
    try {validateOverlock(current);} catch(error) {
      preview.replaceChildren();feedback.textContent=error.message;feedback.hidden=false;return;
    }
    feedback.hidden=true;
    preview.replaceChildren(overlockTemplate(current));
  }
  function loadTensions() {
    tensionPanel.replaceChildren();
    tensions=Object.fromEntries(recipes[draft.type].channels.map(key=>{
      const field=input(tr('{0} tension',channelLabels[key]),draft.tensions[key],'number',tensionPanel);
      field.disabled=!editable;field.min=0;field.max=9;field.oninput=refresh;
      return [key,field];
    }));
    for(const [key,card] of cards)card.setAttribute('aria-pressed',String(draft.type===key));
    hint.textContent=uses[draft.type];
    refresh();
  }
  function loadPreset(key) {
    draft=overlockPreset(key);type.value=key;
    for(const [key,field] of Object.entries(numeric))field.value=draft[key];
    loadTensions();
  }
  type.onchange=()=>loadPreset(type.value);
  for(const field of [machine,needle,fabric,...Object.values(numeric)])field.oninput=refresh;
  loadTensions();
  const saveActions=el('div',null,form,'production-actions overlock-actions');
  const saveButton=button('',()=>save(read()),saveActions);
  iconLabel(saveButton,'save-project',tr('Save overlocker setup'));saveButton.disabled=!editable;
  if(editable)upload(tr('Import overlocker setup'),'.json,application/json',async file=>{
    check(file.size<=16000,tr('Invalid overlocker setup'));
    const profile=JSON.parse(await file.text());
    check(profile?.format==='patternstudio-overlocker'&&profile.version===1,tr('Invalid overlocker setup'));
    validateOverlock(profile.setup);
    check(form.isConnected,tr('Overlocker page changed. Import again.'));
    save(profile.setup);
  },form);
  const actions=el('div',null,view,'production-actions overlock-actions');
  const svg=button('',()=>download('overlocker-test.svg',
    new XMLSerializer().serializeToString(overlockTemplate(read()))),actions);
  iconLabel(svg,'stitch',tr('Export test template SVG'));svg.disabled=!canExport;
  const json=button('',()=>{
    const current=read();validateOverlock(current);
    download('overlocker-setup.json',JSON.stringify({format:'patternstudio-overlocker',version:1,setup:current},null,2));
  },actions);
  iconLabel(json,'save-project-as',tr('Export overlocker setup JSON'));json.disabled=!canExport;
}
