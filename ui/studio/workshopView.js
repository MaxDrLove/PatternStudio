import {tr} from './i18n.js';
import {$,el,button,input,select,note,table,editor,upload,choices,guard,lengthInput,iconLabel} from './controls.js';
import {check} from './library.js';
import {thumbnail} from './media.js';
import {present} from './presentation.js';
import {templates} from './construction.js';
import {drawing,pathData,svgElement} from './exchange.js';
import {bounds} from './geometry.js';
import {baseSizeRow,gradedRows} from './grading.js';
import {checkLayout,fabricMeters} from './cutting.js';
import {activeProject,moveStock,stockBalance,stockUnits,projectStages,taskStages,taskBlockers,validateWorkshop,removeProject,
  availableRoll,reservedStock} from './workshop.js';
import {allowed} from './providers.js';
import {foldout} from './cad.js';
import {currentLotPlan,dataKey,garmentCount,gradeReference,launchRevisionKey,launchStages,productionPatternKey,
  validLotSizes} from './production.js';

const side=$('aside'),view=$('section');
const sections={'Production schedule':dashboard,'Production launch':productionLaunch,Projects:projects,
  Collections:collections,Inventory:stock,Moodboard:moodboard};
let section='Production schedule',collectionFilter='',taskFilter='',articleId='',boardId='';
const byId=(items,id)=>items.find(item=>item.id===id);
const owners=w=>[...w.projects,...w.collections];
const availableStock=(w,item)=>item.fabricId?availableRoll(w,item):stockBalance(item);
const lowStock=(w,item)=>availableStock(w,item)<=item.minimum;
const dateLabel=date=>date?new Date(date+'T00:00:00').toLocaleDateString(document.documentElement.lang):tr('No due date');
const card=(parent,cls='')=>el('article',null,parent,`atelier-card ${cls}`);
const primary=(name,action,parent=side)=>{
  const control=button(name,action,parent);control.className='active';return control;
};
function expand(parent,label) {
  return foldout(label,parent);
}

export function workshopSection(name) {
  section=name;
  if(name==='Inventory') articleId='';
  if(name==='Moodboard') boardId='';
}

function launchBlockers(doc,launch,fabrics,w) {
  const issues=[];
  if(launch.prototype!==productionPatternKey(doc,false))issues.push(tr('Prototype approval required'));
  if(!launch.lots.length)issues.push(tr('No production lots'));
  for(const lot of launch.lots) {
    if(lot.actual?.issued)continue;
    if(!validLotSizes(doc,lot))issues.push(tr('{0}: review the size breakdown.',lot.color));
    else {
      const plan=currentLotPlan(doc,lot,fabrics,w.stock);
      if(!plan)issues.push(tr('{0}: cutting plan required.',lot.color));
      else if(plan.allocations?plan.allocations.some(allocation=>{
        const roll=byId(w.stock,allocation.rollId);
        return !roll||availableRoll(w,roll,lot.id)<allocation.meters;
      }):availableRoll(w,byId(w.stock,plan.rollId),lot.id)<plan.meters)
        issues.push(tr('{0}: insufficient unreserved roll stock.',lot.color));
    }
  }
  return issues;
}

function dashboardPreview(root,parent) {
  const hidden=new Set(root.layers.filter(layer=>layer.visible===false).map(layer=>layer.id));
  const pieces=root.pieces.filter(piece=>!hidden.has(piece.layer));
  const preview=el('figure',null,parent,'dashboard-preview');
  const caption=el('figcaption',null,preview);
  el('span',tr('Pattern preview'),caption);
  if(!pieces.length) {
    note(tr('No visible pattern pieces'),false,preview);
    return;
  }
  el('span',pieces.length===1?tr('1 piece'):tr('{0} pieces',pieces.length),caption);
  const extent=[];
  const svg=svgElement('svg',{'aria-hidden':'true'});
  // Use the Bezier control hull rather than tessellating seams just for the dashboard.
  for(const piece of pieces) {
    const points=piece.commands.flatMap(command=>command.type==='Z'?[]:
      command.type==='C'?[command.p1,command.p2,command.p3]:
      command.type==='Q'?[command.p1,command.p2]:[command.p1]);
    const [dx,dy]=piece.position,{x,y,w,h}=bounds(points);
    extent.push([x+dx,y+dy],[x+w+dx,y+h+dy]);
    svg.append(svgElement('path',{d:pathData(piece),transform:`translate(${dx} ${dy})`}));
  }
  const {x,y,w,h}=bounds(extent),pad=Math.max(w,h,1)*.04;
  svg.setAttribute('viewBox',`${x-pad} ${y-pad} ${w+2*pad} ${h+2*pad}`);
  preview.append(svg);
  return preview;
}

function taskProgress(project,parent) {
  const total=project.tasks.length,complete=project.tasks.filter(task=>task.stage==='done').length;
  el('span',tr('{0} · {1}/{2} tasks',dateLabel(project.due),complete,total),parent);
  const progress=el('progress',null,parent,'project-task-progress');
  progress.max=Math.max(1,total);progress.value=complete;
  progress.setAttribute('aria-label',tr('Progress: {0} / {1}',complete,total));
}

