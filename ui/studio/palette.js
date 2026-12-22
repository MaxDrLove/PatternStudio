import {tr,localized} from './i18n.js';

// Swatch palettes used by every color field. Values are sRGB screen colors.
// "CSS named colors" reproduces the public W3C CSS Color definitions exactly;
// the other palettes are original PatternStudio presets for common textile families.
// None of them are licensed physical color references (Pantone, RAL, NCS, etc.).
const data=[
  ['neutrals','Neutrals',[
    ['Optic white','#fbfbf8'],['Ivory','#f4efe1'],['Ecru','#e8dcc3'],['Oatmeal','#d6c7aa'],
    ['Stone','#b5ab9b'],['Taupe','#8b7d6b'],['Heather grey','#9ea3a8'],['Charcoal','#3c4046'],['Black','#141416']]],
  ['denim','Denim and indigo',[
    ['Bleached','#c3d3e2'],['Light wash','#8fa9c6'],['Mid wash','#5b7ca3'],['Stone wash','#4a6688'],
    ['Dark rinse','#2c405e'],['Raw indigo','#1f2a44'],['Grey denim','#5e6470'],['Black denim','#24262b']]],
  ['earth','Earth tones',[
    ['Sand','#d8c39a'],['Camel','#b88a55'],['Khaki','#a39566'],['Olive','#6b6b3a'],['Moss','#55613b'],
    ['Terracotta','#b3593b'],['Rust','#9a4428'],['Cognac','#8a4b25'],['Chocolate','#4e3326']]],
  ['pastels','Pastels',[
    ['Blush','#f3cfd1'],['Peach','#f8d3b8'],['Butter','#f5e7a8'],['Mint','#c8e8d2'],['Sage','#b9c9ad'],
    ['Sky','#c3dcf0'],['Powder blue','#b5c8e3'],['Lilac','#d6c8e8'],['Lavender','#c3b5dd']]],
  ['jewel','Jewel tones',[
    ['Ruby','#9b1b30'],['Garnet','#6e1a2a'],['Amethyst','#5e3a87'],['Sapphire','#1f3f8f'],
    ['Teal','#0f6467'],['Emerald','#0f7a4f'],['Topaz','#c9871f'],['Plum','#5a2547']]],
  ['bright','Brights and sportswear',[
    ['Signal red','#d7261e'],['Coral','#f2665a'],['Orange','#f07c1b'],['Lemon','#f6d915'],['Lime','#9acd32'],
    ['Kelly green','#1f9a48'],['Turquoise','#13a8b4'],['Royal blue','#2549b8'],['Fuchsia','#d1268f'],['Violet','#7139c2']]],
  ['work','Workwear and uniforms',[
    ['Navy','#1e2a44'],['Petrol','#20495a'],['Bottle green','#1f4a35'],['Bark brown','#5a4632'],
    ['Graphite','#45484f'],['Burgundy','#6b1f2c'],['Fluorescent yellow (preview only)','#dfff1f'],['Fluorescent orange (preview only)','#ff6a1a']]],
  ['css','CSS named colors (W3C sRGB)',[
    ['white','#ffffff'],['silver','#c0c0c0'],['gray','#808080'],['black','#000000'],['maroon','#800000'],
    ['red','#ff0000'],['crimson','#dc143c'],['coral','#ff7f50'],['orange','#ffa500'],['gold','#ffd700'],
    ['khaki','#f0e68c'],['beige','#f5f5dc'],['wheat','#f5deb3'],['tan','#d2b48c'],['sienna','#a0522d'],
    ['olive','#808000'],['green','#008000'],['seagreen','#2e8b57'],['teal','#008080'],['navy','#000080'],
    ['royalblue','#4169e1'],['steelblue','#4682b4'],['indigo','#4b0082'],['purple','#800080'],['orchid','#da70d6'],
    ['pink','#ffc0cb'],['lavender','#e6e6fa'],['ivory','#fffff0']]]
];

// CSS keywords are standard identifiers and stay untranslated.
export const palettes=localized(()=>data.map(([id,name,colors])=>({id,name:tr(name),
  colors:colors.map(([label,hex])=>({name:id==='css'?label:tr(label),hex}))})));

let chosen='neutrals';
const hex=/^#?([0-9a-f]{6})$/i;

export function normalizeColor(value) {
  const match=hex.exec(String(value).trim());
  return match?'#'+match[1].toLowerCase():null;
}

export function findSwatch(value) {
  const color=normalizeColor(value);
  for(const palette of palettes)for(const swatch of palette.colors)
    if(swatch.hex===color)return {palette:palette.id,...swatch};
  return null;
}

// Adds a palette chooser, swatches and a precise hex field below an existing <input type=color>.
// Picking a value updates the original input and fires its usual input/change events, so
// existing save handlers keep working. If the field is disabled because it is linked to
// another value, `node.unlock()` (when provided) is called before applying the swatch.
export function attachPalette(node) {
  const box=document.createElement('div');
  box.className='palette';
  const head=document.createElement('div');
  head.className='palette-head';
  const menu=document.createElement('select');
  menu.setAttribute('aria-label',tr('Color palette'));
  for(const p of palettes){const option=document.createElement('option');option.value=p.id;option.textContent=p.name;menu.append(option);}
  const code=document.createElement('input');
  code.type='text';code.className='palette-hex';code.spellcheck=false;code.maxLength=7;
  code.setAttribute('aria-label',tr('Hex color (#RRGGBB)'));
  head.append(menu,code);
  const grid=document.createElement('div');
  grid.className='palette-grid';grid.setAttribute('role','group');
  const hint=document.createElement('small');
  hint.textContent=tr('Screen sRGB preview · confirm with a physical fabric swatch.');
  box.append(head,grid,hint);
  (node.closest('label')??node).after(box);

  const apply=value=>{
    const color=normalizeColor(value);
    if(!color){code.setCustomValidity(tr('Invalid color'));code.reportValidity();return;}
    code.setCustomValidity('');
    if(node.disabled)node.unlock?.();
    if(node.disabled)return;
    node.value=color;
    node.dispatchEvent(new Event('input',{bubbles:true}));
    node.dispatchEvent(new Event('change',{bubbles:true}));
    sync();
  };
  const draw=()=>{
    grid.replaceChildren();
    grid.setAttribute('aria-label',menu.selectedOptions[0]?.textContent??'');
    for(const swatch of palettes.find(p=>p.id===menu.value).colors) {
      const b=document.createElement('button');
      b.type='button';b.className='swatch-button';b.dataset.hex=swatch.hex;
      b.style.backgroundColor=swatch.hex;
      b.title=`${swatch.name} · ${swatch.hex}`;
      b.setAttribute('aria-label',b.title);
      b.onclick=()=>apply(swatch.hex);
      grid.append(b);
    }
    sync();
  };
  const sync=()=>{
    if(document.activeElement!==code)code.value=node.value;
    for(const b of grid.children)b.setAttribute('aria-pressed',String(b.dataset.hex===node.value.toLowerCase()));
  };
  menu.onchange=()=>{chosen=menu.value;draw();};
  code.onchange=()=>apply(code.value);
  node.addEventListener('input',sync);
  node.addEventListener('change',sync);
  menu.value=findSwatch(node.value)?.palette??chosen;
  draw();
  return box;
}
