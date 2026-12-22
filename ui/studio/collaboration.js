import {tr} from './i18n.js';
import {check} from './library.js';
import {activeProject,saveVersion,compareVersion} from './workshop.js';
import {button,select,el,input,editor,note,guard,status,iconLabel} from './controls.js';
import {provide,available,roles,roleOf,allowed,roleCan} from './providers.js';
import {drawing,svgElement,exportSvg,pathData} from './exchange.js';
import {gradedRows} from './grading.js';
import {add,sub,bounds,contour} from './geometry.js';
import {foldout} from './cad.js';

function ago(at) {
  const seconds=(new Date(at)-Date.now())/1000;
  const format=new Intl.RelativeTimeFormat(document.documentElement.lang||undefined,{numeric:'auto'});
  for(const [unit,size] of [['year',31536000],['month',2592000],['day',86400],['hour',3600],['minute',60]])
    if(Math.abs(seconds)>=size)return format.format(Math.round(seconds/size),unit);
  return format.format(Math.round(seconds),'second');
}
const fullDate=at=>new Date(at).toLocaleString(document.documentElement.lang);

function outlineThumbnail(pieces) {
  const svg=svgElement('svg',{class:'revision-thumb','aria-hidden':'true'});
  let box;
  for(const piece of pieces) {
    const b=bounds(contour(piece)),[px,py]=piece.position;
    const next={left:b.x+px,top:b.y+py,right:b.x+px+b.w,bottom:b.y+py+b.h};
    box=box?{left:Math.min(box.left,next.left),top:Math.min(box.top,next.top),
      right:Math.max(box.right,next.right),bottom:Math.max(box.bottom,next.bottom)}:next;
    svg.append(svgElement('path',{d:pathData(piece),transform:`translate(${px} ${py})`,fill:'#2563eb','fill-opacity':.12,
      stroke:'#1d4ed8','stroke-width':1.5,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'}));
  }
  if(box) {
    const w=box.right-box.left,h=box.bottom-box.top,pad=Math.max(w,h)*.05||1;
    svg.setAttribute('viewBox',`${box.left-pad} ${box.top-pad} ${w+2*pad} ${h+2*pad}`);
  }
  return svg;
}

export function collaborationPage(root,{view,change,restore,setRole,duplicate}) {
  const s=root.studio,w=s.workshop,p=activeProject(w),role=roleOf(s);
  const canEdit=allowed(s,'edit'),canComment=allowed(s,'comment');
  view.classList.add('revision-workspace');
  const versions=p.versions??[],pinned=p.comments??[];
  const overview=el('div',null,view,'production-overview');
  el('h2',tr('Revision · {0}',p.name),overview);
  const metrics=el('dl',null,overview,'review-metrics');
  for(const [label,value] of [['Snapshots',versions.length],['Last snapshot',versions.length?ago(versions[0].at):'—'],
    ['Pinned comments',pinned.length],['Local role',roles[role]]]) {
    const item=el('div',null,metrics);
    el('dt',tr(label),item);el('dd',value,item);
  }
  const history=foldout(tr('Version history'));
  const label=input(tr('Version name'),'','text',history);
  const snap=button('',()=>change((_,doc)=>saveVersion(doc,label.value.trim())),history);
  iconLabel(snap,'save-project',tr('Create snapshot'));
  snap.classList.add('active');
  snap.disabled=!canEdit;
  const recovery=foldout(tr('Recover a piece from a version'),history);
  const versionOptions=Object.fromEntries(versions.map(v=>[v.id,v.name]));
  const sourceVersion=select(tr('Source version'),versionOptions,versions[0]?.id??'',null,recovery);
  const pieceOptions=version=>{
    const doc=versions.find(item=>item.id===version)?.document;
    return Object.fromEntries((doc?.pieces??[]).map(item=>[item.id,item.name]));
  };
  const sourcePiece=select(tr('Piece to recover'),pieceOptions(sourceVersion.value),
    Object.keys(pieceOptions(sourceVersion.value))[0]??'',null,recovery);
  sourceVersion.onchange=()=>{
    const options=pieceOptions(sourceVersion.value);
    sourcePiece.replaceChildren(...Object.entries(options).map(([id,name])=>{
      const option=document.createElement('option');option.value=id;option.textContent=name;return option;
    }));
  };
  button(tr('Recover as a copy'),()=>{
    const version=versions.find(item=>item.id===sourceVersion.value);
    const original=version?.document.pieces.find(item=>item.id===sourcePiece.value);
    check(canEdit&&version&&original,tr('Select a piece to recover.'));
    change((state,doc)=>{
      const copy=structuredClone(original);
      const box=bounds(contour(copy));
      const right=Math.max(...doc.pieces.map(item=>{
        const boundsNow=bounds(contour(item));
        return item.position[0]+boundsNow.x+boundsNow.w;
      }));
      copy.position[0]+=right+25-(copy.position[0]+box.x);
      copy.id=crypto.randomUUID();
      const base=`${copy.name} · ${tr('Recovered')}`;
      const names=new Set(doc.pieces.map(item=>item.name));
      copy.name=base;
      for(let suffix=2;names.has(copy.name);suffix++)copy.name=`${base} ${suffix}`;
      if(!doc.layers.some(layer=>layer.id===copy.layer))copy.layer=doc.layers[0].id;
      doc.pieces.push(copy);
      const marks=version.document.studio.markings?.filter(mark=>mark.piece===original.id)??[];
      state.markings.push(...structuredClone(marks).map(mark=>({...mark,id:crypto.randomUUID(),piece:copy.id})));
    });
  },recovery).disabled=!canEdit||!versions.length;
  note(tr('Eight versions per project. The first edit in each session creates a backup. Restoring keeps inventory and fabrics. Recalculate the layout.'),false,history);
  const feedback=foldout(tr('Pinned comments'));
  const copy=foldout(tr('Duplicate project'));
  const name=input(tr('Copy name'),'','text',copy);
  const duplicateProject=button('',()=>duplicate(name.value.trim(),p.collectionId,p.due),copy);
  iconLabel(duplicateProject,'save-project-as',tr('Duplicate project'));
  duplicateProject.disabled=!canEdit;
  const access=foldout(tr('Access and roles'));
  const current=select(tr('Local role'),roles,role,setRole,access);
  current.disabled=available('permissions')||!!w.managed;
  const roleGrid=el('div',null,access,'revision-roles');
  const capabilities={comment:'Add comments',production:'Production and stock',export:'Export files',edit:'Edit the design'};
  for(const [key,name] of Object.entries(roles)) {
    const card=button('',()=>setRole(key),roleGrid);
    card.setAttribute('aria-label',tr('Use role: {0}',name));
    card.setAttribute('aria-pressed',String(key===role));
    card.disabled=current.disabled;
    el('strong',name,card);
    const list=el('ul',null,card);
    for(const [action,label] of Object.entries(capabilities)) {
      const item=el('li',tr(label),list);
      item.dataset.allowed=String(roleCan(key,action,!!s.restricted));
    }
  }
  note(available('permissions')?tr('Access is managed by the team provider.'):w.managed?
    tr('Team provider unavailable. This project is read-only.'):
    tr('Set a local role here. Enforcing team permissions requires an identity and access provider.'),true,access);
  note(tr('View: inspect the project. Comment: add pins. Factory: manage tasks, stock, layouts and output. Edit: design and manage projects.'),false,access);
  const svg=drawing(root.pieces,s.markings);
  svg.classList.add('revision-drawing');
  const base=svg.viewBox.baseVal,extent=[base.x,base.y,base.width,base.height];
  const legend=revisionLegend();
  if(versions.length) {
    const selected=select(tr('Compare with'),Object.fromEntries(versions.map(v=>[v.id,`${v.name} · ${fullDate(v.at)}`])),versions[0].id,null,history);
    const showPrevious=input(tr('Show previous outline'),true,'checkbox',history);
    const timeline=el('div',null,overview,'revision-timeline');
    const now=el('div',null,timeline,'revision-current');
    now.append(outlineThumbnail(root.pieces));
    el('strong',tr('Current version'),now);
    el('small',tr('{0} piece(s)',root.pieces.length),now);
    const choices=el('div',null,timeline,'revision-versions');
    const cards=versions.map(version=>{
      const card=button('',()=>{
        selected.value=version.id;compare();
      },choices);
      card.title=fullDate(version.at);
      card.append(outlineThumbnail(version.document.pieces));
      const label=el('span',null,card,'revision-card-text');
      el('strong',version.name,label);
      el('small',ago(version.at),label);
      el('span',version.session?tr('Session backup'):tr('Snapshot'),label,
        `revision-kind${version.session?' auto':''}`);
      return {id:version.id,card};
    });
    const diff=el('div',null,view,'version-diff');
    const prefixes=Object.entries({added:'Added: {0}',removed:'Removed: {0}',modified:'Modified: {0}'})
      .map(([kind,key])=>[kind,tr(key,'\u0000').split('\u0000')[0]]);
    function compare() {
      const v=versions.find(v=>v.id===selected.value);
      const changed=compareVersion(v.document,root);
      diff.replaceChildren();
      const heading=el('h3',tr('{0} → current version',v.name),diff);
      el('span',tr('{0} change(s)',changed.length),heading,'draft-count');
      if(changed.length) {
        const list=el('ul',null,diff,'revision-changes');
        for(const label of changed)
          el('li',label,list).dataset.kind=prefixes.find(([,prefix])=>label.startsWith(prefix))?.[0]??'other';
      } else note(tr('No changes in the compared properties.'),false,diff);
      const actions=el('div',null,diff,'draft-action-row');
      const restoreButton=button('',()=>restore(v.id),actions);
      iconLabel(restoreButton,'undo',tr('Restore version'));
      restoreButton.disabled=!canEdit;
      el('small',fullDate(v.at),actions);
      for(const {id,card} of cards)card.setAttribute('aria-pressed',String(id===v.id));
      svg.querySelector('.baseline')?.remove();
      legend.querySelector('.previous').hidden=!showPrevious.checked;
      if(!showPrevious.checked) {
        svg.setAttribute('viewBox',extent.join(' '));
        return;
      }
      const overlay=svgElement('g',{class:'baseline','pointer-events':'none',opacity:.5});
      const previous=drawing(v.document.pieces);
      const box=previous.viewBox.baseVal,[x,y,w,h]=extent;
      const left=Math.min(x,box.x),top=Math.min(y,box.y);
      svg.setAttribute('viewBox',[left,top,Math.max(x+w,box.x+box.width)-left,Math.max(y+h,box.y+box.height)-top].join(' '));
      for(const path of previous.querySelectorAll('path[data-piece]')) {
        path.setAttribute('transform',path.parentElement.getAttribute('transform'));
        path.setAttribute('stroke','#db2777');path.setAttribute('stroke-dasharray','6 4');
        overlay.append(path);
      }
      svg.prepend(overlay);
    }
    selected.onchange=showPrevious.onchange=guard(compare);compare();
  } else {
    note(tr('No snapshots yet.'),false,overview);
    legend.querySelector('.previous').hidden=true;
  }
  function revisionLegend() {
    const box=el('div',null,view,'revision-legend');
    for(const [kind,label] of [['current','Current outline'],['previous','Previous outline'],['pin','Comment pin']]) {
      const item=el('span',null,box,kind);
      el('i',null,item).setAttribute('aria-hidden','true');
      el('span',tr(label),item);
    }
    return box;
  }
  view.append(svg,legend);
  const author=input(tr('Author'),'','text',feedback),message=editor(tr('Pinned comment'),'',feedback);
  const location=el('p',tr('Click a piece to place a pin.'),feedback);
  location.setAttribute('role','status');
  let pin;
  svg.onclick=guard(e=>{
    if(!canComment)return;
    const item=e.target.closest('g[data-layer]')?.querySelector('path[data-piece]')?.dataset.piece;
    const piece=root.pieces.find(q=>q.id===item);if(!piece)return;
    const {x,y}=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    pin={point:sub([x,y],piece.position),piece:item};
    location.textContent=`${piece.name} · ${pin.point.map(n=>n.toFixed(1)).join(', ')} mm`;
    svg.querySelector('.new-pin')?.remove();
    svg.append(svgElement('circle',{class:'new-pin',cx:x,cy:y,r:7/svg.getScreenCTM().a,fill:'#f59e0b'}));
  });
  const comments=fn=>change(state=>{
    const owner=activeProject(state.workshop);
    owner.comments??=[];fn(owner.comments);
  },true,'comment');
  button(tr('Pin comment'),()=>{
    check(pin,tr('Choose a position on the pattern'));
    comments(list=>list.push({...pin,id:crypto.randomUUID(),at:new Date().toISOString(),author:author.value.trim(),note:message.value.trim()}));
  },feedback).disabled=!canComment;
  author.disabled=message.disabled=!canComment;
  const thread=el('div',null,view,'revision-comments');
  const threadHead=el('h3',null,thread,'revision-thread-head');
  iconLabel(threadHead,'Revisions',tr('Pinned comments'));
  el('span',String(pinned.length),threadHead,'draft-count');
  if(!pinned.length)note(tr('Click a piece on the drawing to pin the first comment.'),false,thread);
  for(const [i,c] of pinned.entries()) {
    const piece=root.pieces.find(item=>item.id===c.piece);
    const card=el('article',null,thread,'atelier-card revision-comment');
    el('span',String(i+1),card,'revision-pin');
    const body=el('div',null,card,'revision-comment-body');
    const meta=el('div',null,body,'revision-comment-meta');
    el('strong',piece?.name??tr('Removed piece'),meta);
    el('span',c.author||tr('Studio'),meta);
    el('small',ago(c.at),meta).title=fullDate(c.at);
    note(c.note,false,body);
    if(canEdit)iconLabel(button('',()=>comments(list=>list.splice(i,1)),card),'apply',tr('Resolve'));
    if(!piece)continue;
    const [x,y]=add(c.point,piece.position),scale=1/svg.getScreenCTM().a;
    const g=svgElement('g',{transform:`translate(${x} ${y}) scale(${scale})`,'pointer-events':'none'});
    g.append(svgElement('circle',{r:10,fill:'#1d4ed8'}),svgElement('text',{y:4,fill:'white','text-anchor':'middle','font-size':12},i+1));
    svg.append(g);
  }
  if(available('sync')&&allowed(s,'edit')&&allowed(s,'export'))button(tr('Sync pattern and comments'),async()=>{
    const response=await provide('sync',{projectId:p.id,revision:p.revision,svg:exportSvg(root),comments:structuredClone(p.comments??[])});
    check(typeof response?.revision==='string'&&response.revision&&message.isConnected,tr('Remote revision missing or project changed'));
    change(state=>{activeProject(state.workshop).revision=response.revision;});status(tr('Revision synced: ')+response.revision);
  });
  if(available('publish')&&allowed(s,'edit')&&allowed(s,'export'))button(tr('Publish pattern'),async()=>{
    const grades=s.grade?gradedRows(root):[];
    const response=await provide('publish',{projectId:p.id,title:p.name,svg:exportSvg(root,{grades}),
      kind:grades.length?'graded':'made-to-measure',sizes:grades.map(g=>g.designation)});
    check(typeof response?.listing==='string'&&response.listing,tr('Missing listing reference'));
    status(tr('Listing: {0}',response.listing));
  });
}