export function dashboardView(root,{navigate,open,importExamples,showExamples,sections,openCalendar,appointments=[]}) {
  const {workshop:w,fabrics}=root.studio,current=activeProject(w);
  const upcoming=w.projects.filter(project=>!['done','archived'].includes(project.stage));
  const pending=w.projects.reduce((sum,project)=>sum+project.tasks.filter(task=>task.stage!=='done').length,0);
  const launches=upcoming.filter(project=>project.launch&&project.launch.stage!=='done').map(project=>{
    const doc=project===current?root:project.document;
    return {project,issues:launchBlockers(doc,project.launch,fabrics,w)};
  }).sort((a,b)=>(a.project.launch.due||'z').localeCompare(b.project.launch.due||'z'));
  view.className='atelier studio-dashboard';
  const hero=el('div',null,view,'dashboard-hero');
  const intro=el('div',null,hero,'dashboard-intro');
  el('small',tr('ACTIVE PROJECT'),intro);
  el('h1',current.name,intro);
  if(root.garment_name!==current.name)el('p',root.garment_name,intro);
  el('span',projectStages[current.stage],intro,'dashboard-stage');
  const actions=el('div',null,intro,'dashboard-actions');
  const shortcut=(label,icon,action,parent)=>{
    const text=tr(label),control=button(text,action,parent);
    iconLabel(control,icon,text);
    return control;
  };
  shortcut('View pattern','2D pattern',()=>navigate('2D pattern'),actions).className='active';
  shortcut('Production launch','Workshop',()=>navigate('Workshop','Production launch'),actions);
  const examples=shortcut('Seasonal examples','Examples',()=>exampleGallery(examples,importExamples),actions);
  examples.disabled=!allowed(root.studio,'edit');
  if(showExamples)examples.click();
  dashboardPreview(root,hero);
  const nav=el('div',null,side,'dashboard-links');
  shortcut('Workshop projects','Project',()=>navigate('Workshop','Projects'),nav);
  shortcut('Production schedule','Dashboard',()=>navigate('Workshop','Production schedule'),nav);
  shortcut('Stock overview','Fabrics',()=>navigate('Workshop','Inventory'),nav);
  shortcut('Collections','Workshop',()=>navigate('Workshop','Collections'),nav);
  shortcut('Moodboard','Styling',()=>navigate('Workshop','Moodboard'),nav);
  const stats=el('div',null,view,'atelier-stats dashboard-stats');
  const number=new Intl.NumberFormat(root.locale);
  for(const [value,title,icon,target,attention] of [
    [upcoming.length,'Active projects','Project','Projects'],[pending,'Remaining tasks','Validation','Production schedule'],
    [launches.filter(launch=>launch.issues.length).length,'Launches with blockers','Workshop','Production launch',true],
    [w.stock.filter(item=>lowStock(w,item)).length,'Low stock','Fabrics','Inventory',true]]) {
    const box=button('',()=>navigate('Workshop',target),stats);
    box.className=`dashboard-stat${attention&&value?' dashboard-attention':''}`;
    iconLabel(el('span',null,box,'dashboard-stat-label'),icon,tr(title));
    el('strong',number.format(value),box);
  }

  const now=new Date(),today=new Date(now);today.setHours(0,0,0,0);
  const agenda=el('div',null,view,'dashboard-agenda');
  const tasks=el('div',null,agenda,'dashboard-panel');
  el('h2',tr('Project tasks'),tasks);
  taskProgress(current,tasks);
  const nextTasks=current.tasks.filter(task=>task.stage!=='done')
    .sort((a,b)=>(a.due||'z').localeCompare(b.due||'z')).slice(0,3);
  if(nextTasks.length) {
    const list=el('ul',null,tasks,'dashboard-agenda-list');
    for(const task of nextTasks) {
      const entry=el('li',null,list),blockers=taskBlockers(current,task);
      const late=task.due&&new Date(task.due+'T00:00:00')<today;
      el('strong',task.name,entry);
      el('span',`${taskStages[task.stage]} · ${late?tr('Overdue · '):''}${dateLabel(task.due)}`,entry);
      if(blockers.length)el('span',tr('Blocked by: {0}',blockers.map(blocker=>blocker.name).join(', ')),entry,'warning');
    }
  } else note(tr(current.tasks.length?'All tasks completed':'No tasks'),false,tasks);
  shortcut('View tasks','Dashboard',()=>navigate('Workshop','Production schedule'),tasks);

  const fittings=el('div',null,agenda,'dashboard-panel');
  el('h2',tr('Upcoming fittings'),fittings);
  const visits=appointments.filter(visit=>new Date(visit.end)>now)
    .sort((a,b)=>a.start.localeCompare(b.start)).slice(0,3);
  if(visits.length) {
    const list=el('ul',null,fittings,'dashboard-agenda-list');
    const date=new Intl.DateTimeFormat(root.locale,{dateStyle:'medium',timeStyle:'short'});
    for(const visit of visits) {
      const item=el('li',null,list);
      el('time',date.formatRange(new Date(visit.start),new Date(visit.end)),item).dateTime=visit.start;
    }
  } else note(tr('No upcoming fittings for this profile.'),false,fittings);
  shortcut('View fitting calendar','Measurements',openCalendar,fittings);

  const workflow=el('div',null,view,'dashboard-workflow');
  el('h2',tr('Workspace tools'),workflow);
  const groups=el('div',null,workflow,'dashboard-workflow-grid');
  for(const [name,pages] of sections) {
    const group=el('div',null,groups,'dashboard-panel');
    el('h3',tr(name),group);
    const links=el('div',null,group,'dashboard-links');
    for(const page of pages) {
      const control=shortcut(page,page,()=>navigate(page),links);
      control.setAttribute('aria-label',tr('Open {0}',tr(page)));
    }
  }

  const lineup=el('div',null,view,'dashboard-lineup');
  el('h2',tr('Upcoming production'),lineup);
  if(!launches.length) {
    note(tr('No launches in progress. Start with the active project.'),false,lineup);
    return;
  }
  const grid=el('div',null,lineup,'atelier-grid');
  for(const {project,issues} of launches) {
    const {launch}=project,box=card(grid,project===current?'current-project':'');
    el('strong',project.name,box);
    el('span',tr('{0} · {1} garment(s)',launchStages[launch.stage],launch.lots.reduce((sum,lot)=>sum+garmentCount(lot),0)),box);
    const late=launch.due&&new Date(launch.due+'T00:00:00')<today;
    el('span',`${late?tr('Overdue · '):''}${dateLabel(launch.due)}${launch.assignee?` · ${launch.assignee}`:''}`,box,late?'warning':'');
    if(issues.length) {
      const list=el('ul',null,box,'warning');
      for(const issue of issues)el('li',issue,list);
    } else el('span',tr('No production blockers'),box);
    button(tr('View launch'),()=>{
      if(project!==current)open(project.id,false);
      navigate('Workshop','Production launch');
    },box);
  }
}

async function exampleGallery(trigger,add) {
  const response=await fetch('SeasonalWardrobe.patproj');
  check(response.ok,tr('Could not load the seasonal examples.'));
  const example=await response.json();
  const {workshop:w,fabrics}=example.studio;
  validateWorkshop(w,fabrics);
  check(trigger.isConnected,tr('Project changed since the request'));
  const dialog=el('dialog',null,document.body,'examples');
  dialog.setAttribute('aria-label',tr('Seasonal examples'));
  dialog.onclose=()=>dialog.remove();
  const header=el('div',null,dialog,'bar');
  el('h2',tr('Seasonal examples'),header);
  const take=(id,fit=false)=>{dialog.close();add(example,id,fit);};
  button(tr('Add all {0} projects',w.projects.length),()=>take(),header).className='active';
  button(tr('Close'),()=>dialog.close(),header);
  const search=input(tr('Search examples'),'', 'search',dialog);
  const empty=note(tr('No examples match your search.'),false,dialog);
  empty.hidden=true;
  const groups=[];
  const normalize=value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase();
  note(tr('These are editable teaching blocks with estimated measurements. Adding copies keeps your existing projects. Use Undo to remove the import.'),false,dialog);
  for(const collection of w.collections) {
    const heading=el('h3',tr(collection.name),dialog);
    const grid=el('div',null,dialog,'atelier-grid');
    groups.push({heading,grid});
    for(const project of w.projects.filter(row=>row.collectionId===collection.id)) {
      const doc=project.document??example,box=card(grid);
      const kind=doc.studio.design.kind;
      box.dataset.searchable=normalize([project.name,tr(project.name),collection.name,tr(collection.name),
        doc.garment_name,kind,templates[kind]].join(' '));
      const material=fabrics.find(f=>f.id===doc.studio.fabricId);
      box.style.setProperty('--fabric',material.color);
      el('strong',tr(project.name),box);
      box.append(drawing(doc.pieces,doc.studio.markings));
      const count=doc.pieces.length===1?tr('1 piece'):tr('{0} pieces',doc.pieces.length);
      el('small',`${templates[kind]} · ${count}`,box);
      note(tr(doc.studio.tech.steps[1].note),false,box);
      const actions=el('div',null,box,'fit-links');
      button(tr('Open a copy'),()=>take(project.id),actions);
      button(tr('Fit a copy'),()=>take(project.id,true),actions);
    }
  }
  search.oninput=()=>{
    const query=normalize(search.value.trim());
    let visible=0;
    for(const {heading,grid} of groups) {
      let matches=0;
      for(const box of grid.children) {
        box.hidden=!box.dataset.searchable.includes(query);
        if(!box.hidden)matches++;
      }
      heading.hidden=grid.hidden=!matches;
      visible+=matches;
    }
    empty.hidden=visible!==0;
  };
  dialog.showModal();
}

