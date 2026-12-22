import {tr,localized} from './i18n.js';
import {check, number, validateModel, applyRow} from './library.js';
import {evaluate,refreshNotches,variablesFor} from './formula.js';
import {add, sub, mul, end, endKey, command as cmd, piece, contour, bounds, area,edges,edgeLength,atLength,curveLength,point,
  transform, validatePieces, seamReport, constrain} from './geometry.js';

export const templates = localized(()=>({
  shirt:tr('Shirt'), blouse:tr('Blouse'), polo:tr('Polo shirt'), tshirt:'T-shirt', tank:tr('Tank top'),
  tunic:tr('Tunic'), sweater:tr('Sweater'), cardigan:tr('Cardigan'), pants:tr('Pants'), shorts:tr('Shorts'),
  skirt:tr('Skirt'), gatheredskirt:tr('Gathered skirt'), wrapskirt:tr('Wrap skirt'),
  joggers:tr('Joggers'), sleepshorts:tr('Sleep shorts'),
  dress:tr('Dress'), nightgown:tr('Nightgown'), jacket:tr('Jacket'), blazer:tr('Blazer'),
  coat:tr('Coat'), raincoat:tr('Raincoat'), parka:tr('Parka'), bathrobe:tr('Bathrobe'), underwear:tr('Briefs'),
  bra:tr('Bra'), sportsbra:tr('Sports bra'), sportswear:tr('Sports top'), workwear:tr('Work jacket'),
  jeans:tr('Jeans'),leggings:tr('Leggings'), hoodie:tr('Hoodie'), swimsuit:tr('One-piece swimsuit'),
  swimtrunks:tr('Swim trunks'), onesie:tr('Baby body'), bodysuit:tr('Bodysuit'), jumpsuit:tr('Jumpsuit'),
  romper:tr('Romper'), pajamas:tr('Pajamas set'), overalls:tr('Overalls'), apron:tr('Apron'),
  vest:tr('Vest'), cape:tr('Cape'), tote:tr('Tote bag'), beanie:tr('Beanie'), scarf:tr('Scarf'),
  custom:tr('Custom pattern')
}));
export const options = {ease:40, seam:15, hem:30, length:0, sleeve:0, neckline:0, armhole:0, bagDepth:100};
export const fits={fitted:0,semi:40,loose:100,oversize:160,stretch:-30};
export const fittingAdjustments=localized(()=>({
  wrapskirt:{key:'overlapAdjustment',title:tr('Overlap adjustment'),
    advice:tr('If the fronts open when you walk or sit, increase the overlap. A negative value reduces it. Check the inside tie on a toile.')},
  sleepshorts:{key:'riseAdjustment',title:tr('Rise adjustment'),
    advice:tr('If the crotch pulls when you sit, deepen the rise. If it hangs too low, try a negative value. Fit the elastic separately.')}
}));
export function defaultsFor(kind) {
  if(kind==='wrapskirt')return {...options,overlapAdjustment:0};
  if(kind==='sleepshorts')return {...options,ease:fits.loose,riseAdjustment:0};
  if(['joggers','gatheredskirt'].includes(kind))return {...options,ease:fits.loose};
  if(['beanie','swimsuit','bodysuit','leggings','swimtrunks','bra','sportsbra'].includes(kind))
    return {...options,ease:fits.stretch,seam:8,hem:15};
  if(kind==='onesie')return {...options,ease:fits.stretch,seam:8,hem:12};
  if(kind==='vest')return {...options,sleeveStyle:'none',neckShape:'v',collar:'none'};
  if(kind==='tank')return {...options,sleeveStyle:'none',collar:'none'};
  if(kind==='polo')return {...options,sleeveStyle:'short',collar:'stand'};
  if(kind==='sweater')return {...options,ease:fits.loose,sleeveStyle:'long',cuff:'band'};
  if(kind==='cardigan')return {...options,ease:fits.loose,collar:'flat',pocket:'patch'};
  if(kind==='blazer')return {...options,ease:fits.semi,collar:'flat',pocket:'patch'};
  if(['raincoat','parka'].includes(kind))return {...options,ease:fits.loose,collar:'stand',pocket:'patch'};
  if(kind==='bathrobe')return {...options,ease:fits.loose,length:0,collar:'flat',pocket:'patch'};
  if(kind==='tunic')return {...options,ease:fits.loose,length:0,cut:'straight'};
  if(kind==='nightgown')return {...options,ease:fits.loose,sleeveStyle:'none'};
  if(kind==='pajamas')return {...options,ease:fits.loose,sleeveStyle:'long'};
  if(kind==='romper')return {...options,ease:fits.loose,sleeveStyle:'short'};
  if(kind==='cape')return {...options,ease:0,seam:10,hem:15};
  if(kind==='tote')return {...options,ease:0,seam:10,hem:15};
  if(kind==='hoodie')return {...options,ease:fits.loose,cuff:'band',cut:'straight'};
  return {...options};
}

// Earlier generated blocks reversed both waistband stitches and closed the
// briefs' leg openings. Never rewrite a seam table saved by the designer.
export function restoreBlockSeams(s) {
  if(!s.design||s.design.seams||!Array.isArray(s.seams)||s.seams.some(row=>!row?.a||!row?.b))return;
  if(['jeans','leggings'].includes(s.design.kind)) {
    const front=s.seams.find(({a,b})=>a[0]==='front'&&a[1]===0&&b[0]==='waistband'&&b[1]===0);
    const back=s.seams.find(({a,b})=>a[0]==='back'&&a[1]===0&&b[0]==='waistband'&&b[1]===1);
    if(front?.reverse===false&&back?.reverse===true) {front.reverse=true;back.reverse=false;}
  } else if(s.design.kind==='underwear') {
    const opening=s.seams.find(({a,b})=>a[0]==='front'&&a[1]===4&&b[0]==='back'&&b[1]===4);
    if(opening&&s.seams.length===2)opening.a[1]=opening.b[1]=2;
  }
}
const M=(x,y)=>cmd('M',[x,y]), L=(x,y)=>cmd('L',[x,y]), Z=()=>cmd('Z');
const Q=(x,y,u,v)=>cmd('Q',[x,y],[u,v]);
const C=(x,y,u,v,a,b)=>cmd('C',[x,y],[u,v],[a,b]);

