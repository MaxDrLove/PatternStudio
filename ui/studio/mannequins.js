import {tr,localized} from './i18n.js';
import {check,migrateModel,validateModel} from './library.js';

export const forms=localized(()=>({
  woman:tr('Woman'),man:tr('Man'),teenGirl:tr('Teen girl'),teenBoy:tr('Teen boy'),
  girl:tr('Girl'),boy:tr('Boy'),baby:tr('Baby')
}));
export const statures=localized(()=>({short:tr('Short stature'),regular:tr('Medium height'),tall:tr('Tall stature')}));
const builds=localized(()=>({
  regular:tr('Regular'),slim:tr('Slim'),full:tr('Plus size'),athletic:tr('Athletic'),hourglass:tr('Hourglass'),
  pear:tr('Pear (triangle)'),broad:tr('Inverted triangle'),straight:tr('Rectangle'),apple:tr('Apple (oval)')
}));

// Estimated fitting blocks in cm at medium height, not percentiles, sizing standards or growth charts.
const keys=['height','neck','shoulder','chest','bust','underbust','waist','hip','arm_length','upper_arm',
  'wrist','torso','back_length','inseam','outseam','thigh','knee','calf','ankle','head'];
const blocks={
  woman:    [166,35,38,87,92,78,74,100,58,29,16,43,40,76,101,57,37,36,22,56],
  man:      [178,39,46,100,99,92,85,100,63,33,17.5,47,44,82,108,57,39,38,23,57.5],
  teenGirl: [160,32,36,80,83,72,68,89,55,25,15,40,38,74,98,51,34,33,21,55],
  teenBoy:  [170,35,41,88,86,80,74,91,60,27,16,43,41,80,104,52,36,35,22,56],
  girl:     [128,28,30,64,65,61,58,69,44,21,13,32,30,58,77,39,28,26,17,52],
  boy:      [130,29,31,66,66,63,60,69,45,21,13,32,30,59,78,40,28,27,17,53],
  baby:     [74,23,20,47,47,46,47,49,22,15,11,20,18,26,36,27,20,18,13,45]
};
const shapeKeys=['neck','shoulder','chest','bust','underbust','waist','hip','upper_arm','wrist','thigh','knee','calf','ankle'];
// Adult girths per body type. Women follow the Female Figure Identification Technique (FFIT) bust/waist/hip
// rules, men the tailoring chest-to-waist drop; apple types exceed the WHO waist-to-hip risk ratio.
const shapes={
  woman:{
    regular:  [35,38,87,92,78,74,100,29,16,57,37,36,22],
    slim:     [33,37,80,84,71,64,90,25.5,15,51,34.5,33,21],
    full:     [39,40.5,106,116,98,100,124,38,18,71,43,42,24.5],
    athletic: [35,40,89,91,78,70,96,31,16,58,37,38,22],
    hourglass:[35,38,89,96,79,70,97,29.5,16,58,37,36,22],
    pear:     [34,37,84,88,75,78,100,29,16,62,38.5,37,22],
    broad:    [36,41.5,94,100,84,80,90,30,16.5,54,36,35,22],
    straight: [35,38.5,87,90,78,77,95,29,16,56,37,36,22],
    apple:    [38,39,98,104,92,96,101,34,17,62,40,38,23.5]
  },
  man:{
    regular:  [39,46,100,99,92,85,100,33,17.5,57,39,38,23],
    slim:     [36.5,44,91,90,84,76,91,28.5,16.5,51,36,35,22],
    full:     [44,48,118,117,112,113,118,39,19,68,43,42,25],
    athletic: [41,49,110,109,98,86,99,38,18,62,40,40,23.5],
    pear:     [38.5,43,95,94,89,88,104,31,17,61,40,38,23],
    broad:    [41,50,112,111,99,88,98,36,18,59,39.5,39,23.5],
    straight: [39.5,45,98,97,92,90,98,32,17.5,56,39,37.5,23],
    apple:    [43,46,110,109,106,112,106,36,18.5,62,41,40,24]
  }
};
const adultOf=form=>['woman','teenGirl','girl'].includes(form)?'woman':'man';
const depthOffset={regular:0,slim:-.04,full:.09,athletic:.02,hourglass:0,pear:-.01,broad:.01,straight:.01,apple:.1};

export function buildOptions(form) {
  const all=builds,{regular,slim,full,athletic}=all;
  if(form==='woman'||form==='man')return Object.fromEntries(Object.keys(shapes[form]).map(key=>[key,all[key]]));
  return form.startsWith('teen')?{regular,slim,full,athletic}:{regular,slim,full};
}

export function mannequin(form,build='regular',stature='regular') {
  check(Object.hasOwn(blocks,form)&&Object.hasOwn(buildOptions(form),build)&&Object.hasOwn(statures,stature),
    tr('Unknown mannequin preset'));
  const adult=form==='woman'||form==='man',baby=form==='baby',teen=form.startsWith('teen');
  const values=blocks[form],m=Object.fromEntries(keys.map((k,i)=>[k,values[i]]));
  const delta=(adult?10:teen?(form==='teenBoy'?9:8):baby?6:8)*({short:-1,regular:0,tall:1})[stature];
  // Younger bodies keep the adult type only partially: teens 80 %, children 55 %, babies 30 %.
  const intensity=adult?1:teen?.8:baby?.3:.55,table=shapes[adultOf(form)];
  for(const [i,key] of shapeKeys.entries()) {
    const type=adult?table[build][i]-table.regular[i]:(table[build][i]/table.regular[i]-1)*m[key]*intensity;
    // Taller bodies grow slightly in girth and more across the shoulders; babies grow with age.
    const growth=key==='shoulder'?.55:baby?.5:.24;
    m[key]=(m[key]+type)*(1+delta/values[0]*growth);
  }
  for(const [key,fraction] of Object.entries({height:1,inseam:.53,outseam:.61,torso:.24,back_length:.24,
    arm_length:.35,head:baby?.3:adult||teen?.04:.07}))m[key]+=delta*fraction;
  m.rise=m.outseam-m.inseam;m.front_length=m.torso;m.hip_depth=m.rise*.75;
  m.front_shoulder=m.shoulder*.45;m.back_shoulder=m.shoulder*.55;
  for(const key of keys)m[key]=Math.round(m[key]*10)/10;
  const depth=(baby?.9:adult?.76:.8)+depthOffset[build]*(adult?1:intensity);
  return validateModel(migrateModel({
    id:crypto.randomUUID(),library:tr('Mannequins'),age:adult?'adult':'child',pose:15,depth:+depth.toFixed(2),
    name:[forms[form],builds[build],statures[stature]].join(' · '),measurements:m,
    measurement_sources:Object.fromEntries(Object.keys(m).map(key=>[key,'estimated'])),
    preset:{source:'PatternStudio',version:'3',status:'estimated',form,build,stature}
  }));
}
