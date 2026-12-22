import {tr,localized} from './i18n.js';
import {check} from './library.js';

// Indicative starting values for illustration only. Suppliers' values always replace them.
export const fabricGroups=localized(()=>({woven:tr('Wovens'),pattern:tr('Patterned wovens'),knit:tr('Knits'),
  sheer:tr('Sheers'),pile:tr('Pile and felt'),open:tr('Lace and mesh'),coated:tr('Leather and technical'),
  lining:tr('Linings'),decor:tr('Home and upholstery'),outdoor:tr('Performance and outdoor'),
  occasion:tr('Occasion and costume'),workwear:tr('Denim and workwear')}));

const types=[
  ['calico','Calico (toile)','woven','Cotton','plain','plain','#efe6d2','100% cotton',140,.3,[1,1],.35],
  ['cotton-print','Cotton print','pattern','Cotton','plain','print','#f4ead8','100% cotton',120,.25,[1,2],.45],
  ['poplin','Poplin','woven','Cotton','poplin','poplin','#e8eef7','100% cotton',110,.2,[1,1],.4],
  ['voile','Cotton voile','sheer','Cotton','plain','voile','#f7f3ea','100% cotton',70,.12,[1,1],.7],
  ['chambray','Chambray','woven','Cotton','plain','chambray','#5a7fb0','100% cotton',140,.3,[1,1],.45],
  ['oxford','Oxford','woven','Cotton','plain','oxford','#8fb3dc','100% cotton',130,.3,[1,1],.4],
  ['canvas','Canvas','woven','Cotton','plain','canvas','#c9b27c','100% cotton',340,.7,[0,1],.15],
  ['cotton-twill','Cotton twill','woven','Cotton','twill','twill','#c8b48e','100% cotton',220,.45,[1,2],.3],
  ['drill','Drill','woven','Cotton','twill','drill','#7c8a5c','100% cotton',260,.55,[0,1],.2],
  ['gabardine','Gabardine','woven','Wool','twill','gabardine','#8b7a5e','100% wool',240,.4,[1,1],.4],
  ['denim','Denim','woven','Denim','twill','denim','#2b4a7e','98% cotton, 2% elastane',340,.7,[1,3],.2],
  ['linen','Linen','woven','Linen','plain','linen','#d9ccb0','100% linen',180,.35,[1,1],.45],
  ['silk','Silk','woven','Silk','satin','silk','#c9a24b','100% silk',80,.15,[1,2],.85],
  ['sateen','Sateen','woven','Polyester','satin','sateen','#7a2a43','100% polyester',130,.2,[1,2],.7],
  ['taffeta','Taffeta','woven','Polyester','plain','taffeta','#2f5d62','100% polyester',90,.15,[0,1],.35],
  ['crepe','Crêpe','woven','Polyester','plain','crepe','#1f2937','100% polyester',150,.3,[2,4],.8],
  ['suiting','Suiting','woven','Wool','twill','suiting','#3b4250','100% wool',260,.5,[1,2],.4],
  ['wool','Wool','woven','Wool','twill','wool','#8a6f5a','100% wool',300,.8,[2,3],.35],
  ['crinkle','Crinkle polyester','woven','Polyester','plain','crinkle','#b33d5a','100% polyester',90,.2,[3,5],.65],
  ['textured','Textured polyester','woven','Polyester','other','textured','#b8b0a2','100% polyester',200,.6,[2,4],.45],
  ['gingham','Gingham','pattern','Cotton','plain','gingham','#c62828','100% cotton',120,.25,[1,1],.4],
  ['stripes','Breton stripes','pattern','Cotton','jersey','stripes','#1a237e','100% cotton',220,.6,[15,30],.55],
  ['dots','Polka dot','pattern','Viscose','plain','dots','#0f172a','100% viscose',110,.2,[1,2],.75],
  ['tartan','Tartan','pattern','Wool','twill','tartan','#1b5e20','100% wool',280,.6,[1,2],.4],
  ['houndstooth','Houndstooth','pattern','Wool','twill','houndstooth','#1f2937','100% wool',300,.7,[1,2],.35],
  ['seersucker','Seersucker','pattern','Cotton','plain','seersucker','#4a78b5','100% cotton',130,.35,[2,4],.4],
  ['jacquard','Jacquard (brocade)','pattern','Polyester','other','jacquard','#8d6e2c','Polyester and viscose',260,.5,[0,1],.3],
  ['chiffon','Chiffon','sheer','Polyester','plain','chiffon','#e7a6b9','100% polyester',45,.1,[1,2],.95],
  ['georgette','Georgette','sheer','Polyester','plain','georgette','#5c7fb8','100% polyester',75,.12,[2,3],.9],
  ['organza','Organza','sheer','Polyester','plain','organza','#f1e5c9','100% polyester',40,.1,[0,1],.3],
  ['jersey','Jersey','knit','Elastane blend','jersey','jersey','#4b8f8c','95% cotton, 5% elastane',180,.45,[20,40],.7],
  ['interlock','Interlock','knit','Cotton','interlock','interlock','#e9d8c4','100% cotton',200,.6,[20,30],.55],
  ['french-terry','French terry','knit','Cotton','jersey','jersey','#9aa5b1','95% cotton, 5% elastane',280,.9,[15,30],.45],
  ['ponte','Ponte di Roma','knit','Viscose','interlock','ponte','#3d3a4b','Viscose, nylon and elastane',320,1,[20,40],.45],
  ['rib-knit','Rib knit (2x2)','knit','Elastane blend','rib','rib','#b0413e','95% cotton, 5% elastane',250,1,[40,80],.5],
  ['knitted','Knitted fabric','knit','Acrylic','rib','cable','#9c4f2e','100% acrylic',260,1.2,[30,60],.6],
  ['lycra','Swimwear lycra','knit','Nylon','jersey','lycra','#0091ad','80% nylon, 20% elastane',190,.4,[60,120],.6],
  ['scuba','Scuba (neoprene look)','knit','Polyester','interlock','scuba','#d84a72','95% polyester, 5% elastane',300,1.5,[20,40],.25],
  ['fleece','Fleece','pile','Polyester','fleece','fleece','#5d6d7e','100% polyester',280,2.5,[5,15],.35],
  ['sherpa','Sherpa','pile','Polyester','fleece','sherpa','#efe4d2','100% polyester',300,5,[5,10],.2],
  ['faux-fur','Faux fur','pile','Acrylic','other','fur','#7a5a43','Acrylic and polyester',500,15,[5,10],.3],
  ['terry','Terry towelling','pile','Cotton','other','terry','#f2f2ee','100% cotton',400,3,[2,5],.25],
  ['velvet','Velvet','pile','Viscose','other','velvet','#5b1f5e','82% viscose, 18% silk',300,1.2,[1,3],.75],
  ['corduroy','Corduroy','pile','Cotton','other','corduroy','#a0612f','100% cotton',330,1.1,[1,2],.3],
  ['baize','Baize','pile','Wool','nonwoven','felt','#2f6b3a','Wool and polyester',400,2,[0,0],.1],
  ['lace','Lace','open','Nylon','lace','lace','#f6f1e7','90% nylon, 10% elastane',90,.4,[5,15],.75],
  ['eyelet','Broderie anglaise','open','Cotton','lace','eyelet','#fbfaf6','100% cotton',120,.3,[1,1],.4],
  ['tulle','Tulle','open','Nylon','mesh','tulle','#f2c4d0','100% nylon',20,.1,[10,20],.5],
  ['mesh','Mesh','open','Nylon','mesh','mesh','#22252b','100% nylon',110,.4,[20,40],.6],
  ['leather','Leather','coated','Leather','other','leather','#6d3f22','Lambskin',700,.9,[0,2],.3],
  ['faux-leather','Faux leather','coated','Polyester','other','leather','#141414','PU on polyester knit',350,.7,[2,5],.3],
  ['suede','Suede','coated','Leather','other','suede','#b07a4f','Goat suede',500,.8,[0,2],.45],
  ['quilted','Quilted fabric','coated','Polyester','other','quilted','#2e3f5c','Polyester with wadding',250,6,[0,1],.15],
  ['ripstop','Ripstop nylon','coated','Nylon','plain','ripstop','#e65100','100% nylon',70,.12,[0,1],.4],
  ['softshell','Softshell','coated','Technical','other','scuba','#37474f','94% polyester, 6% elastane',300,1.2,[10,20],.25],
  ['cupro-lining','Cupro lining','lining','Viscose','satin','silk','#a9b5b0','100% cupro',75,.12,[1,2],.85],
  ['acetate-lining','Acetate lining','lining','Polyester','satin','sateen','#a883b7','100% acetate',65,.1,[0,1],.8],
  ['tricot-lining','Tricot lining','lining','Polyester','jersey','jersey','#b7c9d9','100% polyester',90,.2,[15,25],.7],
  ['mesh-lining','Mesh lining','lining','Polyester','mesh','mesh','#d5dce2','100% polyester',55,.15,[20,35],.55],
  ['bemberg','Bemberg lining','lining','Viscose','plain','plain','#d8bc99','100% viscose',80,.12,[1,2],.7],
  ['upholstery-jacquard','Upholstery jacquard','decor','Polyester','other','jacquard','#73523b','Polyester and cotton',420,.8,[0,1],.3],
  ['chenille','Chenille upholstery','decor','Polyester','other','chenille','#58705c','Polyester and acrylic',480,1.4,[0,1],.25],
  ['tapestry','Tapestry','decor','Wool','twill','tartan','#762f32','Wool and cotton',500,1.5,[0,1],.2],
  ['upholstery-velvet','Upholstery velvet','decor','Polyester','other','velvet','#22524b','100% polyester',380,1.5,[0,1],.45],
  ['upholstery-canvas','Upholstery canvas','decor','Cotton','plain','canvas','#b69d79','Cotton and polyester',400,.8,[0,1],.15],
  ['boucle','Bouclé','decor','Wool','other','boucle','#d6c9b5','Wool and polyester',420,1.5,[1,2],.35],
  ['gore-tex','Waterproof membrane fabric','outdoor','Technical','plain','ripstop','#49676b','Nylon with waterproof membrane',180,.35,[0,1],.2],
  ['sailcloth','Ripstop sailcloth','outdoor','Nylon','plain','ripstop','#e4dfcf','100% nylon',110,.2,[0,0],.1],
  ['neoprene','Neoprene','outdoor','Technical','other','scuba','#167d91','Neoprene foam with textile faces',500,3,[5,10],.15],
  ['polarfleece','Polar fleece','outdoor','Polyester','fleece','fleece','#536d9b','100% polyester',240,2,[5,15],.3],
  ['coolmax','Moisture-wicking jersey','outdoor','Polyester','jersey','jersey','#18a8a2','100% polyester',150,.35,[15,30],.65],
  ['mesh-sport','Sports mesh','outdoor','Polyester','mesh','mesh','#dc593d','100% polyester',130,.4,[10,30],.5],
  ['bridal-satin','Bridal satin','occasion','Polyester','satin','sateen','#f2e9dc','100% polyester',160,.25,[1,2],.8],
  ['brocade','Brocade','occasion','Silk','other','jacquard','#9e7938','Silk and metallic yarn',240,.5,[0,1],.35],
  ['lamé','Lamé','occasion','Polyester','satin','metallic','#b99b52','Polyester with metallic coating',120,.25,[0,1],.65],
  ['sequin-mesh','Sequin mesh','occasion','Polyester','mesh','sequins','#b34a69','Polyester mesh with sequins',260,.8,[5,15],.35],
  ['costume-satin','Costume satin','occasion','Polyester','satin','sateen','#6f3a83','100% polyester',130,.2,[1,2],.75],
  ['crinoline','Crinoline net','occasion','Nylon','mesh','tulle','#ead6a9','100% nylon',35,.15,[5,10],.2],
  ['raw-indigo','Raw indigo denim','workwear','Denim','twill','denim','#182849','100% cotton',410,.85,[0,1],.18],
  ['selvedge-indigo','Selvedge denim','workwear','Denim','twill','denim','#253350','100% cotton',450,.95,[0,1],.15],
  ['stretch-denim','Stretch denim','workwear','Denim','twill','denim','#33446a','98% cotton, 2% elastane',320,.65,[2,22],.42],
  ['stonewashed-denim','Stonewashed denim','workwear','Denim','twill','stonewash','#7490ae','100% cotton',355,.72,[0,2],.32],
  ['black-denim','Black denim','workwear','Denim','twill','brokenTwill','#25272d','100% cotton',380,.8,[0,1],.23],
  ['ecru-denim','Ecru denim','workwear','Denim','twill','denim','#dfd4b8','100% cotton',335,.68,[0,1],.3],
  ['denim-chambray','Indigo chambray','workwear','Cotton','plain','chambray','#6486ad','100% cotton',145,.3,[1,1],.55],
  ['duck-canvas','Cotton duck canvas','workwear','Cotton','plain','canvas','#a0784e','100% cotton',405,.95,[0,1],.15],
  ['heavy-herringbone','Workwear herringbone','workwear','Cotton','twill','brokenTwill','#606a55','100% cotton',275,.62,[0,1],.3],
  ['waxed-canvas','Waxed canvas','workwear','Cotton','plain','waxedCanvas','#46503c','100% cotton',330,.75,[0,1],.18],
  ['cotton-lawn','Cotton lawn','woven','Cotton','plain','voile','#f2d8c9','100% cotton',75,.16,[0,1],.65],
  ['cotton-sateen','Cotton sateen','woven','Cotton','satin','sateen','#a58896','100% cotton',145,.25,[0,1],.64],
  ['hemp-canvas','Hemp canvas','woven','Hemp','plain','canvas','#a59a7d','100% hemp',290,.55,[0,1],.28],
  ['washed-linen','Washed linen','woven','Linen','plain','linen','#9ca892','100% linen',210,.45,[1,2],.58],
  ['viscose-challis','Viscose challis','woven','Viscose','plain','voile','#8c4364','100% viscose',105,.17,[1,2],.86],
  ['lyocell-twill','Lyocell twill','woven','Lyocell','twill','twill','#657d83','100% lyocell',190,.33,[1,2],.75],
  ['quilting-cotton','Quilting cotton fabric','pattern','Cotton','plain','print','#e7c198','100% cotton',145,.25,[0,1],.35],
  ['silk-organza','Silk organza','sheer','Silk','plain','organza','#ded6ba','100% silk',30,.09,[0,1],.36],
  ['merino-jersey','Merino jersey','knit','Wool','jersey','jersey','#6d5448','100% wool',175,.47,[15,35],.65],
  ['sweatshirt-fleece','Brushed sweatshirt fleece','pile','Cotton','fleece','fleece','#6e7786','Cotton and polyester',320,1.8,[8,22],.32],
  ['wool-felt','Pressed wool felt','pile','Wool','nonwoven','felt','#8e5e51','100% wool',420,2,[0,1],.12],
  ['power-mesh','Power mesh','open','Nylon','mesh','mesh','#875d69','Nylon and elastane',155,.42,[40,55],.45],
  ['nappa','Nappa leather','coated','Leather','other','leather','#65433f','Lambskin',560,.7,[0,3],.38],
  ['faux-suede','Faux suede','coated','Polyester','other','suede','#956b53','100% polyester',270,.65,[1,4],.5],
  ['vinyl-film','Clear vinyl film','coated','Vinyl','other','vinyl','#c3d6dc','PVC film',390,.3,[0,2],.13],
  ['vinyl-upholstery','Upholstery vinyl','coated','Vinyl','other','vinyl','#51484e','PVC on polyester backing',550,.8,[0,2],.18],
  ['vinyl-coated','Vinyl-coated polyester','coated','Vinyl','other','vinyl','#506c46','PVC on woven polyester',640,.55,[0,1],.12],
  ['quilted-cotton','Cotton quilted fabric','coated','Cotton','other','quilted','#b19068','Cotton with wadding',230,4,[0,1],.25],
  ['reflective-ripstop','Reflective ripstop','coated','Technical','plain','ripstop','#737a80','Nylon with reflective coating',115,.2,[0,1],.3],
  ['silk-twill','Silk twill','woven','Silk','twill','twill','#566e92','100% silk',95,.18,[0,1],.73],
  ['melton','Melton wool','woven','Wool','twill','wool','#545960','100% wool',460,1.8,[0,1],.18],
  ['bull-denim','Bull denim','workwear','Denim','twill','denim','#a49273','100% cotton',360,.76,[0,1],.24]
];