// With fixed horizontal coordinates and proportional vertical controls, the
// sewn length increases monotonically with the height of the curve.
function fitCurve(target,points,message) {
  let low=0,high=target;
  check(curveLength(points(0))<target,message);
  while(high-low>.0001) {
    const mid=(low+high)/2;
    if(curveLength(points(mid))<target)low=mid;
    else high=mid;
  }
  return points((low+high)/2);
}

export function dimensions(model, ease,kind) {
  return dimensionsFromMeasurements(validateModel(model).measurements,ease,kind);
}

export function dimensionsFromMeasurements(measurements,ease,kind) {
  const body=Object.fromEntries(Object.entries(measurements).map(([key,v])=>[key,v*10]));
  const finished={...body};
  for(const key of ['chest','bust','waist','hip','upper_arm','thigh']) {
    finished[key]+=number(ease,tr('Ease'),-150,600);
    check(finished[key]>0,tr('Negative ease is too large'));
  }
  if(kind==='beanie') {
    finished.head=(body.head??body.height/3)+ease;
    check(finished.head>0,tr('Negative ease is too large'));
  }
  return finished;
}

export function circumferenceKeys(kind) {
  if(kind==='beanie')return ['head'];
  if(kind==='scarf')return [];
  if(['jeans','pants','shorts','underwear','skirt','gatheredskirt','wrapskirt','joggers','sleepshorts','leggings','overalls','swimtrunks'].includes(kind))
    return ['waist','hip'];
  if(['bra','sportsbra'].includes(kind))return ['bust','underbust'];
  if(kind==='swimsuit')return ['bust','waist','hip'];
  return ['bust','waist','hip','upper_arm'];
}

