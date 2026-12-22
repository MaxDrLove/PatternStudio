import {construct,defaultsFor,pack} from './construction.js';
import {nest,sampleFabric} from './cutting.js';
import {initialStudio} from './library.js';

export function starterProject() {
  const project={version:1,locale:'en-US',unit:'cm',ease:'standard',garment_name:'Jersey T-shirt',
    measurements:{bust_cm:92,waist_cm:80,hip_cm:100,back_length_cm:40,arm_length_cm:58,upper_arm_cm:30},
    layers:[{id:'fabric',name:'Main fabric',color:'#1E293B',visible:true}],annotations:[]};
  const studio=initialStudio(project);
  const design={kind:'tshirt',mode:'visual',options:{...defaultsFor('tshirt'),seam:10,hem:22}};
  const fabric={...sampleFabric,id:'jersey',name:'Cotton jersey (estimate)',structure:'jersey',
    width:1600,gsm:190,thickness:.55,stretchWarp:15,stretchWeft:32,color:'#249a87'};
  const {pieces,markings,seams,resolved}=construct(studio.models[0],design);
  pack(pieces);
  const quantity=1;
  const layout=nest([{pieces,markings,label:project.garment_name,quantity}],fabric,{fold:true});
  Object.assign(studio,{design,resolved,markings,seams,fabrics:[fabric],fabricId:fabric.id,
    layout:{...layout,quantity,graded:false}});
  return {...project,pieces,studio};
}