export function workshopView(root,actions) {
  const w=root.studio.workshop,active=activeProject(w);
  const go=name=>{
    workshopSection(name);
    side.scrollTop=0;view.scrollTop=0;
    actions.render();
  };
  view.className='atelier';
  const bar=el('div',null,view,'atelier-nav');
  bar.setAttribute('role','group');
  bar.setAttribute('aria-label',tr('Workshop sections'));
  const icons={'Production schedule':'Workshop','Production launch':'Cutting',Projects:'Project',
    Collections:'Examples',Inventory:'Fabrics',Moodboard:'Styling'};
  for(const name of Object.keys(sections)) {
    const control=button('',()=>go(name),bar);
    iconLabel(control,icons[name],tr(name));
    control.classList.toggle('active',name===section);
    if(name===section)control.setAttribute('aria-current','page');
  }
  const current=el('div',null,side,'active-project');
  el('small',tr('ACTIVE PROJECT'),current);
  el('strong',active.name,current);
  el('span',`${byId(w.collections,active.collectionId)?.name||tr('No collection')} · ${projectStages[active.stage]}`,current);
  const shortcuts=el('div',null,current,'draft-action-row');
  iconLabel(button('',()=>actions.navigate('2D pattern'),shortcuts),'2D pattern',tr('View pattern'));
  iconLabel(button('',()=>actions.navigate('Fitting'),shortcuts),'Fitting',tr('Inspect fit in 3D'));
  const permission=['Inventory','Production schedule','Production launch'].includes(section)?'production':'edit';
  sections[section]({root,w,active,go,...actions,update:fn=>actions.update(fn,permission)});
}

function productionLaunch({root,w,active,update,render,navigate,go}) {
  const {fabrics,grade}=root.studio,canProduce=allowed(root.studio,'production');
  const launch=active.launch??{stage:'draft',assignee:'',due:active.due,lots:[]};
  const mutate=fn=>update(state=>fn(activeProject(state).launch??=structuredClone(launch),activeProject(state)));
  const title=el('h2',tr('Production launch'),view);
  title.id='production-launch';
  const form=el('div',null,view,'atelier-card form-stack');
  const stage=select(tr('Production stage'),launchStages,launch.stage,null,form);
  const due=input(tr('Due date'),launch.due,'date',form);
  const assignee=input(tr('Assigned to'),launch.assignee,'text',form);
  button(tr('Save production launch'),()=>mutate(item=>Object.assign(item,
    {stage:stage.value,due:due.value,assignee:assignee.value.trim()})),form).disabled=!canProduce;
  const patternKey=productionPatternKey(root,false),approved=launch.prototype===patternKey;
  note(approved?tr('Prototype approved for the current pattern.'):tr('Confirm a physical sample before approving the prototype.'),!approved,form);
  button(approved?tr('Revoke prototype approval'):tr('Approve prototype'),()=>mutate(item=>{
    if(approved)delete item.prototype;else item.prototype=patternKey;
  }),form).disabled=!canProduce;
  if(launch.stage!=='done')for(const issue of launchBlockers(root,launch,fabrics,w))note(issue,true,view);
  if(active.productionRevision) {
    const revision=active.productionRevision;
    const current=revision.key===launchRevisionKey(root,active,fabrics,w.stock);
    note(current?tr('Current production revision: {0}',revision.number):
      tr('Production revision {0} no longer matches the current draft.',revision.number),!current,view);
  }
  const links=el('div',null,view,'bar');
  button(tr('Stock overview'),()=>go('Inventory'),links);
  if(w.preferences?.mode!=='beginner') {
    button(tr('Open Cutting'),()=>navigate('Cutting'),links);
    button(tr('Open Tech pack'),()=>navigate('Tech pack'),links);
  }
  el('h3',tr('Production lots'),view);
  const cards=el('div',null,view,'atelier-grid');
  for(const lot of launch.lots) {
    const box=card(cards);
    el('strong',lot.color,box);
    el('span',`${byId(fabrics,lot.fabricId).name} · ${lot.sizes.map(row=>
      `${row.size??tr('Base pattern')}: ${row.quantity}`).join(' · ')}`,box);
    if(lot.reservation)note(tr('Reserved stock: {0}',(lot.reservation.allocations??[lot.reservation]).map(item=>
      `${byId(w.stock,item.rollId)?.name??tr('Missing roll')} · ${item.meters} m`).join(' · ')),false,box);
    if(lot.actual)note(tr('{0} m taken · {1} m reusable offcuts',lot.actual.used,lot.actual.remnant),false,box);
    if(lot.actual?.issued)note(tr('Stock issue recorded'),false,box);
    if(!lot.actual) {
      drawLotEditor(expand(box,tr('Edit production lot')),lot);
      if(!lot.reservation)button(tr('Remove production lot'),()=>{
        if(confirm(tr('Remove this production lot?')))mutate(item=>{item.lots=item.lots.filter(entry=>entry.id!==lot.id);});
      },box).disabled=!canProduce;
    }
    if(lot.reservation)button(tr('Release reservation'),()=>mutate(item=>{
      delete byId(item.lots,lot.id).reservation;
    }),box).disabled=!canProduce;
  }
  const add=expand(view,tr('Add production lot'));
  drawLotEditor(add);

  function drawLotEditor(parent,lot) {
    const color=input(tr('Colorway'),lot?.color??'','text',parent);
    const fabric=select(tr('Fabric'),choices(fabrics),lot?.fabricId??root.studio.fabricId,null,parent);
    const chart=gradeReference(root),canGrade=!!chart&&grade.labels.length>0;
    const source=select(tr('Size source'),{base:tr('Base pattern'),
      ...(canGrade||lot?.chart?{graded:tr('Graded batch')}:{})},lot?.chart?'graded':'base',null,parent);
    const table=el('div',null,parent,'production-sizes');
    let rows=[];
    const draw=()=>{
      table.replaceChildren();
      const graded=source.value==='graded',sizes=graded?grade?.labels??[]:[null];
      const sameSource=!!lot&&dataKey(lot.chart)===dataKey(graded?chart:null);
      if(lot&&graded&&(!sameSource||!validLotSizes(root,lot)))note(
        tr('Review quantities against the current grading chart before saving.'),true,table);
      rows=sizes.map(size=>{
        const quantity=input(tr('Quantity · {0}',size??tr('Base pattern')),
          sameSource?lot.sizes.find(row=>row.size===size)?.quantity??0:0,'number',table);
        quantity.min=0;quantity.max=500;quantity.step=1;quantity.disabled=!canProduce;
        return {size,quantity};
      });
    };
    source.onchange=draw;draw();
    color.disabled=source.disabled=fabric.disabled=!canProduce;
    button(tr('Save production lot'),()=>mutate(item=>{
      const graded=source.value==='graded';
      check(!graded||canGrade,tr('Generate the batch grading first.'));
      const sizes=rows.map(({size,quantity})=>({size,quantity:quantity.valueAsNumber}));
      check(sizes.every(row=>Number.isInteger(row.quantity)&&row.quantity>=0),tr('Enter whole positive quantities by size.'));
      const saved={id:lot?.id??crypto.randomUUID(),color:color.value.trim(),fabricId:fabric.value,
        chart:graded?chart:null,sizes:sizes.filter(row=>row.quantity>0)};
      check(saved.sizes.length,tr('Enter whole positive quantities by size.'));
      if(!lot)item.lots.push(saved);
      else {
        const index=item.lots.findIndex(entry=>entry.id===lot.id);
        const changed=dataKey([saved.fabricId,saved.chart,saved.sizes])!==dataKey([lot.fabricId,lot.chart,lot.sizes]);
        check(!changed||!lot.reservation,tr('Release the roll reservation before changing the lot.'));
        item.lots[index]=changed?saved:{...lot,...saved};
      }
    }),parent).disabled=!canProduce;
  }
}