export function draft(model, kind, input={}, source=null) {
  check(Object.hasOwn(templates,kind),tr('Unknown garment'));
  const o={...defaultsFor(kind),...input};
  for(const key of Object.keys(options)) if(key!=='ease') number(o[key],key,0,5000);
  const m=dimensions(model,o.ease,kind), pieces=[],seams=[],markings=[];
  // Grade automatic details for smaller bodies; explicit lengths and ease stay in mm.
  const detail=model.age==='child'?Math.min(1,m.height/1600):1;
  const panel=(id,name,commands,bottom,fold=false)=>{
    const p=piece(id,name,commands,o.seam,o.hem,bottom);
    const {x,y,w,h}=bounds(contour(p));
    p.grain_start=[x+w*.46,y+h*.25]; p.grain_end=[x+w*.46,y+h*.75];
    if(fold) {
      p.cut_instruction=tr('Cut on fold');
      p.seams.at(-1).millimeters=0;
      markings.push({piece:id,kind:'fold',points:[end(commands.at(-2)),commands[0].p1]});
    } else p.cut_instruction=tr('Cut 2x mirrored');
    pieces.push(p);
    return p;
  };
  const pair=(a,b,i,j=i,reverse=i!==j)=>seams.push({a:[a,i],b:[b,j],tolerance:2,ease:0,reverse});
  function midNotch(p,index,label) {
    const edge=edges(p,.005)[index];
    p.notches.push({position:atLength(edge,edgeLength(edge)/2)[0],type:'v',label});
  }
  function waistband(front,back,height,frontReverse) {
    const w=front+back;
    const band=panel('waistband',tr('Waistband'),[M(0,0),L(front,0),L(w,0),L(w,height*2),L(0,height*2),Z()],0,true);
    markings.push({piece:'waistband',kind:'fold',points:[[0,height],[w,height]]});
    pair('front','waistband',0,0,frontReverse);
    pair('back','waistband',0,1,!frontReverse);
    return band;
  }
  if(['pajamas','jumpsuit','romper'].includes(kind)) {
    const joined=kind!=='pajamas';
    const upper=draft(model,'dress',{...o,length:m.back_length,waistJoin:true,
      splitBack:joined,
      sleeveStyle:o.sleeveStyle??(kind==='pajamas'?'long':'short')});
    const shoulders=upper.seams.find(seam=>seam.a[0]==='front'&&seam.a[1]===1&&
      seam.b[0]==='back'&&seam.b[1]===1);
    check(shoulders,tr('Missing seam link'));
    shoulders.reverse=true;
    const lower=draft(model,kind==='romper'?'shorts':'pants',{...o,length:joined?o.length:0});
    const append=(block,prefix,label)=>{
      const ids=new Map(block.pieces.map(p=>[p.id,`${prefix}-${p.id}`]));
      for(const p of block.pieces) {
        p.id=ids.get(p.id);p.name=`${label} · ${p.name}`;pieces.push(p);
      }
      for(const seam of block.seams) {
        seam.a[0]=ids.get(seam.a[0]);seam.b[0]=ids.get(seam.b[0]);seams.push(seam);
      }
      for(const marking of block.markings) {
        marking.piece=ids.get(marking.piece);markings.push(marking);
      }
      return ids;
    };
    const upperLabel=kind==='pajamas'?tr('Pajama top'):kind==='romper'?tr('Rompers top'):tr('Jumpsuit bodice');
    const lowerLabel=kind==='pajamas'?tr('Pajama bottoms'):kind==='romper'?tr('Rompers shorts'):tr('Jumpsuit legs');
    const upperIds=append(upper,'upper',upperLabel),lowerIds=append(lower,'lower',lowerLabel);
    for(const side of ['front','back']) {
      const upperId=upperIds.get(side),lowerId=lowerIds.get(side);
      seams.push({a:[upperId,4],b:[lowerId,0],tolerance:2,ease:0,reverse:!joined});
      const back=side==='back',fraction=joined?.4:.5,waist=m.waist/4;
      const upperY=m.back_length-(back?m.rise*.08*fraction:0);
      const lowerY=back?-m.rise*.08*fraction:0;
      const type=back?'double':'v',label=tr(back?'Back waist join':'Front waist join');
      pieces.find(p=>p.id===upperId).notches.push({position:[waist*(1-fraction),upperY],type,label});
      pieces.find(p=>p.id===lowerId).notches.push({position:[waist*fraction,lowerY],type,label});
    }
  } else if(['bra','sportsbra'].includes(kind)) {
    const under=m.underbust??m.bust*.8;
    const cupWidth=Math.max(100,(m.bust-under)*.7+under*.18),cupHeight=Math.max(70,(m.bust-under)*.45);
    const cup=panel('cup',tr('Bra cup'),[M(0,cupHeight),Q(0,0,cupWidth*.5,0),
      Q(cupWidth,cupHeight*.16,cupWidth,cupHeight),L(0,cupHeight),Z()],4);
    cup.cut_instruction=tr('Cut 2x mirrored');
    const band=panel('band',tr('Bra band'),[M(0,0),L(under*.72,0),L(under*.72,45),L(0,45),Z()]);
    band.cut_instruction=tr('Cut 2x mirrored');
    const strap=panel('strap',tr('Shoulder strap'),[M(0,0),L(30,0),L(30,m.shoulder*.52),L(0,m.shoulder*.52),Z()]);
    strap.cut_instruction=tr('Cut 2x');
    markings.push({piece:'cup',kind:'assembly',points:[[cupWidth*.25,cupHeight*.5],[cupWidth*.75,cupHeight*.5]]});
  } else if(kind==='apron') {
    const width=Math.max(300,m.hip*.75),length=o.length||m.back_length*1.8,bib=Math.min(width*.52,m.bust*.65);
    const top=(width-bib)/2;
    const right=width-top*.2;
    const body=panel('apron',tr('Apron body'),[M(top,0),L(top+bib,0),L(right,length*.38),
      L(width,length),L(0,length),L(top*.2,length*.38),Z()],4);
    body.cut_instruction=tr('Cut 1x');
    const ties=panel('ties',tr('Apron ties'),[M(0,0),L(50,0),L(50,m.waist*.8),L(0,m.waist*.8),Z()]);
    ties.cut_instruction=tr('Cut 2x');
    markings.push({piece:'ties',kind:'fold',points:[[25,0],[25,m.waist*.8]]});
    const neckWidth=50*detail,neckLength=m.neck+m.back_length*.55;
    const neck=panel('strap',tr('Neck strap'),[M(0,0),L(neckWidth,0),L(neckWidth,neckLength),L(0,neckLength),Z()]);
    neck.cut_instruction=tr('Cut 1x');
    markings.push({piece:'strap',kind:'fold',points:[[neckWidth/2,0],[neckWidth/2,neckLength]]});
    const pw=bib*.68,ph=Math.min(length*.26,pw*.8);
    const pocket=panel('pocket',tr('Patch pocket'),[M(0,0),L(pw,0),L(pw,ph),L(0,ph),Z()],1);
    pocket.cut_instruction=tr('Cut 1x');
    const x=(width-pw)/2,y=length*.55,waistY=length*.38;
    markings.push({piece:'apron',kind:'assembly',points:[[x,y],[x,y+ph],[x+pw,y+ph],[x+pw,y]]},
      {piece:'apron',kind:'assembly',points:[[top,0],[top+neckWidth/2,0]]},
      {piece:'apron',kind:'assembly',points:[[top+bib-neckWidth/2,0],[top+bib,0]]});
    body.notches.push({position:[top*.2,waistY],type:'v',label:tr('Apron ties')},
      {position:[right,waistY],type:'v',label:tr('Apron ties')});
  } else if(kind==='custom') {
    check(source?.pieces?.length,tr('Base pattern required'));
    pieces.push(...structuredClone(source.pieces));
    markings.push(...structuredClone(source.markings));
    seams.push(...structuredClone(source.seams));
    for(const p of pieces) {
      if(p.id==='overskirt'||p.id.startsWith('lace-tie-')) continue;
      const box=bounds(contour(p)),base=source.base;
      const sleeve=/^(sleeve|cuff)-/.test(p.id),skirt=p.id.startsWith('skirt-');
      const top=sleeve?'upper_arm':skirt?'waist':'bust';
      const bottom=sleeve||p.id.startsWith('facing-')?top:skirt?'hip':'waist';
      const height=skirt||/^(cuff|facing)-/.test(p.id)?1:
        sleeve?m.arm_length/base.arm_length:m.back_length/base.back_length;
      transform(p,([x,y])=>{
        const t=Math.max(0,Math.min(1,(y-box.y)/box.h));
        const width=body=>body[top]*(1-t)+body[bottom]*t;
        return [box.x+(x-box.x)*width(m)/width(base),y*height];
      },markings);
    }
  } else if(kind==='beanie') {
    const w=m.head/4,band=m.head*.10,h=(o.length||m.head*.42)-band;
    check(h>band,tr('Increase the hat length to allow for the folded band.'));
    const d=h*.63;
    const crown=panel('crown',tr('Crown panel'),[M(0,h),L(0,d),
      C(0,d*.44,w*.27,0,w/2,0),C(w*.73,0,w,d*.44,w,d),L(w,h),Z()]);
    crown.cut_instruction=tr('Cut 4x');
    // Quarter marks divide the band into four exact crown seams.
    const rim=panel('band',tr('Folded band'),[M(0,0),L(w,0),L(w*2,0),L(w*3,0),L(w*4,0),
      L(w*4,band*2),L(0,band*2),Z()]);
    rim.cut_instruction=tr('Cut 1x');
    for(let i=1;i<4;i++)rim.notches.push({position:[w*i,0],type:'v',label:tr('Crown panel')});
    markings.push({piece:'band',kind:'fold',points:[[0,band],[4*w,band]]});
    pair('crown','crown',0,3);pair('crown','crown',1,2);pair('crown','band',4,0);
    pair('band','band',4,6);
  } else if(kind==='scarf') {
    const w=m.neck*.52,h=o.length||m.height;
    const scarf=panel('scarf',tr('Scarf panel'),[M(0,0),L(w,0),L(w,h),L(0,h),Z()]);
    scarf.cut_instruction=tr('Cut 2x');
    scarf.notches.push({position:[0,h/2],type:'v',label:tr('Center')});
  } else if(kind==='swimsuit'||kind==='onesie'||kind==='bodysuit') {
    const waist=m.waist/4,bust=m.bust/4,hip=m.hip/4,rise=m.rise;
    const strap=o.neckline||m.shoulder*.22,outer=strap+m.shoulder*.1;
    const depth=o.armhole||Math.min(m.torso*.62,m.upper_arm*.6+40*detail);
    const length=o.length||m.torso+rise+25*detail,crotch=m.thigh*.065;
    const leg=m.torso+(length-m.torso)*.52;
    check(length>m.torso&&depth<m.torso&&outer<bust&&crotch<hip,tr('Incompatible swimsuit dimensions'));
    for(const id of ['front','back']) {
      const front=id==='front',drop=front?depth*.65:m.torso*.64;
      const opening=(length-leg)*(front?.13:.55);
      if(kind==='onesie') {
        panel(id,front?tr('Baby body front'):tr('Baby body back'),[
          M(0,drop),C(strap*.78,drop,strap,drop*.72,strap,0),L(outer,0),
          Q(outer,depth*.87,bust,depth),Q(bust,depth*1.22,waist,m.torso),
          Q(hip,leg*.94,hip,leg),C(hip*.75,leg+opening,crotch,leg+opening,crotch,length),
          L(0,length),Z()
        ],0,true);
        for(const y of [.84,.9,.96])markings.push({piece:id,kind:'assembly',
          points:[[crotch*.42,length*y],[crotch*.42+8,length*y]]});
      } else panel(id,front
        ?tr(kind==='bodysuit'?'Bodysuit front':'Swimsuit front')
        :tr(kind==='bodysuit'?'Bodysuit back':'Swimsuit back'),[
          M(0,drop),C(strap*.78,drop,strap,drop*.72,strap,0),L(outer,0),
          Q(outer,depth*.87,bust,depth),Q(bust,depth*1.22,waist,m.torso),
          Q(hip,leg*.94,hip,leg),C(hip*.75,leg+opening,crotch,leg+opening,crotch,length),L(0,length),Z()
        ],0,true);
    }
    for(const i of [1,3,4,6])pair('front','back',i);
  } else if(kind==='cape') {
    const length=o.length||Math.min(m.height*.58,900),neck=m.neck/4,shoulder=m.shoulder/2;
    const width=Math.max(m.hip/4,m.bust/4)+length*.36;
    const back=panel('back',tr('Cape back'),[M(0,0),L(shoulder,0),Q(width*.9,length*.32,width,length),
      L(0,length),Z()],0,true);
    const front=panel('front',tr('Cape front'),[M(0,0),L(shoulder,0),Q(width*.72,length*.22,width,length),
      L(0,length),Z()],0);
    back.cut_instruction=tr('Cut on fold');front.cut_instruction=tr('Cut 2x mirrored');
    markings.push({piece:front.id,kind:'construction',points:[[neck,0],[neck,length*.16]]});
  } else if(kind==='tote') {
    const width=o.length?number(o.length,tr('Bag height'),100,1200):360;
    const depth=number(o.bagDepth,tr('Bag depth'),40,500);
    const panelWidth=Math.max(220,Math.min(500,m.hip*2));
    const front=panel('front',tr('Bag front'),[M(0,0),L(panelWidth,0),L(panelWidth,width),L(0,width),Z()]);
    const back=panel('back',tr('Bag back'),[M(0,0),L(panelWidth,0),L(panelWidth,width),L(0,width),Z()]);
    const gusset=panel('gusset',tr('Bag gusset'),[M(0,0),L(depth*2+panelWidth*2,0),L(depth*2+panelWidth*2,depth),L(0,depth),Z()]);
    const handle=panel('handle',tr('Bag handle'),[M(0,0),L(40,0),L(40,550),L(0,550),Z()]);
    for(const item of [front,back,gusset,handle])item.cut_instruction=tr('Cut 1x');
    handle.cut_instruction=tr('Cut 2x');
    for(const item of [front,back])markings.push({piece:item.id,kind:'assembly',
      points:[[panelWidth*.24,20],[panelWidth*.36,20],[panelWidth*.64,20],[panelWidth*.76,20]]});
  } else if(kind==='wrapskirt') {
    const length=o.length||m.outseam*.6,rise=Math.min(length*.5,m.hip_depth);
    const w=m.waist/4,h=m.hip/4,quarter=Math.min(w,h);
    const adjustment=number(o.overlapAdjustment,tr('Overlap adjustment'),-Math.floor(quarter*.7),Math.floor(quarter*.9));
    const overlap=quarter*.55+adjustment/2;
    const frontWidth=w+overlap,hipWidth=h+overlap,hem=h+length*.12;
    for(const id of ['wrap-under','back','wrap-over']) {
      const back=id==='back';
      const shape=back?[M(0,0),L(2*w,0),Q(w+h,rise*.4,w+h,rise),
        L(w+hem,length),L(w-hem,length),L(w-h,rise),Q(w-h,rise*.4,0,0),Z()]:
        [M(0,0),L(frontWidth,0),Q(hipWidth,rise*.4,hipWidth,rise),
          L(hem+overlap,length),L(overlap*.18,length),L(overlap*.1,rise),Z()];
      const piece=panel(id,tr(back?'Skirt back':id==='wrap-under'?'Underlap front':'Overlap front'),shape,4);
      piece.cut_instruction=tr('Cut 1x');
      if(id==='wrap-over')transform(piece,([x,y])=>[-x,y]);
    }
    const [under,back,over]=pieces;
    pair(under.id,back.id,1,5,true);pair(under.id,back.id,2,4,true);
    pair(over.id,back.id,1,1,false);pair(over.id,back.id,2,2,false);
    for(const p of [under,back,over])midNotch(p,1,tr('Side seam'));
    midNotch(back,5,tr('Side seam'));
    const tail=m.waist*.55+overlap,first=tail+frontWidth,second=first+2*w,third=second+frontWidth;
    const width=third+tail,height=30*detail;
    // Keep the long tie on the lengthwise grain so it fits an ordinary fabric width.
    const band=panel('wrap-band',tr('Tie waistband'),[M(0,0),L(0,tail),L(0,first),L(0,second),
      L(0,third),L(0,width),L(2*height,width),L(2*height,0),Z()]);
    band.cut_instruction=tr('Cut 1x');
    markings.push({piece:band.id,kind:'fold',points:[[height,0],[height,width]]},
      {piece:band.id,kind:'assembly',points:[[height*.15,third],[height*.85,third]]});
    pair(under.id,band.id,0,1,false);pair(back.id,band.id,0,2,false);pair(over.id,band.id,0,3,true);
  } else if(['skirt','gatheredskirt'].includes(kind)) {
    const gathered=kind==='gatheredskirt',hip=m.hip/4;
    const length=o.length||m.outseam*.6, waist=gathered?Math.max(hip,m.waist/4)*1.25:m.waist/4;
    if(gathered)check(waist*4>m.hip-o.ease,tr('The waist opening must fit over the hips. Increase ease.'));
    const rise=Math.min(length*.5,m.hip_depth);
    for(const id of ['front','back']) {
      panel(id,id==='front'?tr('Skirt front'):tr('Skirt back'),[M(0,0),L(waist,0),
        Q(gathered?waist:hip,rise*.4,gathered?waist:hip,rise),
        L((gathered?waist:hip)+length*.12,length),L(0,length),Z()],4,true);
    }
    pair('front','back',1); pair('front','back',2);
    if(gathered)waistband(waist,waist,35*detail,false).name=tr('Elastic casing');
  } else if(['pants','shorts','underwear','jeans','leggings','overalls','swimtrunks','joggers','sleepshorts'].includes(kind)) {
    const jeans=kind==='jeans',leggings=kind==='leggings',joggers=kind==='joggers';
    const sleep=kind==='sleepshorts',pullOn=joggers||sleep;
    const limit=Math.min(60,Math.floor(m.rise*.2));
    const rise=m.rise+(sleep?number(o.riseAdjustment,tr('Rise adjustment'),-limit,limit):0);
    const cuffHeight=45*detail;
    const length=(o.length || (kind==='underwear'?rise+30*detail:
      ['shorts','swimtrunks','sleepshorts'].includes(kind)?rise+m.inseam*.35:m.outseam))-(joggers?cuffHeight:0);
    check(length>rise,tr('Length must exceed the rise'));
    const hip=m.hip/4, waist=pullOn?Math.max(hip,m.waist/4):m.waist/4, thigh=m.thigh/2;
    if(pullOn)check(waist*4>m.hip-o.ease,tr('The waist opening must fit over the hips. Increase ease.'));
    const leg=jeans?(m.ankle+Math.max(120*detail,o.ease))/2:leggings?(m.ankle+o.ease)/2:
      joggers?(m.ankle+65*detail)/2:
      ['pants','overalls'].includes(kind)?(m.ankle+Math.max(80*detail,o.ease))/2:thigh*.93;
    check(leg>0,tr('Negative ease is too large'));
    for(const id of ['front','back']) {
      const back=id==='back', reach=hip+(back?.12:.06)*m.hip;
      // Preserve the pull-on opening when changing the depth below the waist.
      const pts=[M(0,0),L(waist,back?-m.rise*.08:0)];
      const crotch=y=>C(hip,rise*.25,hip,y*.95,reach,y);
      if(kind==='underwear') {
        pts.push(crotch(rise),L(reach,length),L(hip*.8,length),Q(hip*.55,rise*.54,0,rise*.36),Z());
      } else {
        const center=thigh*.5;
        const knee=(m.knee+(jeans?Math.max(80*detail,o.ease):o.ease))/4;
        const shaped=jeans||leggings||joggers;
        const [fork,...inside]=fitCurve(length-rise,h=>[
          [reach,length-h],[thigh,length-.75*h],...(shaped?[[center+knee,length-.4*h]]:[]),
          [center+leg/2,length]
        ],tr('Inseam too short for the leg and crotch widths'));
        pts.push(crotch(fork[1]),cmd(shaped?'C':'Q',...inside),L(center-leg/2,length),
          shaped?C(center-knee,length-(length-rise)*.4,-hip*.04,rise,0,rise*.6):Q(-hip*.04,rise,0,rise*.6),Z());
      }
      const p=panel(id,`${templates[kind]} ${back?tr('back'):tr('front')}`,pts,joggers?0:4);
      if(sleep)midNotch(p,2,tr('Inseam'));
    }
    // On briefs the fourth curve is the leg opening, not a second side seam.
    if(kind!=='underwear')pair('front','back',4);
    pair('front','back',5);pair('front','back',2);
    if(jeans||leggings||pullOn) {
      const band=waistband(waist,edgeLength(edges(pieces[1])[0]),(pullOn?40:jeans?38:55)*detail,true);
      if(pullOn)band.name=tr('Elastic casing');
    }
    if(joggers) {
      const w=leg*2,h=cuffHeight;
      const cuff=panel('ankle-cuff',tr('Ankle cuff'),[M(0,0),L(leg,0),L(w,0),L(w,h*2),L(0,h*2),Z()]);
      cuff.cut_instruction=tr('Cut 2x');
      markings.push({piece:cuff.id,kind:'fold',points:[[0,h],[w,h]]});
      pair('front',cuff.id,3,0,true);pair('back',cuff.id,3,1,false);
      pair(cuff.id,cuff.id,2,4,true);
    }
    if(jeans) {
      const w=hip*.54,h=w*1.12;
      panel('pocket',tr('Back patch pocket'),[M(0,0),L(w,0),L(w,h*.82),L(w/2,h),L(0,h*.82),Z()],1);
      const x=waist*.23,y=rise*.28;
      markings.push({piece:'back',kind:'assembly',points:[[x,y],[x+w,y],[x+w,y+h*.82],[x+w/2,y+h],[x,y+h*.82],[x,y]]});
      const fly=panel('fly',tr('Fly shield'),[M(0,0),L(70*detail,0),L(70*detail,rise*.7),L(0,rise*.7),Z()]);
      fly.cut_instruction=tr('Cut 1x');
      markings.push({piece:'fly',kind:'fold',points:[[35*detail,0],[35*detail,rise*.7]]});
    }
    if(kind==='overalls') {
      const bibWidth=waist*.92,bibHeight=Math.max(150*detail,m.hip_depth*.45);
      const bib=panel('bib',tr('Overalls bib'),[M(0,0),L(bibWidth,0),L(bibWidth*.92,bibHeight),L(bibWidth*.08,bibHeight),Z()]);
      bib.cut_instruction=tr('Cut 1x');
      const straps=panel('straps',tr('Overall straps'),[M(0,0),L(35*detail,0),
        L(35*detail,m.back_length*.76),L(0,m.back_length*.76),Z()]);
      straps.cut_instruction=tr('Cut 2x');
      markings.push({piece:'bib',kind:'assembly',points:[[bibWidth*.18,bibHeight*.8],[bibWidth*.82,bibHeight*.8]]});
    }
  } else {
    const outer=['coat','workwear','jacket','vest','cardigan','blazer','raincoat','parka','bathrobe'].includes(kind);
    const open=outer||['shirt','blouse','polo'].includes(kind);
    const width=Math.max(m.bust,m.chest)/4, shoulder=m.shoulder/2;
    const neck=o.neckline||m.neck/5;
    const depth=o.armhole||Math.min(m.back_length*.79,Math.max(m.back_length*.68,m.upper_arm*.53),m.upper_arm*.55+30*detail);
    const length=o.length||({dress:m.height*.68,nightgown:m.height*.72,coat:m.height*.62,
      raincoat:m.height*.62,parka:m.height*.6,bathrobe:m.height*.72,shirt:m.back_length*1.7,
      blouse:m.back_length*1.55,tunic:m.back_length*1.85,cardigan:m.back_length*1.7,
      blazer:m.back_length*1.55,sweater:m.back_length*1.48,polo:m.back_length*1.5,
      sportswear:m.torso*1.16,workwear:m.back_length*1.7}[kind]||m.back_length*1.48);
    check((o.waistJoin?length>0:length>m.back_length) && depth<m.back_length && neck<shoulder,
      tr('Incompatible bodice dimensions'));
    const hem=o.waistJoin?m.waist/4:o.cut==='straight'?width:
      m.hip/4+(o.cut==='flare'?length*.18:kind==='dress'?length*.14:kind==='coat'?length*.07:0);
    const waist=o.cut==='straight'&&!o.splitBack?width:m.waist/4;
    for(const id of ['front','back']) {
      const front=id==='front', drop=front?neck:neck*.27;
      const extension=front&&open?(outer?35:18)*detail:0;
      const neckline=front&&o.neckShape==='v'?L(neck,0):
        front&&o.neckShape==='square'?C(neck,drop,neck,drop,neck,0):Q(neck*.8,drop,neck,0);
      const bodice=[M(-extension,drop),neckline,L(shoulder,depth*.12),
        C(shoulder*.94,depth*.55,width*.78,depth*.93,width,depth),
        Q(width,depth*1.25,waist,m.back_length)];
      if(!o.waistJoin)bodice.push(Q(o.cut==='straight'?width:m.hip/4,
        m.back_length+(length-m.back_length)*.33,hem,length));
      bodice.push(o.waistJoin?L(0,length-(front?0:m.rise*.08)):
        o.hemShape==='round'?Q(hem*.6,length+length*.08,-extension,length):L(-extension,length),Z());
      const p=panel(id,`${templates[kind]} ${front?tr('front'):tr('back')}`,bodice,6,
        !extension&&!(o.splitBack&&!front));
      p.notches.push({position:[width,depth],type:'v',label:tr('Armhole')});
      if(extension) markings.push({piece:id,kind:'fold',points:[[0,drop],[0,length]]});
    }
    for(const i of (o.waistJoin?[1,3]:[1,3,4])) pair('front','back',i);
    if(o.sleeveStyle!=='none') {
      const half=m.upper_arm/2,armhole=edgeLength(edges(pieces[0],.005)[2]);
      const [start,a,b,peak]=fitCurve(armhole,h=>[
        [-half,h],[-half*.5,h*.94],[-half*.56,0],[0,0]
      ],tr('Armhole too short for the upper arm. Increase armhole depth.'));
      const short=o.sleeveStyle==='short'||(!o.sleeveStyle&&['tshirt','sportswear','polo'].includes(kind));
      const band=o.cuff==='band'?45*detail:0;
      const lengthArm=(o.sleeve||(short?m.arm_length*.37:m.arm_length))-band;
      check(lengthArm>start[1],tr('Sleeve shorter than the sleeve cap'));
      const cuff=short?half*.86:(m.wrist+Math.max(50*detail,o.ease))/2;
      const mirror=([x,y])=>[-x,y];
      const sleeve=panel('sleeve-pair',tr('Sleeve'),[cmd('M',start),cmd('C',a,b,peak),
        cmd('C',mirror(b),mirror(a),mirror(start)),L(cuff,lengthArm),L(-cuff,lengthArm),Z()],4);
      pair('sleeve-pair','sleeve-pair',2,4);
      pair('front','sleeve-pair',2,0); pair('back','sleeve-pair',2,1,false);
      if(band) {
        sleeve.seams[3].millimeters=o.seam;
        panel('cuff-band',tr('Cuff'),[M(0,0),L(cuff*2,0),L(cuff*2,band*2),L(0,band*2),Z()]);
        markings.push({piece:'cuff-band',kind:'fold',points:[[0,band],[cuff*2,band]]});
        pair('sleeve-pair','cuff-band',3,0);
      }
    }
    const hooded=['hoodie','parka','raincoat'].includes(kind);
    if(hooded) {
      const [front,back]=pieces.slice(0,2).map(p=>edgeLength(edges(p,.005)[0]));
      const neckLength=front+back,depth=Math.max(neckLength*1.15,(m.head??m.height/3)*.47);
      const height=(m.head??m.height/3)*.6;
      panel('hood',tr('Hood side'),[M(0,0),L(back,0),L(neckLength,0),L(depth,-height*.88),
        C(depth*.75,-height*1.04,depth*.08,-height*1.08,0,-height*.68),Z()],3);
      pair('front','hood',0,1);pair('back','hood',0,0);
      if(o.pocket!=='none') {
        const w=width*1.28,h=Math.min(length*.31,210*detail),gap=30*detail;
        const pouch=panel('pouch',tr('Kangaroo pocket'),[M(0,h),L(0,h*.67),L(w*.21,0),L(w*.79,0),L(w,h*.67),L(w,h),Z()]);
        pouch.cut_instruction=tr('Cut 1x');
        markings.push({piece:'front',kind:'assembly',points:[[0,length-h-gap],[w*.29,length-h-gap],
          [w*.5,length-h*.33-gap],[w*.5,length-gap],[0,length-gap]]});
      }
    } else if(kind!=='hoodie'&&(o.collar==='stand'||o.collar==='flat'||(open&&!o.collar))) {
      const w=o.collar?pieces.slice(0,2).reduce((sum,p)=>sum+edgeLength(edges(p,.005)[0]),0):m.neck/2+15*detail;
      const h=(o.collar==='stand'?35:o.collar==='flat'?65:outer?85:55)*detail;
      panel('collar',tr('Collar'),[M(0,0),L(w,0),L(w+20*detail,h),L(0,h),Z()],0,true);
    }
    if(!hooded&&(o.pocket==='patch'||(kind==='workwear'&&!o.pocket))) panel('pocket',tr('Patch pocket'),
      [M(0,0),L(width*.6,0),L(width*.6,180*detail),L(0,180*detail),Z()],1);
  }
  validatePieces(pieces);
  return {pieces,seams,markings,finished:m};
}

