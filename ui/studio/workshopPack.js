import {tr} from './i18n.js';
import {cutSpec} from './cutting.js';
import {jerseyTshirtGuide,jumpsuitSewingGuide,sleepShortsSewingGuide,wrapSkirtSewingGuide} from './sewing.js';
import {printPlan,renderSheets} from './printing.js';
import {el,button,note,table} from './controls.js';

const guides=[jerseyTshirtGuide,jumpsuitSewingGuide,sleepShortsSewingGuide,wrapSkirtSewingGuide];

export function showWorkshopPack(project,print=()=>window.print()) {
  const root=el('div',null,document.body,'print-report workshop-pack');
  const bar=el('div',null,root,'bar');
  button(tr('Print workshop pack / PDF'),print,bar);
  button(tr('Close document'),()=>root.remove(),bar);
  const fabric=project.studio.fabrics.find(item=>item.id===project.studio.fabricId);
  const model=project.studio.models.find(item=>item.id===project.studio.modelId);
  const plan=printPlan(project,{paper:'Letter',calibration:true,assemblyMap:true});
  const style=el('style','',root);
  const cover=el('section',null,root,'workshop-pack-cover');
  el('h1',tr('Workshop production pack'),cover);
  el('h2',project.garment_name,cover);
  el('p',tr('Profile: {0} · Size: {1} · Fabric: {2}',model?.name??'—',
    model?.designation??tr('Not specified'),fabric?.name??tr('Not specified')),cover);
  el('p',tr('Created {0}',new Date().toLocaleDateString()),cover);
  const rows=project.pieces.map(item=>{
    const spec=cutSpec(item,project.studio.markings);
    return [item.name,`${spec.copies} ×`,spec.fold?tr('Cut on fold'):spec.mirrored?tr('Cut mirrored'):tr('Cut separately'),
      item.cut_instruction||'—'];
  });
  el('h2',tr('Cutting checklist'),root);
  table([tr('Piece'),tr('Quantity'),tr('Method'),tr('Instructions')],rows,root);
  if(fabric) {
    el('h2',tr('Fabric and machine settings'),root);
    const choice=project.studio.tech?.finishChoices?.[fabric.id];
    table([tr('Fabric'),tr('Composition'),tr('Chosen finish'),tr('Needle'),tr('Thread'),tr('Stitch')],
      [[fabric.name,fabric.composition,choice?.finish??'—',choice?.needle??'—',choice?.thread??'—',choice?.stitch??'—']],root);
  }
  const guide=guides.map(build=>build(project)).find(Boolean);
  if(guide) {
    el('h2',guide.title,root);
    note(guide.intro,false,root);
    for(const [index,step] of guide.steps.entries()) {
      el('h3',`${index+1}. ${step.title}`,root);
      note(step.note,false,root);
    }
  }
  const fitting=project.studio.tech?.fittingNotes??[];
  if(fitting.length) {
    el('h2',tr('Fitting notes by piece'),root);
    table([tr('Piece'),tr('Toile iteration'),tr('Adjustment'),tr('Notes')],
      fitting.map(item=>[item.pieceName,item.iteration,item.adjustment,item.note]),root);
  }
  el('h2',tr('Full-scale pattern pages'),root);
  note(tr('Print at 100% on US Letter paper. Verify the calibration square before cutting.'),true,root);
  const pages=el('div',null,root,'workshop-pack-sheets');
  renderSheets(plan,pages,style);
  return root;
}
