import {command,piece} from '../geometry.js';
import {pack} from '../construction.js';

// Original starter geometry, kept to test projects saved without studio data.
export function legacyStarterProject() {
  const layers=[
    {id:'fabric',name:'Main fabric',color:'#1E293B',visible:true},
    {id:'lining',name:'Lining',color:'#0EA5E9',visible:true},
    {id:'notions',name:'Notions',color:'#7C3AED',visible:true}];
  const measurements={bust_cm:92,waist_cm:80,hip_cm:100,back_length_cm:40,arm_length_cm:58,upper_arm_cm:30};
  const pieces=[];
  const add=(id,name,commands,layer='fabric')=>{
    const p=piece(id,name,[...commands,command('Z')]);
    p.layer=layer;p.cut_instruction=`Cut 2x - ${layers.find(item=>item.id===layer).name}`;
    pieces.push(p);return p;
  };
  const polygon=(id,name,points,layer)=>add(id,name,points.map((pt,i)=>command(i?'L':'M',pt)),layer);
  const front=(measurements.bust_cm+4)*10*.27,waist=(measurements.waist_cm+4)*10*.24,back=measurements.back_length_cm*10;
  polygon('bodice-front-center','Bodice - center front',[[0,0],[front*.55,-28],[front,back*.92],[waist,back],[0,back]]);
  polygon('bodice-front-side','Bodice - side front',[[0,0],[front*.48,-28],[front*.58,back*.92],[waist*.58,back],[0,back*.86]]);
  polygon('bodice-back-side','Bodice - side back',[[0,0],[front*.5,10],[front*.62,back*.87],[waist*.6,back],[0,back]]);
  for(const n of [1,2]) {
    const p=polygon(`bodice-back-lacing-${n}`,`Bodice - laced back ${n}`,[[0,0],[front*.5,0],[front*.47,back],[0,back]]);
    p.role='lace-back';
    p.notches=Array.from({length:6},(_,i)=>({position:[n===1?14:front*.5-14,back*(i+1)/7],type:'double',label:`Eyelet ${i+1}`}));
  }
  polygon('facing-front','Front facing',[[0,0],[front,-28],[front+35,40],[0,55]],'lining');
  polygon('facing-back','Back facing',[[0,0],[front,0],[front+25,55],[0,55]],'lining');
  const sleeveWidth=Math.max(measurements.upper_arm_cm*10*2.2,420),sleeveLength=measurements.arm_length_cm*10;
  for(const [id,name] of [['gauche','Left'],['droite','Right']]) {
    add(`sleeve-${id}`,`${name} sleeve`,[command('M'),command('C',[sleeveWidth*.12,-sleeveLength*.1],
      [sleeveWidth*.88,-sleeveLength*.1],[sleeveWidth,0]),command('L',[sleeveWidth*.82,sleeveLength]),
      command('L',[sleeveWidth*.18,sleeveLength])]);
    const w=sleeveWidth*.82,step=w/8,h=45,band=h*.25;
    add(`cuff-${id}`,`${name} scalloped cuff`,[command('M'),command('L',[w,0]),command('L',[w,band]),
      ...Array.from({length:8},(_,i)=>command('C',[w-(i+.2)*step,h],[w-(i+.8)*step,h],[w-(i+1)*step,band]))],'lining');
  }
  polygon('skirt-front','Skirt - front',[[0,0],[400,0],[500,460],[0,530]]);
  polygon('skirt-back','Skirt - back',[[0,0],[400,0],[500,460],[0,460]]);
  polygon('overskirt','Overskirt',[[0,0],[1500,0],[1500,300],[0,300]]);
  for(let n=1;n<=6;n++)polygon(`lace-tie-${n}`,`Lacing tie ${n}`,[[0,0],[220,0],[220,12],[0,12]],'notions');
  pack(pieces);
  return {version:1,locale:'en-US',unit:'cm',ease:'standard',garment_name:'Medieval corset dress',
    measurements,layers,pieces,annotations:[{text:'Dimensions in millimeters - check the fit on a test garment before cutting.',
      position:[0,-80],font_size:16,piece:''}]};
}