// A crop replaces the removed lower section with a single new hem. Never retain
// edge-indexed sewing rules when their topology would be ambiguous.
function crop(result,p,y,hem) {
  const source=contour(p,.01),out=[];
  check(source.some(q=>q[1]>y)&&source.some(q=>q[1]<y),tr('The crop must cross the piece'));
  check(!result.seams.some(s=>s.a[0]===p.id||s.b[0]===p.id),
    tr('Detach indexed seams from this piece before cropping'));
  let crossings=0;
  for(const [i,a] of source.entries()) {
    const b=source[(i+1)%source.length];
    if(a[1]<y)out.push(a);
    if((a[1]<y)!==(b[1]<y)) {
      crossings++;
      out.push([a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]),y]);
    }
  }
  check(crossings===2,tr('Cropping into multiple parts is not supported'));
  check(!result.markings.some(m=>m.piece===p.id&&(m.spec||m.points.some(q=>q[1]>y)))&&
    !p.notches.some(n=>n.position[1]>y)&&Math.max(p.grain_start[1],p.grain_end[1])<=y,
    tr('Move the markings or grainline before cropping'));
  const base=p.seams[0]?.millimeters??0;
  check(p.seams.every(s=>s.millimeters===base&&s.corner==='miter'),tr('Cropping requires uniform allowances'));
  p.commands=[cmd('M',out[0]),...out.slice(1).map(q=>cmd('L',q)),Z()];
  p.seams=out.map((q,i)=>({corner:'miter',millimeters:q[1]===y&&out[(i+1)%out.length][1]===y?hem:base}));
}

