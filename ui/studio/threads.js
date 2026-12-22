import {tr,localized} from './i18n.js';
import {check,number,text,unique} from './library.js';
import {el,input,select,button,note,iconLabel} from './controls.js';
import {foldout} from './cad.js';
import {spoolSvg,threadColorGroups} from './textileLibrary.js';

export const threadFitMessages=localized(()=>({
  special:tr('Special-purpose thread: check its intended use and machine placement.'),
  fine:tr('Finer than the starting range. Check seam opening and thread breakage.'),
  heavy:tr('Heavier than the starting range. Check puckering and needle marks.'),
  range:tr('Within the starting range. A physical test is still required.')
}));
const fitBadges=localized(()=>({special:tr('Special use'),fine:tr('Finer'),heavy:tr('Heavier'),range:tr('In range')}));
const threadUses=localized(()=>({
  polyester:tr('Strong, slightly elastic, for most garments and fabrics.'),
  cotton:tr('Matte, low stretch, for natural woven fabrics that will be pressed hot.'),
  corespun:tr('Polyester core wrapped in cotton: strength with a cotton finish.'),
  textured:tr('Soft and bulky, for overlock loopers and stretch seams.'),
  elastic:tr('Wound by hand on the bobbin for shirring and gathering.'),
  topstitch:tr('Heavy and visible, for jeans, bags and decorative stitching.'),
  embroidery:tr('Glossy rayon or polyester for satin stitches and machine embroidery.'),
  silk:tr('Fine and supple, for silk, wool, tailoring and hand basting.'),
  quilting:tr('Long-staple cotton for piecing and quilting through several layers.'),
  nylon:tr('Bonded and very strong, for leather, canvas, upholstery and outdoor gear.'),
  metallic:tr('Decorative metal-effect foil: sew slowly with a metallic needle.'),
  invisible:tr('Clear or smoke monofilament for hems and quilting that must not show.'),
  bobbin:tr('Fine lower thread for embroidery and dense decorative stitching.'),
  basting:tr('Temporary long stitches for fitting and hand-basting seams.'),
  button:tr('Strong thread for sewing on buttons and hand-worked buttonholes.'),
  waxed:tr('Wax-coated thread for hand-sewn leather, saddlery and heavy canvas.'),
  hand:tr('Soft, smooth thread for hand sewing and tailoring.'),
  conductive:tr('Conductive thread for wearable electronics; avoid ordinary sewing-machine use.'),
  other:tr('Any other thread. Record the supplier’s specification.')
}));

export const threadTypes=localized(()=>({polyester:tr('All-purpose polyester thread'),cotton:tr('Cotton thread'),
  corespun:tr('Core-spun thread'),textured:tr('Textured overlock thread'),elastic:tr('Elastic thread'),
  topstitch:tr('Topstitching thread'),embroidery:tr('Embroidery thread'),silk:tr('Silk thread'),
  quilting:tr('Quilting cotton thread'),nylon:tr('Bonded nylon thread'),metallic:tr('Metallic thread'),
  invisible:tr('Invisible monofilament thread'),bobbin:tr('Bobbin thread'),basting:tr('Basting thread'),
  button:tr('Button thread'),waxed:tr('Waxed thread'),hand:tr('Hand-sewing thread'),
  conductive:tr('Conductive thread'),other:tr('Other')}));
export const threadGroups=localized(()=>({general:tr('General sewing'),overlock:tr('Overlock and serger'),
  decorative:tr('Decorative threads'),stretch:tr('Stretch and elastic'),specialty:tr('Specialty threads')}));
const threadGroupTypes={
  general:['polyester','cotton','corespun','silk','quilting','basting','button','hand'],
  overlock:['textured'],
  decorative:['topstitch','embroidery','metallic'],
  stretch:['elastic'],
  specialty:['nylon','invisible','bobbin','waxed','conductive','other']
};
export const threadGroupOf=type=>Object.entries(threadGroupTypes).find(([,types])=>types.includes(type))?.[0]??'specialty';

export const fabricTestOutcomes=localized(()=>({
  untested:tr('Not tested'),good:tr('Stitch and press look good'),puckering:tr('Fabric puckers'),
  skipped:tr('Skipped stitches'),pressMarks:tr('Press marks or shine'),broken:tr('Thread breaks'),
  opening:tr('Seam opens under load'),other:tr('Other result')
}));