export const fabricTypes=localized(()=>types.map(([key,label,group,category,structure,pattern,color,composition,
  gsm,thickness,[stretchWarp,stretchWeft],drape])=>({key,label:tr(label),group,category,structure,pattern,color,
  composition:tr(composition),gsm,thickness,stretchWarp,stretchWeft,drape})));

export function catalogFabric(type,{color=type.color,style='solid',weave=type.pattern}={}) {
  const woven=variantWeave(type,weave,style);
  const image=fabricTexture(woven.pattern,color,style);
  const name=[type.label,woven.pattern!==type.pattern?woven.label:'',style!=='solid'?fabricStyles[style]:'']
    .filter(Boolean).join(' · ');
  return {id:crypto.randomUUID(),name,category:type.category,composition:type.composition,
    structure:woven.structure,gsm:type.gsm,thickness:type.thickness,width:1500,warp:'lengthwise',weft:'crosswise',
    stretchWarp:type.stretchWarp,stretchWeft:type.stretchWeft,shrinkWarp:0,shrinkWeft:0,
    bending:Math.round((1-type.drape)*100)/100,shear:.5,friction:.35,drape:type.drape,color,
    texture:name,cost:0,supplier:'',directional:['velvet','corduroy','fur','suede'].includes(woven.pattern),
    ...(image.startsWith('data:image/webp')?{image,imageColor:color,swatch:{group:type.group,pattern:woven.pattern,style}}:{})};
}