function operate(result,op,vars,options) {
  const p=result.pieces.find(item=>item.id===op.piece);
  check(p,tr('Formula piece not found: {0}',op.piece));
  const box=bounds(contour(p)),env={...vars,width:box.w,height_piece:box.h};
  const value=(key,fallback)=>evaluate(op[key]??fallback,env);
  const pivot=op.pivot?point(op.pivot.map(v=>evaluate(v,env))):[box.x+box.w/2,box.y+box.h/2];
  if(op.kind==='crop')return crop(result,p,value('y'),options.hem);
  let map;
  if(op.kind==='mirror')map=([x,y])=>[2*pivot[0]-x,y];
  else if(op.kind==='scale') {
    const sx=number(value('x',1),tr('X scale'),.01,20),sy=number(value('y',1),tr('Y scale'),.01,20);
    map=q=>{const [x,y]=sub(q,pivot);return add(pivot,[x*sx,y*sy]);};
  } else if(op.kind==='rotate') {
    const a=number(value('degrees'),tr('Angle'),-360,360)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    map=q=>{const [x,y]=sub(q,pivot);return add(pivot,[x*c-y*s,x*s+y*c]);};
  } else {
    check(op.kind==='spread',tr('Unknown geometry operation'));
    const amount=value('amount');
    check(amount>-box.w,tr('Negative spread exceeds piece width'));
    const fold=result.markings.find(m=>m.piece===p.id&&m.kind==='fold'&&m.points.every(q=>q[0]===m.points[0][0]));
    const axis=!op.pivot&&fold?fold.points[0][0]:pivot[0];
    map=([x,y])=>[x+(x-axis)/box.w*amount*(y-box.y)/box.h,y];
    // Relocate the grain indicator without shearing its manufacturing direction.
    const half=mul(sub(p.grain_end,p.grain_start),.5),center=map(add(p.grain_start,half));
    transform(p,map,result.markings);
    p.grain_start=sub(center,half);p.grain_end=add(center,half);
    return;
  }
  transform(p,map,result.markings);
}