const presets=[
  ['fine-poly','Fine polyester thread','polyester',20,'#f1ece2'],
  ['general-poly','All-purpose polyester thread','polyester',30,'#1e88e5'],
  ['core-spun','Core-spun thread','corespun',40,'#374151'],
  ['cotton','Cotton thread','cotton',30,'#e2b07a'],
  ['overlock','Textured overlock thread','textured',24,'#e85d8a'],
  ['topstitch','Topstitching thread','topstitch',60,'#c98f52'],
  ['elastic','Elastic thread','elastic',80,'#ffffff'],
  ['embroidery','Embroidery thread','embroidery',27,'#8e24aa'],
  ['heavy-poly','Heavy-duty polyester thread','polyester',70,'#111827'],
  ['overlock-cone','Overlock polyester cone','polyester',27,'#283593'],
  ['mercerised-cotton','Mercerised cotton thread','cotton',50,'#f5c9a5'],
  ['silk','Silk thread','silk',18,'#c2185b'],
  ['quilting','Quilting cotton thread','quilting',40,'#558b2f'],
  ['bulky-nylon','Bulky nylon thread','textured',22,'#29b6f6'],
  ['jeans-topstitch','Jeans topstitching thread','topstitch',105,'#ffb300'],
  ['buttonhole','Buttonhole twist','topstitch',80,'#5b4636'],
  ['bonded-nylon','Bonded nylon thread','nylon',70,'#7c5a43'],
  ['metallic','Metallic thread','metallic',30,'#c9a24b'],
  ['invisible','Invisible monofilament thread','invisible',15,'#d6d3d1'],
  ['bobbin','Bobbin thread','bobbin',14,'#ffffff'],
  ['embroidery-poly','Polyester embroidery thread','embroidery',27,'#e53935'],
  ['silk-basting','Silk basting thread','basting',15,'#d6d3d1'],
  ['button-sew','Button-sewing thread','button',80,'#f1ece2'],
  ['waxed-linen','Waxed linen thread','waxed',90,'#d7a86e'],
  ['hand-sew','Hand-sewing thread','hand',25,'#4db6ac'],
  ['conductive','Conductive thread','conductive',40,'#9ca3af'],
  ['quilting-poly','Machine-quilting polyester','quilting',40,'#ce93d8'],
  ['serger-cotton','Serger cotton thread','textured',24,'#80deea'],
  ['denim-seam','Denim construction thread','corespun',40,'#263453'],
  ['denim-copper','Copper jeans topstitching thread','topstitch',70,'#a85b32'],
  ['denim-ecru','Ecru jeans topstitching thread','topstitch',60,'#eee2cb'],
  ['denim-darning','Denim darning thread','cotton',30,'#496683'],
  ['workwear-bartack','Workwear bar tack thread','corespun',45,'#4c513f'],
  ['canvas-bonded','Bonded nylon canvas thread','nylon',90,'#806043'],
  ['activewear-overlock','Activewear overlock thread','textured',24,'#316d70'],
  ['fine-lining','Fine lining thread','polyester',18,'#c7bac7']
];
const limits={name:72,needle:120,supplier:120,reference:120};
const customThreadId=/^custom-[\da-f-]{36}$/;

export const threadCatalog=custom=>[
  ...presets.map(([id,label,type,tex,color])=>({id,name:tr(label),type,tex,color,example:true})),
  ...(custom??[])
];