export function fabricPattern(fabric) {
  const {structure,category}=fabric;
  if(category==='Leather')return 'leather';
  if(category==='Vinyl')return 'vinyl';
  if(category==='Denim')return 'denim';
  const byStructure={poplin:'poplin',satin:category==='Silk'?'silk':'sateen',jersey:'jersey',interlock:'interlock',
    rib:'rib',fleece:'fleece',mesh:'mesh',lace:'lace',nonwoven:'felt',twill:category==='Wool'?'suiting':'twill'};
  if(byStructure[structure])return byStructure[structure];
  const byCategory={Linen:'linen',Hemp:'linen',Wool:'wool',Silk:'silk','Elastane blend':'jersey',
    Acrylic:'rib',Technical:'drill'};
  return byCategory[category]??'plain';
}

const S=256;
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const tone=(c,l)=>c.map(v=>Math.max(0,Math.min(255,l>=0?v+(255-v)*l:v*(1+l))));
const css=(c,l=0,a=1)=>`rgba(${tone(c,l).map(Math.round)},${a})`;
const ridge=t=>1-Math.abs(2*t-1);
// Vertical drape folds, gently meandering along the warp.
const fold=(x,y,k,phase)=>Math.sin(2*Math.PI*k*x/S+1.4*Math.sin(2*Math.PI*y/S+phase)+phase);
const sheen=(f,amount)=>amount*Math.sign(f)*Math.abs(f)**1.6;
function random(seed) {
  let a=[...seed].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619),2166136261)>>>0;
  return ()=>{
    a=a+0x6D2B79F5|0;
    let t=Math.imul(a^a>>>15,1|a);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
function noise(cells,next) {
  const grid=Array.from({length:cells*cells},next),size=S/cells;
  const at=(i,j)=>grid[(j%cells+cells)%cells*cells+(i%cells+cells)%cells];
  return (x,y)=>{
    const fx=x/size,fy=y/size,x0=Math.floor(fx),y0=Math.floor(fy);
    const sx=(fx-x0)**2*(3-2*(fx-x0)),sy=(fy-y0)**2*(3-2*(fy-y0));
    const top=at(x0,y0)+(at(x0+1,y0)-at(x0,y0))*sx,bottom=at(x0,y0+1)+(at(x0+1,y0+1)-at(x0,y0+1))*sx;
    return top+(bottom-top)*sy;
  };
}
function shade(ctx,color,light,alpha) {
  const image=ctx.createImageData(S,S),data=image.data;
  const backdrop=[244,241,236];
  for(let y=0;y<S;y++)for(let x=0;x<S;x++) {
    const i=(y*S+x)*4,c=tone(color,Math.max(-1,Math.min(1,light(x,y))));
    const a=alpha?Math.max(0,Math.min(1,alpha(x,y))):1;
    const checker=((x>>3)+(y>>3))&1?0:-8;
    for(let k=0;k<3;k++)data[i+k]=c[k]*a+(backdrop[k]+checker)*(1-a);
    data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
}
// Repeats an element across the tile edges so textures tile seamlessly in 2D and 3D views.
function wrapped(x,y,margin,draw) {
  for(const dx of [-S,0,S])for(const dy of [-S,0,S]) {
    const px=x+dx,py=y+dy;
    if(px>-margin&&px<S+margin&&py>-margin&&py<S+margin)draw(px,py);
  }
}
function weave(x,y,cellX=4,cellY=4) {
  const over=(Math.floor(x/cellX)+Math.floor(y/cellY))&1;
  return over?.16*ridge((x%cellX+.5)/cellX)-.08:.16*ridge((y%cellY+.5)/cellY)-.12;
}
// Distance to the nearest hole of a staggered 8 px net.
function hole(x,y) {
  const row=Math.floor(y/8),offset=(row&1)*4;
  return Math.hypot(x-(Math.floor((x-offset)/8)*8+4+offset),y-(row*8+4));
}
function pixels(ctx,color) {
  const image=ctx.createImageData(S,S),data=image.data;
  for(let y=0;y<S;y++)for(let x=0;x<S;x++) {
    const i=(y*S+x)*4,c=color(x,y);
    data[i]=c[0];data[i+1]=c[1];data[i+2]=c[2];data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
}
function jersey(x,y) {
  const u=x%8/8,v=y%8/8,d=u<.5?Math.abs(u-.5*v):Math.abs(u-1+.5*v);
  return d<.2?.18*(1-d/.2)-.02:-.2;
}
// Signed distance to the nearest broderie anglaise hole: negative inside a hole.
function eyelet(x,y) {
  const u=x%32-16,v=y%32-16;
  let best=Math.hypot(u,v)-2;
  for(let k=0;k<6;k++)best=Math.min(best,Math.hypot(u-Math.cos(k*Math.PI/3)*8,v-Math.sin(k*Math.PI/3)*8)-3);
  return best;
}
function loops(ctx,c,next,count,min,max,width) {
  for(let i=0;i<count;i++) {
    const x=next()*S,y=next()*S,r=min+next()*(max-min);
    ctx.strokeStyle=css(c,next()<.5?-.28:.3,.8);ctx.lineWidth=width;
    wrapped(x,y,r,(px,py)=>{ctx.beginPath();ctx.arc(px,py,r,0,Math.PI*2);ctx.stroke();});
  }
}
function flower(ctx,x,y,r,petal,center) {
  ctx.fillStyle=petal;
  for(let i=0;i<5;i++) {
    ctx.beginPath();
    ctx.ellipse(x+Math.cos(i*1.2566)*r*.55,y+Math.sin(i*1.2566)*r*.55,r*.45,r*.3,i*1.2566,0,Math.PI*2);
    ctx.fill();
  }
  ctx.fillStyle=center;ctx.beginPath();ctx.arc(x,y,r*.22,0,Math.PI*2);ctx.fill();
}

const painters={
  plain:(ctx,c,n)=>shade(ctx,c,(x,y)=>weave(x,y)+(n.fine(x,y)-.5)*.08),
  poplin:(ctx,c,n)=>shade(ctx,c,(x,y)=>weave(x,y,2,4)*.8+(n.fine(x,y)-.5)*.06),
  print:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>weave(x,y)*.6+(n.fine(x,y)-.5)*.05);
    const colors=[css(c,-.55),css([200,70,90]),css([60,110,170]),css([230,170,60])];
    for(let i=0;i<34;i++) {
      const x=next()*S,y=next()*S,r=6+next()*7,petal=colors[i%colors.length];
      wrapped(x,y,r,(px,py)=>flower(ctx,px,py,r,petal,css(c,.6)));
      ctx.strokeStyle=css([70,120,60],0,.8);ctx.lineWidth=1.5;
      wrapped(x,y,r*2,(px,py)=>{ctx.beginPath();ctx.moveTo(px+r*.6,py+r*.6);
        ctx.quadraticCurveTo(px+r*1.4,py+r*.5,px+r*1.6,py+r*1.4);ctx.stroke();});
    }
  },
  twill:(ctx,c,n)=>shade(ctx,c,(x,y)=>.18*ridge((x+y)%8/8)-.09+.05*ridge((y%4+.5)/4)+(n.fine(x,y)-.5)*.06),
  drill:(ctx,c,n)=>shade(ctx,c,(x,y)=>.2*ridge((x+2*y)%8/8)-.1+(n.fine(x,y)-.5)*.07),
  denim:(ctx,c,n)=>shade(ctx,c,(x,y)=>((x+y)%8>=6?.42:.12*ridge((x+y)%8/6)-.06)+
    (n.columns(x,0)-.5)*.3+(n.fine(x,y)-.5)*.08),
  stonewash:(ctx,c,n)=>shade(ctx,c,(x,y)=>((x+y)%8>=6?.32:-.06)+
    (n.soft(x,y)-.5)*.28+(n.grain(x,y)-.5)*.28),
  brokenTwill:(ctx,c,n)=>shade(ctx,c,(x,y)=>{
    const diagonal=((x>>3)&1)?(S+y-x)%8:(x+y)%8;
    return .24*ridge(diagonal/8)-.12+(n.fine(x,y)-.5)*.08;
  }),
  linen:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>weave(x,y,3.2,3.2)*.8+(n.columns(x,0)-.5)*.14+(n.rows(0,y)-.5)*.14);
    for(let i=0;i<90;i++) {
      const x=next()*S,y=next()*S,horizontal=next()<.5,length=12+next()*34;
      ctx.strokeStyle=css(c,next()<.5?-.18:.22,.55);ctx.lineWidth=1+next()*1.2;
      wrapped(x,y,length,(px,py)=>{ctx.beginPath();ctx.moveTo(px,py);
        ctx.lineTo(px+(horizontal?length:0),py+(horizontal?0:length));ctx.stroke();});
    }
  },
  silk:(ctx,c,n)=>shade(ctx,c,(x,y)=>sheen(fold(x,y,3,0),.5)+.25*fold(x,y,1,2)*.4+.02*ridge((y%2+.5)/2)+(n.grain(x,y)-.5)*.03),
  sateen:(ctx,c,n)=>shade(ctx,c,(x,y)=>sheen(fold(x,y,2,1),.38)+.04*ridge((y%2+.5)/2)+(n.grain(x,y)-.5)*.04),
  suiting:(ctx,c,n)=>shade(ctx,c,(x,y)=>{
    const band=(x>>4)&1,k=band?(x+y)%8:(y-x+S)%8;
    return .16*ridge(k/8)-.08+(x%64<1.5?.38:0)+(n.fine(x,y)-.5)*.1;
  }),
  wool:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>.1*ridge((x+y)%8/8)-.05+(n.fine(x,y)-.5)*.22+(n.soft(x,y)-.5)*.12);
    const flecks=[[180,60,50],[230,220,200],[60,90,140],[40,40,40]];
    for(let i=0;i<260;i++) {
      const x=next()*S,y=next()*S,angle=next()*Math.PI,length=2+next()*6;
      ctx.strokeStyle=css(flecks[i%4],0,.55);ctx.lineWidth=.8;
      wrapped(x,y,length,(px,py)=>{ctx.beginPath();ctx.moveTo(px,py);
        ctx.lineTo(px+Math.cos(angle)*length,py+Math.sin(angle)*length);ctx.stroke();});
    }
  },
  crinkle:(ctx,c,n)=>shade(ctx,c,(x,y)=>.3*Math.sin(2*Math.PI*x*12/S+7*n.soft(x,y))+(n.fine(x,y)-.5)*.1),
  textured:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>(n.fine(x,y)-.5)*.28+(n.soft(x,y)-.5)*.1);
    for(let i=0;i<520;i++) {
      const x=next()*S,y=next()*S,r=1.4+next()*2.4;
      ctx.strokeStyle=css(c,next()<.5?-.3:.35,.75);ctx.lineWidth=1.1;
      wrapped(x,y,r,(px,py)=>{ctx.beginPath();ctx.arc(px,py,r,0,Math.PI*2);ctx.stroke();});
    }
  },
  chiffon:(ctx,c,n)=>shade(ctx,c,(x,y)=>.22*fold(x,y,4,0)+(n.fine(x,y)-.5)*.05,
    (x,y)=>.55+.3*fold(x,y,4,0)*fold(x,y,2,1)),
  georgette:(ctx,c,n)=>shade(ctx,c,(x,y)=>.2*fold(x,y,3,2)+(n.grain(x,y)-.5)*.35,
    (x,y)=>.66+.22*fold(x,y,3,2)+(n.grain(x,y)-.5)*.2),
  organza:(ctx,c)=>shade(ctx,c,(x,y)=>.6*Math.abs(fold(x,y,3,1))**8+weave(x,y,2,2)*.3,
    (x,y)=>.4+.32*Math.abs(fold(x,y,3,1))),
  jersey:(ctx,c,n)=>shade(ctx,c,(x,y)=>{
    const u=x%8/8,v=y%8/8,d=u<.5?Math.abs(u-.5*v):Math.abs(u-1+.5*v);
    return (d<.2?.18*(1-d/.2)-.02:-.2)+(n.fine(x,y)-.5)*.06;
  }),
  rib:(ctx,c,n)=>shade(ctx,c,(x,y)=>{
    if((x>>3)&1)return -.32+.08*ridge(x%8/8)+(n.fine(x,y)-.5)*.05;
    const u=x%8/8,v=y%6/6,d=u<.5?Math.abs(u-.5*v):Math.abs(u-1+.5*v);
    return (d<.22?.22*(1-d/.22):-.12)+(n.fine(x,y)-.5)*.05;
  }),
  fleece:(ctx,c,n)=>shade(ctx,c,(x,y)=>(n.soft(x,y)-.5)*.3+(n.fine(x,y)-.5)*.25+(n.grain(x,y)-.5)*.12),
  felt:(ctx,c,n)=>shade(ctx,c,(x,y)=>(n.grain(x,y)-.5)*.28+(n.soft(x,y)-.5)*.14),
  velvet:(ctx,c,n)=>shade(ctx,c,(x,y)=>sheen(fold(x,y,2,3),.42)-.12+(n.grain(x,y)-.5)*.1),
  corduroy:(ctx,c,n)=>shade(ctx,c,(x,y)=>.36*ridge((x%8+.5)/8)**.6-.24+(n.columns(x,y)-.5)*.1+(n.grain(x,y)-.5)*.08),
  leather:(ctx,c,n)=>shade(ctx,c,(x,y)=>-.3*Math.abs(n.fine(x,y)-.5)**.5+.12+(n.soft(x,y)-.5)*.18),
  vinyl:(ctx,c,n)=>shade(ctx,c,(x,y)=>sheen(fold(x,y,1,0),.24)+(n.fine(x,y)-.5)*.035),
  mesh:(ctx,c)=>shade(ctx,c,(x,y)=>.12*ridge(x%4/4)-.06,(x,y)=>hole(x,y)<2.9?0:1),
  lace:(ctx,c,n,next)=>{
    shade(ctx,c,()=>0,(x,y)=>hole(x,y)>3.1?.8:.06);
    const ink=css(c,-.08),edge=css(c,-.3);
    for(let i=0;i<14;i++) {
      const x=next()*S,y=next()*S,r=12+next()*10;
      wrapped(x,y,r*1.6,(px,py)=>{
        ctx.strokeStyle=edge;ctx.lineWidth=2.4;
        for(let k=0;k<6;k++) {
          ctx.beginPath();
          ctx.ellipse(px+Math.cos(k*1.047)*r*.62,py+Math.sin(k*1.047)*r*.62,r*.48,r*.26,k*1.047,0,Math.PI*2);
          ctx.stroke();
        }
        ctx.strokeStyle=ink;ctx.lineWidth=1.4;
        ctx.beginPath();ctx.arc(px,py,r*.25,0,Math.PI*2);ctx.stroke();
        ctx.beginPath();ctx.arc(px,py,r*1.3,0,Math.PI*2);ctx.setLineDash([2,3]);ctx.stroke();ctx.setLineDash([]);
      });
    }
  },
  voile:(ctx,c,n)=>shade(ctx,c,(x,y)=>weave(x,y,2,2)*.6+.12*fold(x,y,2,1),(x,y)=>.72+.12*fold(x,y,2,1)+(n.fine(x,y)-.5)*.1),
  chambray:(ctx,c,n)=>pixels(ctx,(x,y)=>{
    const over=((x>>2)+(y>>2))&1,warp=tone(c,.1*ridge((x%4+.5)/4)-.05),weft=tone(c,.62+.08*ridge((y%4+.5)/4));
    return tone(over?warp:weft,(n.columns(x,0)-.5)*.16);
  }),
  oxford:(ctx,c,n)=>pixels(ctx,(x,y)=>{
    const over=((x>>3)+(y>>2))&1;
    return tone(over?c:tone(c,.7),(over?.12*ridge((x%4+.5)/4):.1*ridge((y%4+.5)/4))-.06+(n.fine(x,y)-.5)*.06);
  }),
  canvas:(ctx,c,n)=>shade(ctx,c,(x,y)=>weave(x,y,8,8)*1.4+(n.fine(x,y)-.5)*.14),
  waxedCanvas:(ctx,c,n)=>shade(ctx,c,(x,y)=>weave(x,y,8,8)*.55+sheen(fold(x,y,1,0),.17)+(n.fine(x,y)-.5)*.09),
  gabardine:(ctx,c,n)=>shade(ctx,c,(x,y)=>.2*ridge((x+3*y)%8/8)-.1+(n.fine(x,y)-.5)*.05),
  taffeta:(ctx,c,n)=>shade(ctx,c,(x,y)=>sheen(fold(x,y,4,2),.45)+.05*ridge((y%2+.5)/2)+(n.grain(x,y)-.5)*.03),
  crepe:(ctx,c,n)=>shade(ctx,c,(x,y)=>(n.grain(x,y)-.5)*.34+(n.fine(x,y)-.5)*.18),
  gingham:(ctx,c,n)=>shade(ctx,c,(x,y)=>{
    const bands=(x%16<8)+(y%16<8);
    return [.88,.48,0][bands]+weave(x,y)*.5+(n.fine(x,y)-.5)*.04;
  }),
  stripes:(ctx,c,n)=>shade(ctx,c,(x,y)=>(y%32<12?0:.9)+jersey(x,y)*.4+(n.fine(x,y)-.5)*.04),
  dots:(ctx,c,n)=>shade(ctx,c,(x,y)=>{
    const row=Math.floor(y/32),offset=(row&1)*16;
    const d=Math.hypot(x-(Math.floor((x-offset)/32)*32+16+offset),y-(row*32+16));
    return (d<5?.9:d<6?.45:0)+(n.fine(x,y)-.5)*.05;
  }),
  tartan:(ctx,c,n)=>{
    const sett=[[0,c],[20,tone(c,-.55)],[30,[200,40,40]],[33,tone(c,-.55)],[43,c],[56,[230,200,90]],[58,c]];
    const band=v=>sett.findLast(([start])=>v%64>=start)[1];
    pixels(ctx,(x,y)=>tone((Math.floor(x/2)+Math.floor(y/2))%4<2?band(x):band(y),
      .08*ridge((x+y)%4/4)-.04+(n.fine(x,y)-.5)*.06));
  },
  houndstooth:(ctx,c,n)=>{
    const light=[238,232,220];
    pixels(ctx,(x,y)=>{
      const tx=x>>1,ty=y>>1,warpUp=(tx+ty)%4<2;
      const dark=warpUp?tx%8<4:ty%8<4;
      return tone(dark?c:light,(n.fine(x,y)-.5)*.08);
    });
  },
  seersucker:(ctx,c,n)=>pixels(ctx,(x,y)=>{
    const pucker=x%32<14;
    return pucker?tone([250,250,250],.25*Math.sin(2*Math.PI*y*10/S+6*n.soft(x,y))-.1+weave(x,y)*.3):
      tone(c,weave(x,y)*.7+(n.fine(x,y)-.5)*.05);
  }),
  jacquard:(ctx,c,n)=>{
    shade(ctx,c,(x,y)=>.1*ridge((x+y)%8/8)-.08+(n.fine(x,y)-.5)*.05);
    for(const [x,y,r] of [[64,64,34],[192,192,34],[192,64,22],[64,192,22]]) {
      wrapped(x,y,r*1.6,(px,py)=>{
        flower(ctx,px,py,r,css(c,.32,.85),css(c,-.25));
        ctx.strokeStyle=css(c,.4,.7);ctx.lineWidth=3;
        for(let k=0;k<4;k++) {
          const a=k*Math.PI/2+.6;
          ctx.beginPath();ctx.moveTo(px+Math.cos(a)*r*.9,py+Math.sin(a)*r*.9);
          ctx.quadraticCurveTo(px+Math.cos(a+.5)*r*1.6,py+Math.sin(a+.5)*r*1.6,px+Math.cos(a+.9)*r*1.4,py+Math.sin(a+.9)*r*1.4);
          ctx.stroke();
        }
      });
    }
  },
  ripstop:(ctx,c,n)=>shade(ctx,c,(x,y)=>weave(x,y,2,2)*.6+(x%16<1.5||y%16<1.5?.16:0)+(n.soft(x,y)-.5)*.1),
  quilted:(ctx,c,n)=>shade(ctx,c,(x,y)=>{
    const a=(x+y)%64,b=(x-y+S)%64,edge=Math.min(a,64-a,b,64-b);
    if(edge<1.2)return (x>>2)&1?.55:-.35;
    return .35*Math.min(ridge(a/64),ridge(b/64))**.5-.18+(n.fine(x,y)-.5)*.05;
  }),
  terry:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>(n.grain(x,y)-.5)*.3-.08);
    loops(ctx,c,next,1500,1.2,2.4,1);
  },
  interlock:(ctx,c,n)=>shade(ctx,c,(x,y)=>jersey(x*2%S,y*2%S)*.6+(n.fine(x,y)-.5)*.05),
  ponte:(ctx,c,n)=>shade(ctx,c,(x,y)=>.12*ridge((y%4+.5)/4)-.06+jersey(x,y)*.3+(n.fine(x,y)-.5)*.04),
  cable:(ctx,c,n)=>shade(ctx,c,(x,y)=>{
    const column=x%64;
    if(column>=40)return jersey(x,y)*.8-.1;
    if(column<4||column>=36)return -.3;
    const u=(column-4)/32,v=y%64/64,twist=Math.sin(2*Math.PI*v);
    const strand=Math.min(Math.abs(u-.5-.25*twist),Math.abs(u-.5+.25*twist));
    return .3*Math.max(0,1-strand*5)-.12+jersey(x,y)*.3;
  }),
  lycra:(ctx,c,n)=>shade(ctx,c,(x,y)=>sheen(fold(x,y,2,1),.35)+jersey(x,y)*.25+(n.grain(x,y)-.5)*.03),
  scuba:(ctx,c,n)=>shade(ctx,c,(x,y)=>.08*fold(x,y,1,0)+(n.grain(x,y)-.5)*.06),
  sherpa:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>(n.fine(x,y)-.5)*.3-.1);
    loops(ctx,c,next,2200,1.5,3.2,1.6);
  },
  fur:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>-.35+(n.soft(x,y)-.5)*.2);
    for(let i=0;i<2600;i++) {
      const x=next()*S,y=next()*S,length=10+next()*16,bend=(next()-.5)*8,l=(next()-.45)*.7;
      ctx.strokeStyle=css(c,l,.7);ctx.lineWidth=.8+next();
      wrapped(x,y,length+8,(px,py)=>{ctx.beginPath();ctx.moveTo(px,py);
        ctx.quadraticCurveTo(px+bend,py+length*.5,px+bend*.4,py+length);ctx.stroke();});
    }
  },
  suede:(ctx,c,n)=>shade(ctx,c,(x,y)=>(n.soft(x,y)-.5)*.22+(n.grain(x,y)-.5)*.14+.06*fold(x,y,1,1)),
  tulle:(ctx,c)=>shade(ctx,c,()=>0,(x,y)=>hole(x,y)>3.3?.85:.05),
  eyelet:(ctx,c,n)=>shade(ctx,c,(x,y)=>{
    const d=eyelet(x,y);
    return (d<1.3?-.28:0)+weave(x,y,2,2)*.4+(n.fine(x,y)-.5)*.04;
  },(x,y)=>eyelet(x,y)<0?0:1),
  chenille:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>(n.soft(x,y)-.5)*.22+(n.fine(x,y)-.5)*.12);
    loops(ctx,c,next,1300,1.8,3.8,2);
  },
  boucle:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>(n.grain(x,y)-.5)*.2+(n.soft(x,y)-.5)*.15);
    loops(ctx,c,next,900,2,5,1.5);
  },
  metallic:(ctx,c,n)=>shade(ctx,c,(x,y)=>sheen(fold(x,y,3,1),.45)+weave(x,y,3,3)*.35+
    (n.grain(x,y)-.5)*.04),
  sequins:(ctx,c,n,next)=>{
    shade(ctx,c,(x,y)=>weave(x,y,3,3)*.3+(n.fine(x,y)-.5)*.04,
      (x,y)=>hole(x,y)>3?.72:.08);
    for(let y=0;y<S;y+=16)for(let x=0;x<S;x+=16)wrapped(x,y,9,(px,py)=>{
      const shadeValue=((x+y)>>4)&1?.35:-.2;
      ctx.fillStyle=css(c,shadeValue,.9);ctx.strokeStyle='rgba(255,255,255,.8)';ctx.lineWidth=1;
      ctx.beginPath();ctx.ellipse(px+8,py+8,5,3.5,.4,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.arc(px+7,py+7,1,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();
    });
  }
};
export const fabricPatterns=Object.keys(painters);

const textures=new Map();
export function fabricTexture(pattern,color,style='solid') {
  const key=`${pattern}|${color}|${style}`;
  if(!textures.has(key)) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=S;
    const ctx=canvas.getContext('2d'),next=random(key);
    const n={fine:noise(64,next),soft:noise(4,next),grain:noise(128,next),columns:noise(32,next),rows:noise(32,next)};
    const c=rgb(color);
    (painters[pattern]??painters.plain)(ctx,c,n,next);
    overlays[style]?.(ctx,c,next);
    ctx.globalCompositeOperation='source-over';
    textures.set(key,canvas.toDataURL('image/webp',.9));
  }
  return textures.get(key);
}

