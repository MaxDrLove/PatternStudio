import {tr} from './i18n.js';
import {check} from './library.js';
import {add,sub,point} from './geometry.js';
import {svgElement} from './exchange.js';
import {el,button,guard} from './controls.js';

const limit=256;
export const isPenPath=line=>line.tool==='bezier';
export const strokeStyles={solid:'Solid',dashed:'Dashed',dotted:'Dotted',stitch:'Topstitch'};

// Dash lengths grow with the stroke so the pattern stays legible at every thickness.
export function strokeDash(style,width) {
  const sizes={dashed:[Math.max(5*width,8),Math.max(3*width,5)],dotted:[0,Math.max(2.2*width,4)],
    stitch:[Math.max(2.4*width,4),Math.max(1.8*width,3)]}[style];
  return sizes?sizes.map(value=>Math.round(value*10)/10).join(' '):undefined;
}

export function validatePenPath({points,handles,closed}) {
  check(typeof closed==='boolean'&&points.length>=(closed?3:2)&&points.length<=limit&&
    Array.isArray(handles)&&handles.length===points.length,tr('Invalid pen path'));
  for(const [index,vector] of handles.entries()) {
    point(vector);
    point(add(points[index],vector));
    point(sub(points[index],vector));
  }
}

export function penPath({points,handles,closed}) {
  const segment=(from,to)=>{
    const end=points[to].join(' ');
    if([...handles[from],...handles[to]].every(value=>value===0))return `L${end}`;
    return `C${add(points[from],handles[from]).join(' ')} ${sub(points[to],handles[to]).join(' ')} ${end}`;
  };
  let d=`M${points[0].join(' ')}`;
  for(let i=1;i<points.length;i++)d+=segment(i-1,i);
  return closed?`${d}${segment(points.length-1,0)}Z`:d;
}