export function relativeMark(p,mark) {
  const b=bounds(contour(p));
  return {...mark,points:mark.points.map(([x,y])=>[(x-b.x)/b.w,(y-b.y)/b.h])};
}

// Local finishing edits do not replace the formula or construction that produced the outline.
export function retainFinishes(design,before,after,oldMarks,newMarks) {
  const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
  const definition=({points,...mark})=>mark.spec?mark:{...mark,points};
  if(changed(before.commands,after.commands)||
    changed(oldMarks.map(definition),newMarks.slice(0,oldMarks.length).map(definition)))return false;
  const b=bounds(contour(after));
  const relative=([x,y])=>[(x-b.x)/b.w,(y-b.y)/b.h];
  const values=structuredClone(design.finishes?.[after.id]??{});
  for(const field of ['name','layer','role','stroke','stroke_width','fill','grain_ways','cut_instruction','seams'])
    if(changed(before[field],after[field]))values[field]=structuredClone(after[field]);
  for(const key of ['grain_start','grain_end'])if(changed(before[key],after[key]))values[key]=relative(after[key]);
  if(changed(before.notches,after.notches))
    values.notches=after.notches.map(n=>({...n,position:relative(n.position)}));
  if(Object.keys(values).length) {
    design.finishes??={};
    design.finishes[after.id]=values;
  }
  for(const mark of newMarks.slice(oldMarks.length)) {
    design.surface??=[];
    design.surface.push(relativeMark(after,mark));
  }
  return true;
}