// Print overlays keep the weave visible: light bands on dark cloth, dark bands on light cloth.
function inkFor(ctx,c,alpha) {
  const light=c[0]*.3+c[1]*.59+c[2]*.11>165;
  ctx.globalCompositeOperation=light?'multiply':'screen';
  ctx.fillStyle=light?`rgba(40,52,80,${alpha})`:`rgba(255,255,255,${alpha})`;
}
const overlays={
  stripes:(ctx,c)=>{inkFor(ctx,c,.8);for(let y=0;y<S;y+=32)ctx.fillRect(0,y+18,S,11);},
  pinstripe:(ctx,c)=>{inkFor(ctx,c,.75);for(let x=0;x<S;x+=16)ctx.fillRect(x,0,1.4,S);},
  check:(ctx,c)=>{
    inkFor(ctx,c,.42);
    for(let v=0;v<S;v+=32){ctx.fillRect(v,0,16,S);ctx.fillRect(0,v,S,16);}
  },
  plaid:(ctx,c)=>{
    ctx.globalCompositeOperation='multiply';ctx.fillStyle='rgba(20,30,40,.35)';
    for(let v=0;v<S;v+=64){ctx.fillRect(v,0,22,S);ctx.fillRect(0,v,S,22);}
    inkFor(ctx,[0,0,0],.75);
    for(let v=40;v<S;v+=64){ctx.fillRect(v,0,2,S);ctx.fillRect(0,v,S,2);}
    ctx.globalCompositeOperation='source-over';ctx.fillStyle='rgba(200,40,40,.7)';
    for(let v=30;v<S;v+=64){ctx.fillRect(v,0,2,S);ctx.fillRect(0,v,S,2);}
  },
  dots:(ctx,c)=>{
    inkFor(ctx,c,.9);
    for(let y=0;y<S;y+=32)for(let x=0;x<S;x+=32)for(const [dx,dy] of [[8,8],[24,24]]) {
      ctx.beginPath();ctx.arc(x+dx,y+dy,4.5,0,Math.PI*2);ctx.fill();
    }
  },
  floral:(ctx,c,next)=>{
    const colors=[css(c,.75),css([210,80,110]),css([240,190,70]),css([90,140,200])];
    for(let i=0;i<26;i++) {
      const x=next()*S,y=next()*S,r=7+next()*8,petal=colors[i%colors.length];
      ctx.strokeStyle='rgba(70,120,60,.85)';ctx.lineWidth=1.6;
      wrapped(x,y,r*2,(px,py)=>{
        ctx.beginPath();ctx.moveTo(px+r*.5,py+r*.5);ctx.quadraticCurveTo(px+r*1.4,py+r*.4,px+r*1.7,py+r*1.5);ctx.stroke();
        flower(ctx,px,py,r,petal,css(c,-.4));
      });
    }
  }
};
export const fabricStyles=localized(()=>({solid:tr('Plain color'),stripes:tr('Striped'),pinstripe:tr('Pinstripe'),
  check:tr('Gingham'),plaid:tr('Tartan'),dots:tr('Polka dot'),floral:tr('Floral print')}));