function dashboard({root,w,active,update,render,go}) {
  const createTask=expand(side,tr('New task'));
  if(!byId(w.projects,taskFilter)) taskFilter='';
  const owner=select(tr('Task project'),choices(w.projects),taskFilter||active.id,null,createTask);
  const name=input(tr('Task'),'','text',createTask),assignee=input(tr('Assigned to'),'','text',createTask),
    due=input(tr('Due date'),'','date',createTask);
  el('strong',tr('Task prerequisites'),createTask);
  const prerequisiteBox=el('div',null,createTask,'task-prerequisites');
  let prerequisites=[];
  const drawPrerequisites=()=>{
    prerequisiteBox.replaceChildren();prerequisites=[];
    for(const task of byId(w.projects,owner.value).tasks) {
      const control=input(task.name,false,'checkbox',prerequisiteBox);
      control.value=task.id;prerequisites.push(control);
    }
  };
  drawPrerequisites();owner.onchange=drawPrerequisites;
  primary(tr('Add task'),()=>update(state=>{
    byId(state.projects,owner.value).tasks.push({id:crypto.randomUUID(),name:name.value.trim(),
      assignee:assignee.value.trim(),due:due.value,stage:'todo',
      dependsOn:prerequisites.filter(control=>control.checked).map(control=>control.value)});
  }),createTask);
  const tasks=w.projects.flatMap(p=>p.tasks.map(task=>({p,task})));
  const alerts=w.stock.filter(item=>lowStock(w,item));
  const material=root.studio.fabrics.find(f=>f.id===root.studio.fabricId);
  const layout=root.studio.layout&&material?checkLayout(root.studio.layout):null;
  const required=layout?fabricMeters(layout,material):null;
  const available=w.stock.filter(item=>item.fabricId===material?.id)
    .reduce((sum,item)=>sum+availableStock(w,item),0);
  const stats=el('div',null,view,'atelier-stats');
  for(const [value,title,icon,action] of [
    [w.projects.filter(p=>!['done','archived'].includes(p.stage)).length,'Active projects','Project',()=>go('Projects')],
    [w.collections.length,'Collections','Examples',()=>go('Collections')],
    [tasks.filter(({task})=>task.stage!=='done').length,'Remaining tasks','Workshop',()=>{
      heading.focus({preventScroll:true});heading.scrollIntoView({block:'start'});
    }],
    [alerts.length,'Low stock','Fabrics',()=>go('Inventory')]]) {
    const box=button('',action,stats);
    box.className='atelier-card atelier-stat-action';
    iconLabel(el('span',null,box),icon,tr(title));
    el('strong',value,box);
  }
  if(alerts.length) {
    const warning=el('div',null,view,'bar warning');
    el('span',tr('Reorder threshold reached: {0}',alerts.map(a=>a.name).join(', ')),warning);
    button(tr('Manage inventory'),()=>go('Inventory'),warning);
  }
  if(required!==null&&available<required) {
    const warning=el('div',null,view,'bar warning');
    el('span',tr('Cutting blocked by fabric stock: need {0} m, available {1} m.',required.toFixed(3),available.toFixed(3)),warning);
    button(tr('Manage inventory'),()=>go('Inventory'),warning);
  }
  const row=el('div',null,view,'atelier-heading');
  const heading=el('h2',tr('Production schedule'),row);
  heading.tabIndex=-1;
  select(tr('Filter by project'),{'':tr('All projects'),...choices(w.projects)},taskFilter,id=>{taskFilter=id;render();},row);
  const lanes=el('div',null,view,'task-lanes');
  const today=new Date();today.setHours(0,0,0,0);
  for(const [stage,title] of Object.entries(taskStages)) {
    const lane=el('div',null,lanes,`task-lane ${stage}`);
    const list=tasks.filter(({p,task})=>(!taskFilter||p.id===taskFilter)&&task.stage===stage)
      .sort((a,b)=>(a.task.due||'z').localeCompare(b.task.due||'z'));
    el('h3',`${title} · ${list.length}`,lane);
    if(!list.length) note(tr('No tasks'),false,lane);
    for(const {p,task} of list) {
      const box=card(lane);
      const blocked=taskBlockers(p,task);
      el('small',p.name,box);
      el('strong',task.name,box);
      if(blocked.length)el('span',tr('Blocked by: {0}',blocked.map(item=>item.name).join(', ')),box,'warning');
      if(task.assignee)el('span',task.assignee,box);
      const late=stage!=='done' && task.due && new Date(task.due+'T00:00:00')<today;
      el('span',`${late?tr('Overdue · '):''}${dateLabel(task.due)}`,box,late?'error':'');
      const edit=fn=>update(state=>{
        const project=byId(state.projects,p.id);
        fn(byId(project.tasks,task.id),project);
      });
      const state=select(tr('Status'),taskStages,stage,value=>edit(t=>{t.stage=value;}),box);
      if(blocked.length)for(const option of state.options)if(option.value!=='todo')option.disabled=true;
      const form=expand(box,tr('Edit task'));
      const titleField=input(tr('Task title'),task.name,'text',form);
      const person=input(tr('Assigned to'),task.assignee,'text',form);
      const date=input(tr('Due date'),task.due,'date',form);
      el('strong',tr('Task prerequisites'),form);
      const dependencies=el('div',null,form,'task-prerequisites');
      const dependencyControls=p.tasks.filter(item=>item.id!==task.id).map(item=>{
        const control=input(item.name,(task.dependsOn??[]).includes(item.id),'checkbox',dependencies);
        control.value=item.id;return control;
      });
      button(tr('Save task'),()=>edit(t=>Object.assign(t,{name:titleField.value.trim(),
        assignee:person.value.trim(),due:date.value,
        dependsOn:dependencyControls.filter(control=>control.checked).map(control=>control.value)})),form);
      button(tr('Remove task'),()=>edit((t,project)=>{project.tasks=project.tasks.filter(x=>x!==t);}),form);
    }
  }
}