export function sketchPen(svg,parent,{clamp,hit,read,newLine,save,replace,canEdit}) {
  const actions=el('div',null,parent,'sketch-pen-actions');
  const hint=el('small',null,actions);
  const finish=button(tr('Finish open path'),()=>commit(false),actions);
  const cancel=button(tr('Cancel pen path'),()=>{draft=undefined;render();},actions);
  const overlay=svgElement('g',{class:'sketch-pen-overlay','aria-hidden':'true'});
  svg.append(overlay);
  let mode,draft,selected=-1,drag,hover,guide;
  const active=()=>drag?.line??draft??(selected>=0?read(selected):undefined);
  function renderGuide() {
    if(!guide)return;
    if(hover&&!drag)guide.setAttribute('d',`M${draft.points.at(-1).join(' ')}L${hover.join(' ')}`);
    else guide.removeAttribute('d');
  }
  function render() {
    actions.hidden=!canEdit||(mode!=='pen'&&mode!=='anchors');
    hint.textContent=mode==='pen'
      ?tr('Click to add points, drag for curves, and click the first point to close.')
      :tr('Select a pen path, then drag its points or handles.');
    finish.hidden=cancel.hidden=mode!=='pen';
    finish.disabled=!draft||draft.points.length<2||!!drag;
    cancel.disabled=!draft||!!drag;
    overlay.replaceChildren();
    guide=undefined;
    const line=active();
    if(!line)return;
    const scale=svg.getScreenCTM()?.a||1;
    if(draft||drag) {
      const dash=strokeDash(line.dash,line.width);
      overlay.append(svgElement('path',{d:penPath(line),class:'sketch-pen-preview',
        stroke:line.color,'stroke-width':line.width,opacity:line.opacity??1,...(dash?{'stroke-dasharray':dash}:{})}));
    }
    if(draft) {
      guide=svgElement('path',{class:'sketch-pen-guide'});
      overlay.append(guide);
      renderGuide();
    }
    const firstCanClose=!!draft&&line.points.length>=3;
    const handles=[],anchors=[];
    for(const [i,p] of line.points.entries()) {
      const vector=line.handles[i],corner=vector.every(value=>value===0);
      const display=corner?[(p[0]>300?-1:1)*19/scale,0]:vector;
      const ends=corner?[1]:[-1,1];
      for(const sign of ends) {
        const [x,y]=add(p,display.map(value=>value*sign));
        overlay.append(svgElement('line',{x1:p[0],y1:p[1],x2:x,y2:y,class:'sketch-pen-guide'}));
        handles.push(svgElement('circle',{cx:x,cy:y,r:4.5/scale,
          class:'sketch-pen-handle','data-anchor-index':i,'data-handle-sign':sign}));
      }
      anchors.push(svgElement('circle',{cx:p[0],cy:p[1],r:(i===0&&firstCanClose?7:5)/scale,
        class:`sketch-pen-anchor${i===0&&firstCanClose?' sketch-pen-close':''}`,'data-anchor-index':i}));
    }
    overlay.append(...handles,...anchors);
  }
  function commit(closed) {
    if(!draft||drag)return;
    const next={...draft,closed};
    try {
      save(next);
      draft=hover=undefined;
    } finally {render();}
  }
  function down(event,origin) {
    svg.focus({preventScroll:true});
    const node=event.target.closest('[data-anchor-index]');
    const index=node?Number(node.dataset.anchorIndex):-1;
    if(mode==='anchors'&&!node) {
      selected=hit(origin,isPenPath);
      render();
      return;
    }
    const source=active();
    let line,anchor;
    if(index>=0&&source) {
      line=structuredClone(source);
      anchor=index;
    } else {
      line=draft?structuredClone(draft):newLine(origin);
      check(line.points.length<limit,tr('Limit: 256 points per pen path'));
      anchor=line.points.length;
      line.points.push(origin);
      line.handles.push([0,0]);
    }
    svg.setPointerCapture(event.pointerId);
    drag={line,anchor,sign:node?Number(node.dataset.handleSign??0):1,
      clickClose:!!draft&&draft.points.length>=3&&index===0&&!node.dataset.handleSign,
      origin,start:[event.clientX,event.clientY],changed:false};
    render();
  }
  function move(event,p) {
    if(!drag) {
      if(draft){hover=p;renderGuide();}
      return;
    }
    if(!drag.changed&&Math.hypot(event.clientX-drag.start[0],event.clientY-drag.start[1])<3)return;
    drag.changed=true;
    const {line,anchor,sign,origin}=drag;
    const base=activeBeforeDrag()?.points[anchor]??origin;
    if(sign)line.handles[anchor]=sub(clamp(p),line.points[anchor]).map(value=>value*sign);
    else line.points[anchor]=clamp(add(base,sub(p,origin)));
    render();
  }
  function activeBeforeDrag() {
    return draft??(selected>=0?read(selected):undefined);
  }
  function up() {
    if(!drag)return;
    const {line,clickClose,changed}=drag;
    drag=undefined;
    if(mode==='pen') {
      if(clickClose&&!changed){commit(true);return;}
      draft=line;hover=undefined;
    } else if(changed) {
      try {replace(selected,line);}
      finally {render();}
      return;
    }
    render();
  }
  svg.addEventListener('keydown',guard(event=>{
    if(!draft||mode!=='pen'||drag)return;
    const undo=(event.ctrlKey||event.metaKey)&&!event.shiftKey&&event.key.toLowerCase()==='z';
    if(!undo&&!['Escape','Enter','Backspace'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    if(event.key==='Enter'){if(draft.points.length>=2)commit(false);return;}
    if(event.key==='Escape')draft=undefined;
    else {
      draft.points.pop();draft.handles.pop();
      if(!draft.points.length)draft=undefined;
    }
    hover=undefined;
    render();
  }));
  return {down,move,up,render,
    pending:()=>!!draft,
    mode(next){mode=next;selected=-1;render();},
    lost(){if(drag){drag=undefined;render();}},
    leave(){if(hover){hover=undefined;renderGuide();}}
  };
}
