import {Group} from 'three';
import {tr} from './i18n.js';
import {viewport,exportMesh,disposeObject} from './mannequin.js';
import {el,note,button,select,input,guard,pairs,iconLabel} from './controls.js';
import {foldout} from './cad.js';
import {imageBytes} from './presentation.js';

const display={grid:false,wire:false,body:'solid',lighting:'studio'};

// Separate scenes keep two profiles side by side even when viewed in profile.
// They use the same camera in millimeters, rather than scaling each to fill its pane.
export function mountScene(host,items,{change,download,editable,canExport,patternComparison=false}) {
  const fitting=!!items[0].result;
  host.className='scene';
  const tools=el('div',null,host,'scene-tools');
  const stage=el('div',null,host,'scene-stage');
  const cameras=[],roots=[];
  const hosts=items.map(({body,profile,result,label})=>{
    const root=new Group().add(body);
    if(result)root.add(result.group);
    roots.push(root);
    const pane=el('div',null,stage,'scene-pane');
    if(result) {
      const caption=el('div',null,pane,'scene-caption');
      el('strong',label??profile.name,caption);
      el('span',tr('{0} contacts · {1} tight vertices · peak {2}%',result.contacts,result.restrictive,
        (result.peak*100).toFixed(1)),caption);
    }
    return el('div',null,pane,'scene-frame');
  });
  function dispose() {
    cameras.forEach(cam=>cam.dispose());
    roots.slice(cameras.length).forEach(disposeObject);
  }
  const garments=()=>items.map(item=>item.result.group);
  const selection=id=>items.map(({result})=>result.group.children.filter(m=>m.userData.pieceId===id));
  const all=()=>primary.frame(roots);
  const orient=el('div',null,tools);
  for(const [id,title] of Object.entries({front:tr('Front'),back:tr('Back'),side:tr('Side'),perspective:tr('Perspective')}))
    button(title,()=>primary.view(id),orient);
  const framing=el('div',null,tools);
  if(fitting)iconLabel(button('',()=>primary.frame(garments()),framing),'fitView',tr('Frame garment'));
  iconLabel(button('',all,framing),'zoomOut',tr('Full view'));
  const modes=el('div',null,tools);
  function appearance() {
    for(const {body,result} of items) {
      if(result) {
        body.visible=display.body!=='hidden';
        const ghost=display.body==='ghost';
        body.traverse(n=>{
          if(!n.isMesh)return;
          for(const mat of [n.material].flat()) {
            mat.transparent=ghost;mat.opacity=ghost?.22:1;mat.depthWrite=!ghost;
          }
        });
      }
      (result?.group??body).traverse(n=>{
        if(n.isMesh)for(const mat of [n.material].flat())mat.wireframe=display.wire;
      });
    }
    cameras.forEach(cam=>cam.grid(display.grid));
  }
  if(fitting)select(tr('Body'),{solid:tr('Visible'),ghost:tr('Translucent'),hidden:tr('Hidden')},
    display.body,id=>{display.body=id;appearance();},modes);
  for(const [key,label] of [['grid',tr('Grid')],['wire',tr('Wireframe')]]) {
    const field=input(label,display[key],'checkbox',modes);
    field.onchange=guard(()=>{display[key]=field.checked;appearance();});
  }
  const hint=el('div',null,host,'scene-hint');
  el('span',tr('Drag to rotate, right-drag to pan and scroll to zoom.'),hint);
  if(fitting)el('span',items[0].result.source,hint);
  // Measure only after both captions and toolbars have their final dimensions.
  try {
    for(const [i,frame] of hosts.entries()) {
      const camera=viewport(frame,roots[i]);
      camera.lighting(display.lighting);cameras.push(camera);
    }
    appearance();
    if(fitting)cameras[0].frame(garments(),'front');
  } catch(error) {
    dispose();host.replaceChildren();host.className='';
    throw error;
  }
  const primary=cameras[0];
  let syncing=false;
  if(cameras.length>1)for(const cam of cameras) {
    if(cam!==primary)cam.restore(primary.cameraState());
    cam.onMove(()=>{
      if(syncing)return;
      syncing=true;
      try {
        for(const other of cameras)if(cam!==other)other.restore(cam.cameraState());
      } finally {syncing=false;}
    });
  }
  if(items.length>1)note(patternComparison?
    tr('Comparing pattern versions. Cameras move together; export and drawing use the current pattern.'):
    tr('The pattern is unchanged. Cameras move together. Export and drawing use the first view.'));
  const outputs=foldout(tr('3D export'));
  const format=select('Export',pairs(['obj','gltf','glb','usdz']),'glb',null,outputs);
  const exportButton=button('',async()=>{
    const object=fitting&&display.body==='hidden'?items[0].result.group:roots[0];
    download(tr('Model.{0}',format.value),await exportMesh(object,format.value));
  },outputs);
  iconLabel(exportButton,'save-project',tr('Export scene'));
  exportButton.disabled=!canExport;
  const render=foldout(tr('Rendering and animation'));
  select(tr('Lighting'),{
    studio:tr('Balanced studio'),soft:tr('Soft fill'),warm:tr('Warm studio'),dramatic:tr('Dramatic')
  },display.lighting,mode=>{
    display.lighting=mode;cameras.forEach(cam=>cam.lighting(mode));
  },render);
  note(tr('Lighting changes affect the preview only; exported materials are unchanged.'),false,render);
  const animations={stop:tr('Stop'),spin:tr('360° turntable'),keys:tr('Saved views')};
  if(items.every(item=>!item.profile.mesh))animations.walk=tr('Schematic walk');
  const frames=el('span','',render);
  button(tr('Add keyframe'),()=>{
    const counts=cameras.map(cam=>cam.addFrame());
    frames.textContent=tr('{0} view(s)',counts[0]);
  },render);
  select('Animation',animations,'stop',mode=>cameras.forEach(cam=>cam.animate(mode)),render);
  note(tr('Keyframes last for the current 3D session. The walk is illustrative, not a dynamic cloth simulation.'),false,render);
  button(tr('Render JPG · 2560 px'),()=>download(tr('View.jpg'),imageBytes(primary.capture(2560))),render).disabled=!canExport;
  button(tr('Attach view to tech pack'),()=>{
    const image=primary.capture(1200);
    change(state=>{state.tech??={};state.tech.image=image;});
  },render).disabled=!editable;
  return {
    cameras,dispose,restore:primary.restore,cameraState:primary.cameraState,
    key:JSON.stringify(items.map(({profile})=>[profile.id,profile.mesh?.filename])),
    theme:()=>cameras.forEach(cam=>cam.theme()),
    framePiece:id=>primary.frame(selection(id).flat()),
    highlight:id=>selection(id).forEach((meshes,i)=>cameras[i].highlight(meshes)),
    replace(next) {
      items[0].body=next;roots[0]=new Group().add(next);
      primary.replace(roots[0]);appearance();
    }
  };
}