function projects({w,active,root,update,open,create,render}) {
  const groups={'':tr('No collection'),...choices(w.collections)};
  if(!byId(w.collections,collectionFilter)) collectionFilter='';
  const createForm=expand(side,tr('New project'));
  const name=input(tr('Project name'),'','text',createForm);
  const base=select(tr('Starting pattern'),{...templates,custom:tr('Copy current pattern')},'custom',null,createForm);
  const collection=select('Collection',groups,collectionFilter,null,createForm);
  const due=input(tr('Due date'),'','date',createForm);
  primary(tr('Create project'),()=>{
    collectionFilter='';
    create(name.value.trim(),collection.value,due.value,base.value);
  },createForm);
  note(tr('The new project becomes active. Profiles are copied; fabrics and inventory are shared across the workshop.'),false,createForm);
  const row=el('div',null,view,'atelier-heading');
  el('h2',tr('Workshop projects'),row);
  select(tr('Filter by collection'),{'':tr('All collections'),...choices(w.collections)},collectionFilter,
    id=>{collectionFilter=id;render();},row);
  const cards=el('div',null,view,'atelier-grid');
  for(const p of w.projects.filter(p=>!collectionFilter || p.collectionId===collectionFilter)) {
    const current=p===active,doc=current?root:p.document;
    const box=card(cards,current?'current-project':'');
    el('small',groups[p.collectionId],box);
    el('span',projectStages[p.stage],box,'project-stage');
    el('strong',p.name,box);
    const preview=dashboardPreview(doc,box);
    if(preview)preview.classList.add('project-pattern-preview');
    el('span',tr('{0} · {1} piece(s)',doc.garment_name,doc.pieces.length),box);
    taskProgress(p,box);
    if(current) el('b',tr('Active project'),box);
    else button(tr('Open project'),()=>open(p.id),box);
    const form=expand(box,tr('Edit project'));
    const title=input(tr('Name'),p.name,'text',form);
    const group=select('Collection',groups,p.collectionId,null,form);
    const stage=select(tr('Assembly step'),projectStages,p.stage,null,form);
    const date=input(tr('Due date'),p.due,'date',form);
    button(tr('Save project'),()=>update(state=>Object.assign(byId(state.projects,p.id),
      {name:title.value.trim(),collectionId:group.value,stage:stage.value,due:date.value})),form);
    const hasIssues=w.stock.some(item=>item.moves.some(move=>move.projectId===p.id));
    if(!current&&!hasIssues)button(tr('Delete project'),()=>{
      if(!confirm(tr('Delete this project and its saved revisions? This cannot be undone.')))return;
      update(state=>removeProject(state,p.id));
    },form);
  }
  if(!cards.childElementCount) note(tr('No projects in this collection. Create one or link an existing project.'),false,view);
}

