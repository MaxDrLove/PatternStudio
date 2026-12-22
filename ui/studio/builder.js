import {tr,localized} from './i18n.js';
import {check,text,fields,number} from './library.js';
import {fits,templates,options,construct,pack,defaultsFor,fittingAdjustments} from './construction.js';
import {drawing} from './exchange.js';
import {evaluatedMarkings} from './exchangeData.js';
import {el,input,lengthInput,select,button,editor,note,choices,pretty,guard,status,upload} from './controls.js';
import {foldout} from './cad.js';

const components=localized(()=>({
  neckShape:[tr('Neckline'),{round:tr('Round'),v:tr('V-neck'),square:tr('Rounded square')}],
  collar:[tr('Collar'),{none:tr('No collar'),stand:tr('Stand collar'),flat:tr('Flat collar')}],
  sleeveStyle:[tr('Sleeve'),{none:tr('Sleeveless'),short:tr('Short'),long:tr('Long')}],
  cuff:[tr('Cuff'),{none:tr('No cuff'),band:tr('Folded band')}],
  pocket:[tr('Pocket'),{none:tr('No pocket'),patch:tr('Patch')}],
  hemShape:[tr('Hem shape'),{straight:tr('Straight'),round:tr('Rounded')}],
  cut:[tr('Cut style'),{straight:tr('Straight cut'),shaped:tr('Shaped'),flare:tr('Flared')}]
}));
const names=localized(()=>({ease:tr('Ease'),seam:tr('Seam allowance'),hem:tr('Hem allowance'),length:tr('Length'),sleeve:tr('Sleeve length'),
  neckline:tr('Neckline width'),armhole:tr('Armhole depth'),bagDepth:tr('Bag depth')}));