export const fabricColors=['#f5f0e6','#ffffff','#9ca3af','#1f2937','#0f172a','#1e3a5f','#2b4a7e','#5a7fb0','#0091ad',
  '#2f6b3a','#6b7d3a','#c9a24b','#b5835a','#7a5a43','#7a2a43','#c62828','#e7a6b9','#5b1f5e'];

const denimPatterns=['denim','brokenTwill','stonewash'];
const printablePatterns=new Set(['plain','print','poplin','twill','gabardine','chambray','oxford','canvas','linen',
  'silk','sateen','taffeta','crepe','suiting','voile','chiffon','georgette','jersey','interlock','ponte','rib','lycra']);
const surfaceStructures={leather:'other',suede:'other',quilted:'other',vinyl:'other',sequins:'mesh',felt:'nonwoven',
  ripstop:'plain',waxedCanvas:'plain'};

export function fabricStructureAllowed(category,structure,pattern) {
  const expected=category==='Denim'?'twill':['Leather','Vinyl'].includes(category)?'other':
    Object.hasOwn(surfaceStructures,pattern)?surfaceStructures[pattern]:null;
  return !structure||!expected||structure===expected;
}

export function fabricStyleOptions(type,weave) {
  const printable=!['Leather','Vinyl','Technical'].includes(type.category)&&type.group!=='coated'&&printablePatterns.has(weave);
  return Object.entries(fabricStyles).filter(([style])=>style==='solid'||printable||
    (type.category==='Denim'&&style==='pinstripe'));
}