function collections({root,w,allowExport,update,go,render}) {
  const createForm=expand(side,tr('New collection'));
  const name=input(tr('Collection name'),'','text',createForm),season=input(tr('Season'),'','text',createForm);
  const description=editor(tr('Art direction'),'',createForm);
  primary(tr('Create collection'),()=>update(state=>{
    state.collections.push({id:crypto.randomUUID(),name:name.value.trim(),season:season.value.trim(),
      description:description.value.trim(),board:[]});
  }),createForm);
  el('h2','Collections',view);
  if(!w.collections.length)note(tr('Create a collection to group projects and share a moodboard.'),false,view);
  const cards=el('div',null,view,'atelier-grid');
  for(const c of w.collections) {
    const box=card(cards);
    const members=w.projects.filter(p=>p.collectionId===c.id);
    el('small',tr('{0} · {1} project(s)',c.season||tr('No season'),members.length),box);
    el('strong',c.name,box);
    const visuals=el('div',null,box,'collection-visuals');
    for(const project of members.slice(0,3)) {
      const doc=project.id===w.activeId?root:project.document;
      const preview=dashboardPreview(doc,visuals);
      if(preview) {
        preview.classList.add('collection-pattern-preview');
        preview.setAttribute('aria-label',project.name);
      }
    }
    for(const inspiration of c.board.filter(item=>item.kind==='image'||item.kind==='color').slice(0,4)) {
      const tile=el('div',null,visuals,'collection-inspiration-tile');
      if(inspiration.kind==='image') {
        const image=el('img',null,tile);
        image.src=inspiration.image;image.alt=inspiration.name;
      } else {
        const swatch=el('span',null,tile,'collection-inspiration-swatch');
        swatch.style.backgroundColor=inspiration.color;
        swatch.setAttribute('role','img');swatch.setAttribute('aria-label',inspiration.name);
      }
    }
    if(!visuals.childElementCount)visuals.remove();
    if(c.description)note(c.description,false,box);
    if(members.length)el('span',members.map(p=>p.name).join(' · '),box);
    const catalog=button(tr('Create collection catalog'),()=>collectionCatalog(c,members,w,root),box);
    catalog.disabled=!allowExport||!members.length;
    button(tr('View projects'),()=>{collectionFilter=c.id;go('Projects');},box);
    button(`Moodboard · ${c.board.length}`,()=>{boardId=c.id;section='Moodboard';render();},box);
    const form=expand(box,tr('Edit collection'));
    const title=input(tr('Name'),c.name,'text',form),period=input(tr('Season'),c.season,'text',form);
    const brief=editor(tr('Art direction'),c.description,form);
    button(tr('Save collection'),()=>update(state=>Object.assign(byId(state.collections,c.id),
      {name:title.value.trim(),season:period.value.trim(),description:brief.value.trim()})),form);
    if(!members.length && !c.board.length)
      button(tr('Remove empty collection'),()=>update(state=>{state.collections=state.collections.filter(x=>x.id!==c.id);}),form);
  }

  function collectionCatalog(collection,members,w,root) {
    const products=members.map(project=>({
      project,document:project.id===w.activeId?root:project.document
    })).filter(item=>item.document?.pieces?.length);
    check(products.length,tr('No catalog-ready projects in this collection'));
    const dialog=el('dialog',null,document.body,'catalog-options');
    dialog.setAttribute('aria-label',tr('Configure collection catalog'));
    dialog.onclose=()=>dialog.remove();
    el('h2',tr('Configure collection catalog'),dialog);
    const title=input(tr('Catalog title'),collection.name,'text',dialog);
    const cover=editor(tr('Cover text'),collection.description,dialog);
    const showInspiration=input(tr('Show collection inspiration'),true,'checkbox',dialog);
    const showPatterns=input(tr('Include pattern drawings'),true,'checkbox',dialog);
    const showMaterials=input(tr('Include materials and colorways'),true,'checkbox',dialog);
    const showSizes=input(tr('Include available sizes'),true,'checkbox',dialog);
    el('h3',tr('Projects and order'),dialog);
    const list=el('ol',null,dialog,'catalog-project-order');
    const selected=new Set(products.map(item=>item.project.id));
    let ordered=[...products];
    function renderOrder() {
      list.replaceChildren();
      for(const [index,item] of ordered.entries()) {
        const row=el('li',null,list);
        const include=input(item.project.name,selected.has(item.project.id),'checkbox',row);
        include.onchange=()=>include.checked?selected.add(item.project.id):selected.delete(item.project.id);
        button(tr('Move up'),()=>{
          [ordered[index-1],ordered[index]]=[ordered[index],ordered[index-1]];
          renderOrder();
        },row).disabled=index===0;
        button(tr('Move down'),()=>{
          [ordered[index],ordered[index+1]]=[ordered[index+1],ordered[index]];
          renderOrder();
        },row).disabled=index===ordered.length-1;
      }
    }
    renderOrder();
    const actions=el('div',null,dialog,'catalog-actions');
    button(tr('Build catalog'),()=>{
      const included=ordered.filter(item=>selected.has(item.project.id));
      check(included.length,tr('Select at least one project for the catalog.'));
      check(title.value.trim(),tr('Catalog title is required.'));
      printCollectionCatalog(collection,included,w,root,title.value.trim(),cover.value.trim(),
        {showInspiration:showInspiration.checked,showPatterns:showPatterns.checked,
          showMaterials:showMaterials.checked,showSizes:showSizes.checked});
      dialog.close();
    },actions);
    button(tr('Cancel'),()=>dialog.close(),actions);
    dialog.showModal();
  }

  function printCollectionCatalog(collection,products,w,root,title,cover,options) {
    const report=el('div',null,document.body,'print-report collection-catalog');
    const bar=el('div',null,report,'bar');
    button(tr('Print / PDF'),()=>window.print(),bar);
    button(tr('Close document'),()=>report.remove(),bar);
    const coverPage=el('header',null,report,'catalog-cover');
    el('h1',tr('Collection catalog · {0}',title),coverPage);
    if(collection.season)note(tr('Season: {0}',collection.season),false,coverPage);
    if(cover)note(cover,false,coverPage);
    const inspiration=options.showInspiration?
      collection.board.filter(card=>card.kind==='image'||card.kind==='color'):[];
    if(inspiration.length) {
      const gallery=el('div',null,report,'catalog-inspiration');
      for(const card of inspiration) {
        const tile=el('div',null,gallery,'catalog-inspiration-item');
        if(card.kind==='image') {
          const image=el('img',null,tile);image.src=card.image;image.alt=card.name;
        } else el('div',null,tile,'swatch').style.backgroundColor=card.color;
        el('small',card.name,tile);
      }
    }
    if(inspiration.length)coverPage.append(report.querySelector('.catalog-inspiration'));
    for(const {project,document:doc} of products) {
      const item=el('article',null,report,'catalog-product');
      el('h2',project.name,item);
      const kind=doc.studio.design?.kind;
      note(tr('{0} · {1}',doc.garment_name,templates[kind]??tr('Custom pattern')),false,item);
      if(options.showPatterns)item.append(drawing(doc.pieces,doc.studio.markings));
      if(options.showMaterials) {
        const fabric=root.studio.fabrics.find(row=>row.id===doc.studio.fabricId);
        note(tr('Material: {0}',fabric?.name??tr('Not specified')),false,item);
        const colorways=doc.studio.variants?.length?doc.studio.variants:[{
          name:fabric?.name??tr('Not specified'),fabricId:doc.studio.fabricId,color:fabric?.color
        }];
        const palette=el('div',null,item,'catalog-colorways');
        el('strong',tr('Colorways'),palette);
        for(const variant of colorways) {
          const swatch=el('span',null,palette,'catalog-colorway');
          const material=root.studio.fabrics.find(row=>row.id===(variant.fabricId||doc.studio.fabricId));
          const color=variant.color||material?.color;
          if(color)el('i',null,swatch).style.backgroundColor=color;
          el('small',[variant.name,material?.name].filter(Boolean).join(' · '),swatch);
        }
      }
      if(options.showSizes) {
        const sizes=doc.studio.grade?gradedRows(doc).map(row=>row.label):[baseSizeRow(doc).label];
        note(tr('Sizes: {0}',sizes.join(' · ')),false,item);
      }
      const images=(project.board??[]).filter(card=>card.kind==='image');
      if(images.length) {
        const gallery=el('div',null,item,'catalog-images');
        for(const card of images.slice(0,4)) {
          const image=el('img',null,gallery);image.src=card.image;image.alt=card.name;
        }
      }
    }
    el('style',`.catalog-cover{min-height:240mm;break-after:page;text-align:center}
      .collection-catalog h1{text-align:center}
      .catalog-product{break-inside:avoid;border-top:1px solid #cbd5e1;padding:8mm 0}
      .catalog-product>svg{display:block;width:100%;height:100mm;max-height:100mm;margin:4mm auto}
      .catalog-images{display:flex;gap:4mm;flex-wrap:wrap}
      .catalog-images img{max-width:45%;max-height:45mm;object-fit:contain}
      .catalog-colorways{display:flex;align-items:center;gap:3mm;flex-wrap:wrap}
      .catalog-colorway{display:inline-flex;align-items:center;gap:2mm;margin:2mm}
      .catalog-colorway i{display:inline-block;width:8mm;height:8mm;border:1px solid #94a3b8;border-radius:50%}
      .catalog-inspiration{display:flex;gap:4mm;flex-wrap:wrap;margin:8mm 0}
      .catalog-inspiration-item{width:30%;break-inside:avoid}
      .catalog-inspiration-item img,.catalog-inspiration-item .swatch{width:100%;height:35mm;object-fit:cover}
      @media print{@page{size:A4 portrait;margin:14mm}.catalog-product{break-after:page}
        .catalog-product:last-child{break-after:auto}}
    `,report);
  }
}