export function construct(model,design,source=design.source) {
  const script=design.script??{},vars=variablesFor(model,script);
  const resolved={...defaultsFor(design.kind),...design.options};
  for(const [k,expr] of Object.entries(script.parameters??{})) {
    check(Object.hasOwn(options,k),tr('Unknown parameter: {0}',k));
    resolved[k]=evaluate(expr,vars);
  }

  const result=draft(model,design.kind,resolved,source);
  for(const p of result.pieces) {
    const previous=source?.pieces?.find(item=>item.id===p.id);
    if(previous?.commands.length===p.commands.length&&
      previous.commands.every((command,index)=>command.type===p.commands[index].type)) {
      p.commands.forEach((command,index)=>{command.nodeId=previous.commands[index].nodeId;});
    }
  }
  if(design.seams)result.seams=structuredClone(design.seams);
  const ops=script.operations??[];
  check(Array.isArray(ops)&&ops.length<=100,tr('Use at most 100 operations'));
  for(const op of ops)operate(result,op,vars,resolved);
  for(const p of result.pieces) {
    constrain(p,design.constraints?.[p.id]??[]);
    if(!Object.hasOwn(design.finishes??{},p.id))continue;
    const {grain_start,grain_end,notches,...fields}=structuredClone(design.finishes[p.id]);
    const b=bounds(contour(p));
    const position=([x,y])=>[b.x+x*b.w,b.y+y*b.h];
    for(const key of ['name','layer','role','stroke','stroke_width','fill','grain_ways','cut_instruction','seams'])
      if(Object.hasOwn(fields,key))p[key]=fields[key];
    if(grain_start)p.grain_start=position(grain_start);
    if(grain_end)p.grain_end=position(grain_end);
    if(notches)p.notches=notches.map(n=>({...n,position:position(n.position)}));
  }
  for(const extra of design.surface??[]) {
    const p=result.pieces.find(item=>item.id===extra.piece);
    check(p,tr('Missing piece for a finish'));
    const box=bounds(contour(p));
    result.markings.push({...extra,points:extra.points.map(([u,v])=>[box.x+u*box.w,box.y+v*box.h])});
  }
  refreshNotches(result.pieces,result.markings,model,script);
  validatePieces(result.pieces);
  if(design.seams)seamReport(result.pieces,result.seams);
  return {...result,resolved};
}