// Gallery groups are for browsing, not interchangeable constructions.
export function fabricWeaves(type) {
  const weaves=[{pattern:type.pattern,label:type.weaveLabel??type.label,structure:type.structure}];
  if(type.category==='Denim'&&type.pattern!=='stonewash') {
    const [pattern,label]=type.pattern==='brokenTwill'?['denim','Denim']:['brokenTwill','Broken twill'];
    weaves.push({pattern,label:tr(label),structure:'twill'});
  }
  return weaves;
}

function variantWeave(type,weave,style) {
  const woven=fabricWeaves(type).find(item=>item.pattern===weave);
  check(woven&&fabricStyleOptions(type,weave).some(([key])=>key===style),tr('Invalid fabric data'));
  return woven;
}

export function savedFabricType(fabric) {
  const {category,structure,swatch}=fabric;
  const group=swatch?.group??(category==='Denim'?'workwear':['jersey','interlock','rib'].includes(structure)?'knit':
    ['mesh','lace'].includes(structure)?'open':['fleece','nonwoven'].includes(structure)?'pile':
      ['Leather','Vinyl','Technical'].includes(category)?'coated':'woven');
  const options=category==='Leather'?['leather','suede']:category==='Vinyl'?['vinyl']:category==='Denim'?denimPatterns:null;
  const pattern=swatch&&(!options||options.includes(swatch.pattern))&&fabricStructureAllowed(category,structure,swatch.pattern)?
    swatch.pattern:fabricPattern(fabric);
  const type={label:fabric.name,color:fabric.color.toLowerCase(),category,structure,group,pattern};
  type.style=fabricStyleOptions(type,pattern).some(([style])=>style===swatch?.style)?swatch.style:'solid';
  type.weaveLabel=pattern==='brokenTwill'?tr('Broken twill'):tr('Current weave');
  return type;
}