export function builder(root,{model,source,generate,change,selected,start,download}) {
  const state=root.studio,prior=state.design,blocks=state.workshop.blocks??[];
  const beginner=state.workshop.preferences?.mode==='beginner'&&start!=='spread'&&start!=='draft';
  const form=foldout(tr('Pattern construction'));
  const actions=el('div',null,form,'draft-action-row');
  const kind=select('Construction',templates,prior?.kind??'custom',null,form);
  const mode=select(tr('Design mode'),{guided:tr('Guided'),visual:tr('Parametric'),script:tr('Formulas')},
    start==='spread'?'script':beginner?'guided':prior?.mode??'visual',null,form);
  mode.parentElement.hidden=beginner;
  const guided=el('div',null,form,'form-stack');
  const fit=select(tr('Fit'),{fitted:tr('Fitted'),semi:tr('Semi-fitted'),loose:tr('Loose'),oversize:tr('Oversized'),stretch:tr('Stretch')},
    Object.keys(fits).find(key=>fits[key]===prior?.options.ease)??'semi',null,guided);
  const group=el('div',null,guided,'form-stack'),parts={};
  for(const [key,[title,items]] of Object.entries(components))parts[key]=select(title,
    {'':tr('Garment default'),...items},prior?.options[key]??'',null,group);
  const dimensions=el('div',null,form,'form-stack');
  const advice=note('',true,form);
  const controls={};
  for(const key of Object.keys(options))controls[key]=lengthInput(names[key],prior?.options[key]??options[key],root.unit,dimensions);
  const fitting=el('div',null,form,'form-stack');
  el('strong',tr('Fitting adjustments'),fitting);
  const fittingFields={};
  for(const [kind,{key,title}] of Object.entries(fittingAdjustments))
    fittingFields[kind]=lengthInput(title,prior?.options[key]??0,root.unit,fitting);
  const fittingAdvice=note('',false,fitting);
  const raw=foldout(tr('Technical settings'),form);
  raw.parentElement.hidden=beginner;
  const parameters=editor(tr('Settings (mm) · 0 = automatic length'),prior?.options??options,raw);
  const expressions=el('div',null,form,'form-stack');
  note(tr('Enter body measurements in mm. Use named variables, aliases, + − * /, min, max, sqrt, abs and round. JavaScript is not executed.'),false,expressions);
  const target=select(tr('Calculated parameter'),names,'length',null,expressions);
  const field=select(tr('Insert a measurement'),fields,'back_length',null,expressions);
  const formula=input(tr('Formula'),'back_length * 1.5','text',expressions);
  button(tr('Insert measurement'),()=>formula.setRangeText(field.value,formula.selectionStart,formula.selectionEnd,'end'),expressions);
  const program=editor(tr('Drafting program'),prior?.script??{variables:{},increments:{},aliases:{},parameters:{},operations:[]},expressions);
  button(tr('Set formula'),()=>{
    const script=JSON.parse(program.value);
    script.parameters??={};script.parameters[target.value]=formula.value;
    program.value=pretty(script);preview();
  },expressions);
  const spreadPiece=select(tr('Piece to flare'),choices(root.pieces),selected,null,expressions);
  const amount=lengthInput(tr('Spread at hem'),50,root.unit,expressions);
  const rotatePiece=select(tr('Piece to rotate'),choices(root.pieces),selected,null,expressions);
  const pivotX=lengthInput(tr('Pivot X'),0,root.unit,expressions);
  const pivotY=lengthInput(tr('Pivot Y'),0,root.unit,expressions);
  const degrees=input(tr('Rotation around pivot (°)'),90,'number',expressions);
  degrees.min=-360;degrees.max=360;degrees.step='any';
  note(tr('Pivot coordinates are local to the piece. Rotation changes its geometry and attached markings.'),false,expressions);
  button(tr('Add pivoted rotation'),()=>{
    const script=JSON.parse(program.value);
    script.operations??=[];
    script.operations.push({piece:rotatePiece.value,kind:'rotate',
      degrees:number(degrees.valueAsNumber,tr('Angle'),-360,360),pivot:[pivotX.mm,pivotY.mm]});
    program.value=pretty(script);preview();
  },expressions);
  button(tr('Add flare'),()=>{
    const script=JSON.parse(program.value);
    const mm=number(amount.mm,tr('Spread'),-5000,5000);
    check(mm!==0,tr('Enter a nonzero spread'));
    script.operations??=[];
    script.operations.push({piece:spreadPiece.value,kind:'spread',amount:mm});
    program.value=pretty(script);preview();
  },expressions);
  note(tr('The flare increases toward the hem. Check the preview before generating the pattern. Other operations: rotate, mirror, scale, crop.'),false,expressions);
  function read() {
    const config=JSON.parse(parameters.value);
    const selected=kind.value;
    if(mode.value==='guided') {
      if(!fit.parentElement.hidden)config.ease=fits[fit.value];
      if(!group.hidden)for(const [key,control] of Object.entries(parts)) {
        if(control.parentElement.hidden)continue;
        if(control.value)config[key]=control.value;else delete config[key];
      }
      if(config.sleeveStyle==='none')delete config.cuff;
    }
    const design={kind:selected,mode:mode.value,options:config};
    if(selected==='custom') {
      design.source=structuredClone(prior?.kind==='custom'?prior.source:source(state));
      design.restricted=!!state.restricted;
    }
    if(mode.value==='script')design.script=JSON.parse(program.value);
    if(prior?.kind===selected) {
      design.constraints=prior.constraints;
      design.finishes=prior.finishes;
      design.surface=prior.surface;
      design.seams=prior.seams;
      design.restricted=!!state.restricted||!!prior.restricted;
    }
    return design;
  }
  const sample=el('div',null,form,'draft-preview');
  function preview() {
    const design=read();
    const result=construct(model(),design);
    for(const control of [spreadPiece,rotatePiece]) {
      const piece=control.value;
      control.replaceChildren(...result.pieces.map(p=>{
        const option=el('option',p.name,control);option.value=p.id;return option;
      }));
      if(result.pieces.some(p=>p.id===piece))control.value=piece;
    }
    pack(result.pieces);
    sample.replaceChildren(drawing(result.pieces,result.markings));
    note(tr('{0} piece(s) · preview only',result.pieces.length),false,sample);
    status(tr('Preview only · Generate the pattern to keep your changes.'));
  }
  const update=()=>{
    guided.hidden=mode.value!=='guided';
    const selected=kind.value;
    group.hidden=['pants','shorts','sleepshorts','skirt','gatheredskirt','wrapskirt','joggers','underwear','custom','beanie','scarf','swimsuit','jeans','leggings'].includes(selected);
    fit.parentElement.hidden=selected==='scarf';
    parts.collar.parentElement.hidden=parts.pocket.parentElement.hidden=selected==='hoodie';
    for(const key of ['neckline','armhole','sleeve'])
      controls[key].node.parentElement.hidden=group.hidden&&!(selected==='swimsuit'&&key!=='sleeve');
    controls.hem.node.parentElement.hidden=['beanie','swimsuit','scarf'].includes(selected);
    controls.ease.node.parentElement.hidden=selected==='scarf';
    advice.textContent=['beanie','hoodie'].includes(selected)&&!model().measurements.head
      ?tr('Head circumference is estimated as height / 3. Add head to Additional measurements for a measured value.')
      :['beanie','swimsuit','leggings'].includes(selected)?tr('Stretch block: test recovery and negative ease on your actual fabric.'):'';
    advice.hidden=!advice.textContent;
    fitting.hidden=!Object.hasOwn(fittingAdjustments,selected);
    for(const [kind,field] of Object.entries(fittingFields))field.node.parentElement.hidden=kind!==selected;
    fittingAdvice.textContent=fittingAdjustments[selected]?.advice??'';
    expressions.hidden=mode.value!=='script';
    dimensions.hidden=mode.value==='guided';
    parts.cuff.disabled=parts.sleeveStyle.value==='none';
    sample.replaceChildren();
  };
  update();
  if(start==='spread')requestAnimationFrame(()=>amount.node.focus());
  if(start==='draft')requestAnimationFrame(()=>kind.focus());
  const redraw=guard(()=>{update();preview();});
  mode.onchange=guided.onchange=redraw;
  let previous=kind.value;
  kind.onchange=guard(()=>{
    const config=JSON.parse(parameters.value),next=defaultsFor(kind.value),last=defaultsFor(previous);
    if(Object.hasOwn(fittingAdjustments,previous))delete config[fittingAdjustments[previous].key];
    if(Object.hasOwn(fittingAdjustments,kind.value)) {
      config[fittingAdjustments[kind.value].key]=0;
      fittingFields[kind.value].mm=0;
    }
    for(const key of Object.keys(options))if(config[key]===undefined||config[key]===last[key]) {
      config[key]=next[key];controls[key].mm=next[key];
    }
    for(const [key,part] of Object.entries(parts)) {
      if(config[key]===last[key]) {
        if(next[key])config[key]=next[key];else delete config[key];
        part.value=config[key]??'';
      }
    }
    fit.value=Object.keys(fits).find(key=>fits[key]===config.ease)??'semi';
    parameters.value=pretty(config);previous=kind.value;
    update();preview();
  });
  // A blur-time preview can move the Generate button between pointer down and up.
  program.oninput=redraw;
  fitting.oninput=guard(()=>{
    const config=JSON.parse(parameters.value),{key}=fittingAdjustments[kind.value];
    config[key]=fittingFields[kind.value].mm;
    parameters.value=pretty(config);update();preview();
  });
  dimensions.oninput=guard(()=>{
    const config=JSON.parse(parameters.value);
    for(const [key,field] of Object.entries(controls))config[key]=field.mm;
    parameters.value=pretty(config);update();preview();
  });
  parameters.oninput=guard(()=>{
    const config=JSON.parse(parameters.value);
    for(const [key,field] of Object.entries(controls))field.mm=config[key]??options[key];
    for(const [kind,{key}] of Object.entries(fittingAdjustments))fittingFields[kind].mm=config[key]??0;
    update();preview();
  });
  note(tr('Starter blocks are estimates. Generating replaces the current pattern. Use Undo to restore it.'),true,form);
  const apply=design=>change(s=>{
    generate(s,design);s.rules=[];s.grade=null;s.groups={};
    s.restricted=Boolean(design.restricted);
  });
  button(tr('Generate pattern'),()=>apply(read()),actions).classList.add('active');
  button(tr('Custom sloper'),()=>apply({kind:'tshirt',mode:'guided',
    options:{...options,ease:0,sleeveStyle:'none',collar:'none',cut:'shaped'}}),actions);
  if(beginner)return;
  const library=foldout(tr('Workshop blocks and templates'));
  const name=input(tr('Block name'),'','text',library);
  const hide=input(tr('Keep geometry only'),true,'checkbox',library);
  const restricted=input(tr('Disable workshop exports'),!!state.restricted,'checkbox',library);
  button(tr('Save current pattern as a block'),()=>change(s=>{
    const base=source(s);
    if(hide.checked||!s.design)base.markings=evaluatedMarkings(base.markings);
    const design=hide.checked||!s.design?{kind:'custom',source:base,options:base.options}:s.design;
    const blocks=s.workshop.blocks??=[];
    const label=text(name.value.trim(),tr('Block name'));
    check(!blocks.some(b=>b.name===label),tr('Block name already in use'));
    blocks.push({id:crypto.randomUUID(),name:label,design:structuredClone({...design,restricted:!!s.restricted||restricted.checked})});
  }),library);
  if(blocks.length) {
    const base=select(tr('Template'),choices(blocks),blocks[0].id,null,library);
    button(tr('Load template'),()=>apply(structuredClone(blocks.find(b=>b.id===base.value).design)),library);
    button(tr('Export block template'),()=>{
      const block=blocks.find(b=>b.id===base.value);
      const filename=block.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-')||'PatternStudio-block';
      download(`${filename}.patternblock.json`,JSON.stringify({
        format:'PatternStudioBlock',version:1,name:block.name,design:block.design
      },null,2));
    },library);
    button(tr('Delete template'),()=>change(s=>{s.workshop.blocks=s.workshop.blocks.filter(b=>b.id!==base.value);}),library);
  }
  upload(tr('Import block template'),'.json',async file=>{
    check(file.size>0&&file.size<=2_000_000,tr('Block template file is too large'));
    const imported=JSON.parse(await file.text());
    check(imported?.format==='PatternStudioBlock'&&imported.version===1&&
      imported.design&&typeof imported.design==='object'&&!Array.isArray(imported.design),
    tr('Invalid block template'));
    check(typeof imported.name==='string',tr('Invalid block template'));
    const label=text(imported.name.trim(),tr('Block name'));
    check(!(state.workshop.blocks??[]).some(block=>block.name===label),tr('Block name already in use'));
    construct(model(),imported.design);
    change(s=>{
      s.workshop.blocks??=[];
      s.workshop.blocks.push({id:crypto.randomUUID(),name:label,design:structuredClone(imported.design)});
    });
  },library);
}