export function pack(pieces) {
  let x=0,y=0,h=0;
  for(const p of pieces) {
    const b=bounds(contour(p));
    if(x && x+b.w>2500){y+=h+100;h=0;x=0;}
    p.position=[x-b.x,y-b.y];x+=b.w+100;h=Math.max(h,b.h);
  }
}

export function grade(model, standard, labels, design, rules, dimensionsToGrade, source) {
  check(labels.length>0 && new Set(labels).size===labels.length,tr('Invalid size selection'));
  check(Array.isArray(dimensionsToGrade)&&dimensionsToGrade.every(k=>standard.definitions.some(d=>d.key===k)),
    tr('Unknown grading dimension'));
  const base=construct(model,design,source);
  return labels.map(label=>{
    const next=applyRow(model,standard,label);
    for(const key of Object.keys(next.measurements)) if(!dimensionsToGrade.includes(key)) {
      if(Object.hasOwn(model.measurements,key)) {
        next.measurements[key]=model.measurements[key];
        next.measurement_sources[key]=model.measurement_sources[key];
      } else {
        delete next.measurements[key];delete next.measurement_sources[key];
      }
    }
    const result=construct(next,design,source);
    for(const rule of rules.filter(r=>r.label===label)) {
      const p=result.pieces.find(x=>x.id===rule.piece);
      const offset=[number(rule.dx,'dx',-5000,5000),number(rule.dy,'dy',-5000,5000)];
      if(rule.mark!==undefined) {
        const mark=result.markings.filter(m=>m.piece===rule.piece)[rule.mark];
        check(p&&mark&&!mark.spec&&!mark.boundary,tr('Grading mark missing or linked to a formula or cutting line'));
        const pivot=mark.points[0],scale=number(rule.scale??1,tr('Mark scale'),.01,100);
        mark.points=mark.points.map(([x,y])=>add([pivot[0]+(x-pivot[0])*scale,pivot[1]+(y-pivot[1])*scale],offset));
        continue;
      }
      const nodeIndex=rule.nodeId?p?.commands.findIndex(command=>command.nodeId===rule.nodeId):rule.index;
      const node=nodeIndex>=0?p?.commands[nodeIndex]:null;
      check(node && node.type!=='Z',tr('Grading point not found'));
      check(!offset.some(Boolean)||!result.markings.some(m=>m.piece===p.id&&m.boundary),
        tr('{0}: redefine imported cutting allowances before moving a grading point',p.name));
      node[endKey(node)]=add(end(node),offset);
      if(node.type==='C') node.p2=add(node.p2,offset);
      const following=p.commands[nodeIndex+1];
      if(['C','Q'].includes(following?.type)) following.p1=add(following.p1,offset);
    }
    for(const [i,p] of result.pieces.entries()) {
      constrain(p,design.constraints?.[p.id]||[]);
      check(p.id===base.pieces[i]?.id && p.commands.length===base.pieces[i].commands.length,
        tr('{0}: different topology for {1}',label,p.name));
      check(area(contour(p))*area(contour(base.pieces[i]))>0,tr('{0}: inverted piece {1}',label,p.name));
    }
    refreshNotches(result.pieces,result.markings,next,design.script);
    validatePieces(result.pieces);
    return {...result,label,body:next.measurements,report:seamReport(result.pieces,result.seams)};
  });
}

export function rotate(p,degrees,mirror,markings) {
  const b=bounds(contour(p)), center=[b.x+b.w/2,b.y+b.h/2];
  const angle=degrees*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  transform(p,pt=>{
    const [x,y]=sub(pt,center);
    return add(center,[c*(mirror?-x:x)-s*y,s*(mirror?-x:x)+c*y]);
  },markings);
}