export function savedFabricPreview(fabric,type,{color=type.color,style=type.style,weave=type.pattern}) {
  const woven=variantWeave(type,weave,style);
  const newWeave=weave!==type.pattern,newStyle=style!==type.style,newColor=color!==type.color;
  if(!(newWeave||newStyle||newColor))return;
  const name=[fabric.name,newWeave?woven.label:'',newStyle?fabricStyles[style]:'',newColor?color:''].filter(Boolean).join(' · ');
  const variant={...fabric,name,color,texture:name,image:fabricTexture(weave,color,style),imageColor:color,
    swatch:{group:type.group,pattern:weave,style}};
  if(newWeave) {
    variant.structure=woven.structure;
    delete variant.calibration;
    delete variant.density;
  }
  delete variant.colorCode;delete variant.lot;delete variant.reference;
  return variant;
}

export function validateFabricSwatch(fabric) {
  const {swatch}=fabric;
  if(swatch!==undefined)check(fabric.image&&swatch&&typeof swatch.group==='string'&&Object.hasOwn(fabricGroups,swatch.group)&&
    fabricPatterns.includes(swatch.pattern)&&typeof swatch.style==='string'&&Object.hasOwn(fabricStyles,swatch.style),tr('Invalid fabric data'));
}

export const yardRows=[['1/8',.125],['1/4',.25],['1/3',1/3],['3/8',.375],['1/2',.5],['5/8',.625],['2/3',2/3],
  ['3/4',.75],['7/8',.875],['1',1],['1 1/4',1.25],['1 1/2',1.5],['1 3/4',1.75],['2',2],['2 1/2',2.5],
  ['3',3],['4',4],['5',5],['10',10]];