export function validateThreadCatalog(records) {
  const invalid=tr('Invalid thread profile');
  check(Array.isArray(records)&&records.length<=100,invalid);
  for(const item of records) {
    check(item&&typeof item==='object'&&typeof item.id==='string'&&
      customThreadId.test(item.id)&&Object.hasOwn(threadTypes,item.type)&&
      typeof item.color==='string'&&/^#[\da-f]{6}$/i.test(item.color),invalid);
    text(item.name,tr('Name'));
    number(item.tex,tr('Thread size (Tex)'),1,1000);
    for(const [key,max] of Object.entries(limits))
      check(typeof item[key]==='string'&&item[key].length<=max,invalid);
  }
  unique(records,'id');
}

export const threadSpecification=thread=>`${thread.name} · Tex ${thread.tex}`;
export const projectThread=(state,threads=threadCatalog(state.workshop?.threadCatalog))=>
  threads.find(thread=>thread.id===state.threadId);

export function validateThreadSelection(id) {
  if(id!==undefined)check(typeof id==='string'&&(presets.some(([key])=>key===id)||customThreadId.test(id)),
    tr('Invalid thread profile'));
}

export function threadFit(fabric,thread) {
  if(!fabric)return null;
  const stretch=Math.max(fabric.stretchWarp??0,fabric.stretchWeft??0)>3||
    /knit|jersey|rib|fleece|interlock/i.test(fabric.structure??'');
  const [min,max]=stretch?[24,30]:fabric.gsm<120?[18,24]:fabric.gsm>=300?[35,45]:[27,35];
  if(!thread)return {stretch,min,max};
  const special=!['polyester','cotton','corespun','silk','quilting','basting','button','hand'].includes(thread.type);
  return {stretch,min,max,assessment:special?'special':thread.tex<min?'fine':thread.tex>max?'heavy':'range'};
}

let typeFilter='',categoryFilter='';

// A bare color field: the spool chart replaces the generic palette here.
export function colorField(label,value,parent) {
  const field=el('input',null,el('label',label,parent));
  field.type='color';field.value=value;
  return field;
}

export function threadPage({side,view,state,fabric,change,editable,locale,previewColor,previewThreadColor}) {
  const threads=threadCatalog(state.workshop.threadCatalog);
  const selected=projectThread(state,threads);
  const current=selected??threads[0];
  const panel=foldout(tr('Thread profile'),side);
  note(tr('Example profiles are starting points. Add the actual Tex and needle from your supplier’s specification.'),false,panel);
  const form=el('div',null,panel,'thread-library-form');
  const fields={
    name:input(tr('Name'),current.name,'text',form),
    type:select(tr('Thread type'),threadTypes,current.type,null,form),
    tex:input(tr('Thread size (Tex)'),current.tex,'number',form),
    needle:input(tr('Needle specification'),current.needle??'','text',form),
    supplier:input(tr('Supplier'),current.supplier??'','text',form),
    reference:input(tr('Item reference'),current.reference??'','text',form),
    color:colorField(tr('Color'),previewColor??current.color,form)
  };
  for(const [key,max] of Object.entries(limits))fields[key].maxLength=max;
  for(const field of Object.values(fields))field.disabled=!editable;
  const actions=el('div',null,side,'production-actions thread-actions');
  const colors=foldout(tr('Thread colors'),side);
  note(tr('Try a color in Fitting. Save the profile to apply it to the project.'),false,colors);
  const shade=el('output',null,colors,'thread-color-readout');
  shade.setAttribute('for',fields.color.id ||= 'draft-thread-color');
  const chart=el('div',null,colors,'thread-color-shelves');
  chart.setAttribute('role','group');chart.setAttribute('aria-label',tr('Thread colors'));
  const chips=threadColorGroups.flatMap(([label,colors])=>{
    const shelf=el('div',null,chart,'thread-color-shelf');
    const title=el('strong',tr(label),shelf);
    const row=el('div',null,shelf,'thread-color-chart');
    row.setAttribute('role','group');row.setAttribute('aria-label',title.textContent);
    return colors.map(color=>{
      const chip=button('',()=>{fields.color.value=color;updateColor();},row);
      chip.className='thread-color-chip';
      chip.innerHTML=spoolSvg({type:'polyester',color});
      chip.setAttribute('aria-label',tr('Thread color {0}',color));
      chip.title=color;chip.disabled=!editable;
      return [color,chip];
    });
  });
  const mark=()=>{
    const value=fields.color.value.toLowerCase();
    shade.value=value.toUpperCase();shade.style.setProperty('--swatch',value);
    for(const [color,chip] of chips)chip.setAttribute('aria-pressed',String(color===value));
  };
  function updateColor() {
    mark();
    const color=fields.color.value.toLowerCase();
    previewThreadColor(color===current.color.toLowerCase()?undefined:color);
  }
  fields.color.addEventListener('input',updateColor);mark();
  const save=copy=>{
    const next=Object.fromEntries(Object.entries(fields).map(([key,field])=>
      [key,key==='tex'?field.valueAsNumber:field.value.trim()]));
    next.id=copy?`custom-${crypto.randomUUID()}`:current.id;
    change(state=>{
      const records=state.workshop.threadCatalog??=[];
      if(copy)records.push(next);
      else records[records.findIndex(item=>item.id===next.id)]=next;
      state.threadId=next.id;
      previewThreadColor(undefined);
    });
  };
  const add=button('',()=>save(true),actions);
  iconLabel(add,'save-project-as',tr('Add thread profile'));add.disabled=!editable;
  const edit=button('',()=>save(false),actions);
  iconLabel(edit,'save-project',tr('Update thread profile'));
  const remove=button('',()=>{
    if(!confirm(tr('Delete this thread profile?')))return;
    change(state=>{
      state.workshop.threadCatalog=state.workshop.threadCatalog.filter(item=>item.id!==current.id);
      delete state.threadId;
      previewThreadColor(undefined);
      for(const {document} of state.workshop.projects)
        if(document?.studio.threadId===current.id)delete document.studio.threadId;
    });
  },actions);
  iconLabel(remove,'eraser',tr('Delete thread profile'));
  edit.disabled=remove.disabled=!editable||current.example;

  view.classList.add('fabric-workspace','thread-workspace');
  const hero=el('div',null,view,'thread-active');
  const art=el('div',null,hero,'thread-active-spool');
  art.innerHTML=spoolSvg(current);
  const overview=el('div',null,hero);
  el('small',tr(selected?'Selected thread':'Example profile'),overview);
  el('h2',threadSpecification(current),overview);
  note(threadUses[current.type],false,overview);
  const metrics=el('dl',null,overview,'fabric-metrics');
  for(const [label,value] of [['Thread type',threadTypes[current.type]],['Thread size (Tex)',String(current.tex)],
    ['Needle specification',current.needle||tr('Not specified')],['Supplier',current.supplier||tr('Not specified')]]) {
    const box=el('div',null,metrics);
    el('dt',tr(label),box);el('dd',value,box);
  }
  const fit=threadFit(fabric,current);
  if(fit) {
    const box=el('div',null,overview,'thread-fit');
    box.setAttribute('role','status');
    el('strong',tr('Selected fabric: {0}',fabric.name),box);
    el('small',tr('Starting range: Tex {0}–{1}',fit.min,fit.max),box);
    note(threadFitMessages[fit.assessment],fit.assessment!=='range',box);
    if(fit.stretch)note(tr('Stretch fabric: check that the sewn seam stretches and recovers without breaking.'),false,box);
  }

  const tools=el('div',null,view,'thread-library-tools');
  el('h2',tr('Thread library'),tools);
  const search=input(tr('Find a thread'),'','search',tools);
  const categories=el('div',null,tools,'textile-chips thread-categories');
  categories.setAttribute('role','group');categories.setAttribute('aria-label',tr('Thread category'));
  const chipsByCategory=Object.entries({'':tr('All thread categories'),...threadGroups}).map(([key,label])=>{
    const chip=button(label,()=>{categoryFilter=key;typeFilter='';filter();},categories);
    chip.className='textile-chip';
    chip.setAttribute('aria-label',label);
    const count=key?threads.filter(thread=>threadGroupOf(thread.type)===key).length:threads.length;
    el('small',String(count),chip);
    return [key,chip];
  });
  const filters=el('div',null,tools,'textile-chips thread-type-filters');
  filters.setAttribute('role','group');filters.setAttribute('aria-label',tr('Thread type'));
  const chipsByType=Object.entries({'':tr('All types'),...threadTypes}).map(([key,label])=>{
    const chip=button(label,()=>{typeFilter=key;categoryFilter=key?threadGroupOf(key):'';filter();},filters);
    chip.className='textile-chip';
    return [key,chip];
  });
  const empty=note(tr('No matching threads'),false,view);
  const gallery=el('div',null,view,'fabric-visual-gallery thread-gallery');
  const cards=threads.map(thread=>{
    const card=button('',()=>change(state=>{
      state.threadId=thread.id;
      state.simulation.map='fabric';
      previewThreadColor(undefined);
    }),gallery);
    card.className='thread-visual-card';
    card.disabled=!editable;
    card.setAttribute('aria-pressed',String(thread.id===selected?.id));
    el('span',null,card,'thread-card-art').innerHTML=spoolSvg(thread);
    const label=el('strong',threadSpecification(thread),card);
    const swatch=el('span',null,label,'fabric-dot thread-card-swatch');
    swatch.style.backgroundColor=thread.color;
    swatch.setAttribute('aria-hidden','true');
    label.prepend(swatch);
    el('small',thread.example?tr('Example profile'):[threadTypes[thread.type],thread.supplier,thread.reference]
      .filter(Boolean).join(' · '),card);
    const assessment=threadFit(fabric,thread)?.assessment;
    if(assessment)el('b',fitBadges[assessment],card,`thread-badge ${assessment}`);
    return {card,thread,search:[thread.name,threadTypes[thread.type],thread.supplier,thread.reference,thread.needle]
      .join(' ').toLocaleLowerCase(locale)};
  });
  function filter() {
    const query=search.value.trim().toLocaleLowerCase(locale);
    for(const {card,thread,search:text} of cards)card.hidden=!text.includes(query)||
      !!typeFilter&&thread.type!==typeFilter||!!categoryFilter&&threadGroupOf(thread.type)!==categoryFilter;
    for(const [key,chip] of chipsByCategory)chip.setAttribute('aria-pressed',String(key===categoryFilter));
    for(const [key,chip] of chipsByType) {
      chip.hidden=!!key&&!!categoryFilter&&threadGroupOf(key)!==categoryFilter;
      chip.setAttribute('aria-pressed',String(key===typeFilter));
    }
    empty.hidden=cards.some(({card})=>!card.hidden);
  }
  search.oninput=filter;filter();

  const guide=foldout(tr('Thread types'),view);
  const types=el('div',null,guide,'thread-type-guide');
  for(const [key,label] of Object.entries(threadTypes)) {
    const item=el('div',null,types,'thread-type-card');
    el('span',null,item,'thread-card-art').innerHTML=spoolSvg({type:key,color:presets.find(row=>row[2]===key)?.[4]??'#94a3b8'});
    const body=el('div',null,item);
    el('strong',label,body);
    el('small',threadUses[key],body);
  }
}