function stock({root,w,active,update,render}) {
  const s=root.studio;
  const createForm=expand(side,tr('New item'));
  const fabric=select(tr('Linked fabric'),{'':tr('None'),...choices(s.fabrics)},'',null,createForm);
  const name=input(tr('Item'),'','text',createForm),location=input(tr('Location'),'','text',createForm);
  const unit=select(tr('Unit'),stockUnits,'m',null,createForm);
  const rollWidth=lengthInput(tr('Usable roll width'),0,root.unit,createForm);
  rollWidth.node.parentElement.hidden=true;
  const isOffcut=input(tr('Reusable fabric offcut'),false,'checkbox',createForm);
  fabric.onchange=()=>{
    unit.disabled=Boolean(fabric.value);
    rollWidth.node.parentElement.hidden=!fabric.value;
    if(fabric.value) {
      unit.value='m';
      rollWidth.mm=byId(s.fabrics,fabric.value).width;
      if(!name.value)name.value=byId(s.fabrics,fabric.value).name;
    }
  };
  isOffcut.onchange=()=>{
    rollWidth.node.parentElement.firstChild.data=tr(isOffcut.checked?'Offcut width':'Usable roll width')+
      ` (${root.unit})`;
  };
  const initial=input(tr('Opening stock'),0,'number',createForm),minimum=input(tr('Reorder threshold'),0,'number',createForm);
  primary(tr('Add to inventory'),()=>update(state=>{
    check(!isOffcut.checked||fabric.value,tr('Link a fabric to register a reusable offcut.'));
    check(!isOffcut.checked||initial.valueAsNumber>0,tr('Enter the measured reusable offcut length.'));
    const item={id:crypto.randomUUID(),name:name.value.trim(),location:location.value.trim(),
      unit:unit.value,fabricId:fabric.value,minimum:minimum.valueAsNumber,moves:[]};
    if(item.fabricId)item.rollWidth=rollWidth.mm;
    if(isOffcut.checked)item.offcut=true;
    if(initial.valueAsNumber!==0)moveStock(item,'in',initial.valueAsNumber,'',tr('Opening stock'));
    state.stock.push(item);articleId=item.id;
  }),createForm);
  note(tr('Link a roll to a fabric to use the cutting plan’s length. Stock is only deducted manually.'),false,createForm);
  el('h2',tr('Stock overview'),view);
  if(!w.stock.length) {note(tr('Add a fabric or supply to track its stock.'),false,view);return;}
  const item=byId(w.stock,articleId)||w.stock.find(a=>a.fabricId===s.fabricId)||w.stock[0];
  const chooseItem=(id,jump=false)=>{
    if(id!==item.id){articleId=id;render();}
    if(jump) {
      const target=view.querySelector('.stock-editor');
      target.focus({preventScroll:true});target.scrollIntoView({block:'start'});
    }
  };
  const stockCards=el('div',null,view,'stock-visuals');
  for(const entry of w.stock) {
    const onHand=stockBalance(entry),available=availableStock(w,entry);
    const reserved=entry.fabricId?Math.max(0,onHand-available):0;
    const scale=Math.max(onHand,entry.minimum,0.001);
    const box=card(stockCards,lowStock(w,entry)?'stock-low':'');
    el('strong',entry.name,box);
    if(entry.offcut)el('span',tr('Reusable offcut'),box,'stock-offcut-badge');
    el('small',entry.location||byId(s.fabrics,entry.fabricId)?.name||tr('Stock overview'),box);
    const meter=el('div',null,box,'stock-meter');
    meter.setAttribute('role','img');
    meter.setAttribute('aria-label',`${tr('Available')}: ${available} ${stockUnits[entry.unit]} · `+
      `${tr('Reserved')}: ${reserved} ${stockUnits[entry.unit]} · ${tr('On hand')}: ${onHand} ${stockUnits[entry.unit]}`);
    const free=el('span',null,meter,'stock-meter-available');
    free.style.width=`${Math.max(0,Math.min(100,available/scale*100))}%`;
    const held=el('span',null,meter,'stock-meter-reserved');
    held.style.width=`${Math.max(0,Math.min(100,reserved/scale*100))}%`;
    const threshold=el('span',null,meter,'stock-meter-threshold');
    threshold.style.left=`${Math.max(0,Math.min(100,entry.minimum/scale*100))}%`;
    const totals=el('div',null,box,'stock-meter-labels');
    el('span',`${tr('Available')} · ${available} ${stockUnits[entry.unit]}`,totals);
    el('span',`${tr('On hand')} · ${onHand} ${stockUnits[entry.unit]}`,totals);
    el('small',`${tr('Reserved')} · ${reserved} ${stockUnits[entry.unit]} · ${tr('Reorder')} · ${entry.minimum}`,box);
    const pick=button('',()=>chooseItem(entry.id,true),box);
    iconLabel(pick,'select',tr('Select stock item: {0}',entry.name));
    pick.setAttribute('aria-pressed',String(item===entry));
  }
  table([tr('Item'),tr('Fabric'),tr('Location'),tr('On hand'),tr('Reserved'),tr('Available'),tr('Threshold'),tr('Status')],w.stock.map(a=>[a.name,
    byId(s.fabrics,a.fabricId)?.name,a.location,`${stockBalance(a)} ${stockUnits[a.unit]}`,
    a.fabricId?`${reservedStock(w,a.id)} m`:'—',`${availableStock(w,a)} ${stockUnits[a.unit]}`,
    a.minimum,lowStock(w,a)?tr('Reorder'):tr('Available')]));
  const box=card(view,'stock-editor');
  box.tabIndex=-1;
  select(tr('Stock item'),choices(w.stock),item.id,chooseItem,box);
  const move=el('div',null,box,'move-fields');
  const direction=select(tr('Stock movement'),{in:tr('Receipt'),out:tr('Stock issue')},'in',null,move);
  const amount=input(tr('Quantity ({0})',stockUnits[item.unit]),0,'number',move);
  const link=select(tr('Assignment'),{'':tr('Studio'),...choices(w.projects)},'',null,move);
  direction.onchange=()=>{link.value=direction.value==='out'?active.id:'';};
  const reason=input(tr('Reason'),'','text',move);
  if(s.layout && item.fabricId===s.fabricId) {
    const meters=Math.ceil(fabricMeters(checkLayout(s.layout),byId(s.fabrics,s.fabricId))*1000)/1000;
    button(tr('Prepare cutting issue · {0} m',meters),()=>{
      direction.value='out';amount.value=meters;link.value=active.id;reason.value=tr('Cutting plan');
    },box);
  }
  primary(tr('Record movement'),()=>update(state=>{
    moveStock(byId(state.stock,item.id),direction.value,amount.valueAsNumber,link.value,reason.value.trim());
  }),box);
  const form=expand(box,tr('Edit record'));
  const title=input(tr('Name'),item.name,'text',form),place=input(tr('Location'),item.location,'text',form);
  const threshold=input(tr('Reorder threshold'),item.minimum,'number',form);
  const width=item.fabricId?lengthInput(tr('Usable roll width'),item.rollWidth??byId(s.fabrics,item.fabricId).width,root.unit,form):null;
  button(tr('Save record'),()=>update(state=>Object.assign(byId(state.stock,item.id),
    {name:title.value.trim(),location:place.value.trim(),minimum:threshold.valueAsNumber,...(width?{rollWidth:width.mm}:{})})),form);
  el('h3',tr('History · {0}',item.name),view);
  table(['Date',tr('Change'),tr('Project'),tr('Reason')],[...item.moves].reverse().map(m=>[
    new Date(m.at).toLocaleString(document.documentElement.lang),`${m.delta>0?'+':''}${m.delta} ${stockUnits[item.unit]}`,
    byId(w.projects,m.projectId)?.name||tr('Studio'),m.note]));
}

