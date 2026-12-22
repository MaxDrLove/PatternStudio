import {tr,localized,languages,setLocale} from './i18n.js';
import icons from './icons.json' with {type:'json'};
import {check,units} from './library.js';
import {attachPalette} from './palette.js';

export const $=q=>document.querySelector(q);
export const pretty=value=>JSON.stringify(value,null,2);
export const pairs=list=>Object.fromEntries(list.map(v=>[v,v]));
export const choices=items=>Object.fromEntries(items.map(v=>[v.id,v.name]));

const iconTones=new Map(Object.values(icons.$tones).flatMap(tone=>tone.icons.map(key=>[key,tone])));

export function iconLabel(node,key,label) {
  node.textContent=label;
  const ns='http://www.w3.org/2000/svg';
  const icon=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  icon.classList.add('icon');
  icon.setAttribute('aria-hidden','true');
  icon.setAttribute('viewBox','0 0 24 24');
  const tone=iconTones.get(key);
  if(tone) {
    icon.style.setProperty('--icon-light',tone.light);
    icon.style.setProperty('--icon-dark',tone.dark);
  }
  path.setAttribute('d',icons[key]);
  icon.append(path);
  node.prepend(icon);
}

const menus=localized(()=>({
  mode:{beginner:tr('Beginner'),atelier:tr('Studio'),industrial:tr('Industrial')},
  theme:{light:tr('Light'),dark:tr('Dark'),linen:tr('Linen theme'),sage:tr('Sage theme')},
  locale:languages
}));

export function configureMenus(preferences,onChange) {
  const settings={mode:'atelier',theme:'light',locale:'en-US',...preferences};
  setLocale(settings.locale);
  for(const [key,items] of Object.entries(menus))
    check(Object.hasOwn(items,settings[key]),tr('Invalid preference: {0}',key));
  document.documentElement.lang=settings.locale;
  document.body.dataset.theme=settings.theme;
  document.body.dataset.mode=settings.mode;
  for(const group of document.querySelectorAll('.studio-toolbar [role="group"][aria-label]')) {
    group.dataset.label??=group.getAttribute('aria-label');
    group.setAttribute('aria-label',tr(group.dataset.label));
  }
  for(const [key,items] of Object.entries(menus)) {
    const field=$('#'+key);
    field.dataset.label??=field.getAttribute('aria-label');
    field.setAttribute('aria-label',tr(field.dataset.label));
    field.replaceChildren();
    for(const [value,label] of Object.entries(items))el('option',label,field).value=value;
    field.value=settings[key];
    field.onchange=guard(()=>onChange(key,field.value));
  }
  for(const node of document.querySelectorAll('.studio-toolbar button')) {
    node.dataset.label??=node.textContent;
    node.title=tr(node.dataset.label);
    node.setAttribute('aria-label',node.title);
    iconLabel(node,node.id,node.title);
  }
}

export function status(msg,error=false) {
  $('footer').textContent=msg; $('footer').className=error?'error':'';
}
export function guard(fn) {
  return async event=>{
    try { await fn(event); }
    catch(error) { status(error.message,true); }
  };
}
export function el(tag,label,parent=$('aside'),cls='') {
  const node=document.createElement(tag);
  if(label!==null) node.textContent=label;
  node.className=cls; parent.append(node); return node;
}
export const note=(msg,warning=false,parent=$('aside'))=>el('p',msg,parent,warning?'warning':'');
export function button(label,fn,parent=$('aside')) {
  const btn=el('button',label,parent); btn.onclick=guard(fn); return btn;
}
export function input(label,value,type=typeof value==='number'?'number':'text',parent=$('aside')) {
  const node=el('input',null,el('label',label,parent)); node.type=type;
  if(type==='checkbox') node.checked=value;
  else {node.value=value; if(type==='number') node.step='any';}
  if(type==='color')attachPalette(node);
  return node;
}

const lengthFields=new WeakMap();

// Keep the unrounded source when the user edits a different field or switches units.
export function lengthInput(label,initial,unit,parent) {
  let factor=10*units[unit];
  const node=input(`${label} (${unit})`,'','number',parent);
  let original,display;
  const field={node,
    get mm(){return node.value===display?original:node.valueAsNumber*factor;},
    set mm(value){
      original=value;
      node.value=+(value/factor).toFixed(6);
      display=node.value;
    }
  };
  field.mm=initial;
  lengthFields.set(node,next=>{
    const value=field.mm;
    factor=10*units[next];
    node.parentElement.firstChild.data=`${label} (${next})`;
    if(Number.isFinite(value))field.mm=value;
  });
  return field;
}
export function changeLengthUnit(parent,unit) {
  for(const node of parent.querySelectorAll('input[type=number]'))lengthFields.get(node)?.(unit);
}
export function select(label,items,value,fn,parent=$('aside')) {
  const control=el('select',null,el('label',label,parent));
  control.setAttribute('aria-label',label);
  for(const [key,name] of Object.entries(items)) el('option',name,control).value=key;
  control.value=value;
  if(fn) control.onchange=guard(()=>fn(control.value));
  return control;
}
export function editor(label,value,parent=$('aside')) {
  el('h3',label,parent);
  const box=el('textarea',null,parent); box.value=typeof value==='string'?value:pretty(value);
  box.setAttribute('aria-label',label); return box;
}
export function table(head,rows,parent=$('section')) {
  const t=el('table',null,parent);
  for(const [i,row] of [head,...rows].entries()) {
    const line=el('tr',null,t);
    for(const cell of row) el(i?'td':'th',cell??'—',line);
  }
}
export function upload(label,accept,fn,parent=$('aside')) {
  const file=input(label,'','file',parent);file.accept=accept;
  file.onchange=guard(async()=>{
    const item=file.files[0];file.value='';
    if(!item) return;
    check(item.size<50000000,tr('File exceeds 50 MB'));
    await fn(item);
  });
  return file;
}