export const yards=value=>({inches:value*36,centimeters:value*91.44,meters:value*.9144});

let spools=0;
const spoolShapes={polyester:'cone',corespun:'cone',textured:'cone',cotton:'spool',topstitch:'spool',
  embroidery:'slim',elastic:'wide',other:'spool',silk:'slim',quilting:'spool',nylon:'cone',metallic:'slim',
  invisible:'spool',bobbin:'wide'};
export function spoolSvg(thread) {
  const id=`spool-${++spools}`,c=rgb(/^#[\da-f]{6}$/i.test(thread.color)?thread.color:'#64748b');
  const shape=spoolShapes[thread.type]??'spool';
  const [head,foot,top,bottom]={cone:[12,20,20,78],spool:[14,16,24,76],slim:[10,12,19,80],wide:[19,19,39,66]}[shape];
  const shell=`M${30-head} ${top}Q30 ${top-10} ${30+head} ${top}L${30+foot} ${bottom}Q30 ${bottom+12} ${30-foot} ${bottom}Z`;
  const winding=[];
  for(let y=top-4,i=0;y<bottom+5;y+=1.55,i++) {
    const r=head+(foot-head)*Math.max(0,Math.min(1,(y-top)/(bottom-top)));
    const wave=5+i%4*.7;
    winding.push(`M${(30-r).toFixed(2)} ${y.toFixed(2)}Q30 ${(y+wave).toFixed(2)} ${(30+r).toFixed(2)} ${(y-1.2).toFixed(2)}`);
  }
  const rim=shape==='cone'?7:head+2,shine=['embroidery','silk','metallic'].includes(thread.type);
  return `<svg class="thread-spool" viewBox="0 0 60 96" aria-hidden="true" focusable="false">
    <defs><linearGradient id="${id}-b"><stop offset="0" stop-color="${css(c,-.46)}"/>
      <stop offset=".23" stop-color="${css(c,shine ? .52 : .32)}"/><stop offset=".54" stop-color="${css(c)}"/>
      <stop offset=".79" stop-color="${css(c,-.17)}"/><stop offset="1" stop-color="${css(c,-.53)}"/></linearGradient>
      <linearGradient id="${id}-f" x2="42%" y2="100%"><stop stop-color="#fff"/><stop offset="1" stop-color="#a8b6c5"/></linearGradient>
      <radialGradient id="${id}-s"><stop stop-color="#0f172a" stop-opacity=".26"/><stop offset="1" stop-color="#0f172a" stop-opacity="0"/></radialGradient>
      <clipPath id="${id}-clip"><path d="${shell}"/></clipPath>
      <path id="${id}-w" d="${winding.join('')}"/></defs>
    <ellipse cx="31" cy="${bottom+8}" rx="${foot+9}" ry="7" fill="url(#${id}-s)"/>
    <ellipse cx="30" cy="${bottom+2}" rx="${foot+3}" ry="6" fill="url(#${id}-f)" stroke="#b2bfcc" stroke-width=".6"/>
    <path d="${shell}" class="thread-spool-body" fill="url(#${id}-b)"${thread.type==='invisible'?' opacity=".55"':''}/>
    <g clip-path="url(#${id}-clip)" fill="none">
      <use href="#${id}-w" stroke="${css(c,-.43,.34)}" stroke-width=".52"/>
      <use href="#${id}-w" transform="translate(0 -.65)" stroke="${css(c,.7,shine ? .5 : .27)}" stroke-width=".4"/>
    </g>
    <ellipse cx="30" cy="${top}" rx="${head}" ry="${head*.34}" fill="${css(c,.26)}" stroke="${css(c,-.23)}" stroke-width=".45"/>
    <ellipse cx="30" cy="${top-2}" rx="${rim}" ry="${rim*.36}" fill="url(#${id}-f)" stroke="#d4dfe8" stroke-width=".6"/>
    <ellipse cx="30" cy="${top-2.2}" rx="${Math.min(rim*.59,5.7)}" ry="${Math.min(rim*.23,2.1)}" fill="#64748b"/>
  </svg>`;
}

export const threadColorGroups=[
  ['Neutrals',['#ffffff','#faf6ee','#f1ece2','#e7e5e4','#d6d3d1','#b8b2a7','#b0bec5','#9ca3af','#6b7280','#4b5563','#374151','#1f2937','#111827']],
  ['Browns and beiges',['#f5c9a5','#f0d2a8','#e2b07a','#d7a86e','#c98f52','#b5835a','#a0703d','#8d6e63','#7c5a43','#5b4636','#3e2c23']],
  ['Pinks and reds',['#f8bbd0','#f4a6b8','#f7b1a1','#f06292','#e85d8a','#d81b60','#c2185b','#880e4f','#ef5350','#e53935','#b71c1c','#7f1d1d']],
  ['Yellows and oranges',['#fff176','#f0e68c','#fdd835','#ffb300','#c9a24b','#ffa726','#ff8a65','#fb8c00','#ef6c00','#d84315']],
  ['Greens and turquoise',['#dce775','#c5e1a5','#9ccc65','#8bc34a','#558b2f','#33691e','#2e7d32','#1b5e20','#004d40','#00897b','#26a69a','#4db6ac','#80cbc4']],
  ['Blues',['#b2ebf2','#80deea','#4dd0e1','#29b6f6','#039be5','#1e88e5','#1565c0','#0d47a1','#283593','#1a237e']],
  ['Purples',['#e1bee7','#ce93d8','#b39ddb','#9fa8da','#7986cb','#9575cd','#7e57c2','#5e35b1','#ab47bc','#8e24aa','#4a148c']]
];