function moodboard({root,w,active,update,render,download,navigate,allowExport}) {
  const owner=byId(owners(w),boardId)||active;
  const labels=Object.fromEntries(owners(w).map(p=>[p.id,`${w.projects.includes(p)?tr('Project'):'Collection'} · ${p.name}`]));
  const createForm=expand(side,tr('New moodboard card'));
  select(tr('Moodboard for'),labels,owner.id,id=>{boardId=id;render();},createForm);
  const title=input(tr('Card title'),'','text',createForm),caption=editor(tr('Note or caption'),'',createForm);
  const tags=input(tr('Comma-separated tags'),'','text',createForm);
  const split=value=>[...new Set(value.split(',').map(t=>t.trim()).filter(Boolean))];
  const color=input(tr('Color'),'#1d4ed8','color',createForm);
  const edit=fn=>update(state=>fn(byId(owners(state),owner.id).board));
  const add=(data,fallback)=>edit(board=>board.push({id:crypto.randomUUID(),name:title.value.trim()||fallback,
    note:caption.value.trim(),tags:split(tags.value),...data}));
  const quick=el('div',null,createForm,'draft-action-row');
  iconLabel(button('',()=>{
    check(title.value.trim()||caption.value.trim(),tr('Enter a title or note'));
    add({kind:'note'},'Note');
  },quick),'Styling',tr('Add note'));
  iconLabel(button('',()=>add({kind:'color',color:color.value},color.value),quick),'Fabrics',tr('Add color'));
  const fabric=byId(root.studio.fabrics,root.studio.fabricId);
  button(tr('Selected fabric swatch'),()=>add({kind:'color',color:fabric.color},fabric.name),quick);
  const images=expand(side,tr('Moodboard images'));
  upload(tr('Add image'),'image/png,image/jpeg,image/webp',async file=>{
    const image=await thumbnail(file);
    check(title.isConnected,tr('Moodboard changed. Select the image again.'));
    add({kind:'image',image},file.name);
  },images);
  const url=input(tr('HTTPS address'),'','url',images);
  button(tr('Import from URL'),async()=>{
    const address=new URL(url.value);
    check(address.protocol==='https:'&&!address.username&&!address.password,tr('A public HTTPS address is required'));
    const result=await fetch(address,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
    check(result.ok&&Number(result.headers.get('content-length'))<=8*1024*1024,tr('Remote image unavailable or too large'));
    const blob=await result.blob();
    check(['image/png','image/webp','image/jpeg'].includes(blob.type),tr('Use a remote PNG, JPEG or WebP image'));
    const image=await thumbnail(blob);
    check(url.isConnected,tr('The moodboard has changed'));
    add({kind:'image',image},address.hostname);
  },images);
  note(tr('HTTPS import contacts the chosen website without sending your project. The server must allow CORS requests.'),false,images);
  button(tr('Sketch a design'),()=>navigate('Styling'),createForm);
  note(tr('Use local PNG, JPEG or WebP images. Previews are embedded in the project. Drag cards or use the arrows to reorder them.'),false,images);
  el('h2',owner.name,view);
  const tools=el('div',null,view,'atelier-heading');
  const tag=input(tr('Filter by tag'),'','search',tools);
  const visible=entry=>!tag.value||entry.tags?.some(t=>t.toLowerCase().includes(tag.value.toLowerCase()));
  button(tr('Sort by title'),()=>edit(board=>board.sort((a,b)=>a.name.localeCompare(b.name))),tools);
  button(tr('Present'),()=>present(owner.board.filter(visible),download,allowExport),tools);
  if(!owner.board.length)note(tr('Start by adding an image, an idea or a color.'),false,view);
  const cards=el('div',null,view,'atelier-grid inspirations');
  tag.oninput=()=>owner.board.forEach((entry,i)=>{cards.children[i].hidden=!visible(entry);});
  const reorder=(id,target)=>edit(board=>{
    const from=board.findIndex(c=>c.id===id);
    check(from>=0 && target>=0 && target<board.length,tr('Invalid card position'));
    board.splice(target,0,...board.splice(from,1));
  });
  owner.board.forEach((entry,i)=>{
    const box=card(cards);
    box.draggable=true;
    box.ondragstart=e=>e.dataTransfer.setData('application/x-patternstudio-card',entry.id);
    box.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-patternstudio-card'))e.preventDefault();};
    box.ondrop=guard(e=>{e.preventDefault();reorder(e.dataTransfer.getData('application/x-patternstudio-card'),i);});
    if(entry.kind==='image') {
      const img=el('img',null,box);img.alt=entry.name;img.src=entry.image;img.draggable=false;
    } else if(entry.kind==='color') {
      el('div',null,box,'swatch').style.backgroundColor=entry.color;
      el('small',entry.color,box);
    }
    el('strong',entry.name,box);
    if(entry.tags?.length)el('small',entry.tags.join(' · '),box);
    if(entry.note) el('p',entry.note,box);
    const actions=el('div',null,box,'bar');
    for(const [step,label] of [[-1,'←'],[1,'→']]) {
      const arrow=button(label,()=>reorder(entry.id,i+step),actions);
      arrow.disabled=i+step<0 || i+step>=owner.board.length;
      arrow.setAttribute('aria-label',`${step<0?tr('Move earlier'):tr('Move later')} · ${entry.name}`);
    }
    button(tr('Remove'),()=>edit(board=>board.splice(i,1)),actions);
    const form=expand(box,tr('Edit card'));
    const name=input(tr('Title'),entry.name,'text',form);
    const labels=input(tr('Tags'),entry.tags?.join(', ')??'','text',form);
    const zone=entry.kind==='image'?select(tr('Slide area'),{full:tr('Full slide'),top:tr('Top'),bottom:tr('Hem shape')},
      entry.zone??'full',null,form):null;
    const noteField=editor(tr('Caption'),entry.note,form);
    const tint=entry.kind==='color'?input(tr('Color'),entry.color,'color',form):null;
    button(tr('Save card'),()=>edit(board=>{
      board[i].name=name.value.trim();board[i].note=noteField.value.trim();
      board[i].tags=split(labels.value);
      if(zone)board[i].zone=zone.value;
      if(tint)board[i].color=tint.value;
    }),form);
  });
}
