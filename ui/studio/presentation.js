import {tr} from './i18n.js';
import {check} from './library.js';
import {el,button,guard} from './controls.js';
import {zipSync,strToU8} from 'three/addons/libs/fflate.module.js';

export async function decoded(src) {
  const image=new Image();image.src=src;await image.decode();return image;
}

async function slide(card) {
  const canvas=document.createElement('canvas');
  canvas.width=1600;canvas.height=900;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#f1f5f9';ctx.fillRect(0,0,1600,900);
  const illustrated=card.kind!=='note',x=illustrated?1010:90,width=1510-x;
  if(card.kind==='image') {
    const image=await decoded(card.image);
    const height=card.zone&&card.zone!=='full'?image.height*.55:image.height;
    const y=card.zone==='bottom'?image.height-height:0;
    const scale=Math.min(900/image.width,800/height),w=image.width*scale,h=height*scale;
    ctx.drawImage(image,0,y,image.width,height,500-w/2,450-h/2,w,h);
  } else if(card.kind==='color') {
    ctx.fillStyle=card.color;ctx.fillRect(50,50,900,800);
  }
  ctx.fillStyle='#1d4ed8';ctx.font='26px Segoe UI';
  ctx.fillText(card.tags?.join(' · ')||card.color||'PatternStudio',x,165,width);
  ctx.fillStyle='#172033';ctx.font='bold 52px Segoe UI';ctx.fillText(card.name,x,245,width);
  ctx.font='32px Segoe UI';
  let y=325,line='';
  for(const word of card.note.split(/\s+/)) {
    if(line&&ctx.measureText(line+' '+word).width>width) {
      if(y>775){line+='…';break;}
      ctx.fillText(line,x,y,width);line='';y+=46;
    }
    line+=(line?' ':'')+word;
  }
  ctx.fillText(line,x,y,width);
  return canvas.toDataURL('image/jpeg',.94);
}

export const imageBytes=url=>Uint8Array.from(atob(url.split(',')[1]),c=>c.charCodeAt(0));

// Each slide is a rendered 16:9 JPEG; no private project JSON or external links are packaged.
export function pptx(images) {
  check(images.length,tr('Empty presentation'));
  const files={},types=[],ids=[];
  const ns='http://schemas.openxmlformats.org',rel=ns+'/officeDocument/2006/relationships';
  const xmlns=`xmlns:p="${ns}/presentationml/2006/main" xmlns:a="${ns}/drawingml/2006/main" xmlns:r="${rel}"`;
  const write=(name,xml)=>{files[name]=strToU8('<?xml version="1.0" encoding="UTF-8"?>'+xml);};
  function links(file,list) {
    write(file,`<Relationships xmlns="${ns}/package/2006/relationships">`+
      list.map(([type,target],i)=>`<Relationship Id="rId${i+1}" Type="${rel}/${type}" Target="${target}"/>`).join('')+'</Relationships>');
  }
  function part(file,kind,body) {
    types.push(`<Override PartName="/ppt/${file}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.${kind}+xml"/>`);
    write('ppt/'+file,body);
  }
  const tree='<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
  links('_rels/.rels',[['officeDocument','ppt/presentation.xml']]);
  const relationships=[['slideMaster','slideMasters/slideMaster1.xml']];
  const size='cx="12192000" cy="6858000"';
  images.forEach((image,i)=>{
    const n=i+1;
    files[`ppt/media/image${n}.jpg`]=imageBytes(image);
    relationships.push(['slide',`slides/slide${n}.xml`]);
    ids.push(`<p:sldId id="${256+i}" r:id="rId${n+1}"/>`);
    links(`ppt/slides/_rels/slide${n}.xml.rels`,[['image',`../media/image${n}.jpg`],['slideLayout','../slideLayouts/slideLayout1.xml']]);
    part(`slides/slide${n}.xml`,'slide',`<p:sld ${xmlns}><p:cSld><p:spTree>${tree}<p:pic>
      <p:nvPicPr><p:cNvPr id="2" name="Slide ${n}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
      <p:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
      <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic></p:spTree></p:cSld></p:sld>`);
  });
  links('ppt/_rels/presentation.xml.rels',relationships);
  part('presentation.xml','presentation.main',`<p:presentation ${xmlns}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
    <p:sldIdLst>${ids.join('')}</p:sldIdLst><p:sldSz ${size}/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  part('slideLayouts/slideLayout1.xml','slideLayout',`<p:sldLayout ${xmlns} type="blank"><p:cSld><p:spTree>${tree}</p:spTree></p:cSld></p:sldLayout>`);
  links('ppt/slideLayouts/_rels/slideLayout1.xml.rels',[['slideMaster','../slideMasters/slideMaster1.xml']]);
  part('slideMasters/slideMaster1.xml','slideMaster',`<p:sldMaster ${xmlns}><p:cSld><p:spTree>${tree}</p:spTree></p:cSld>
    <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4"
    accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
    <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`);
  links('ppt/slideMasters/_rels/slideMaster1.xml.rels',[['slideLayout','../slideLayouts/slideLayout1.xml']]);
  write('[Content_Types].xml',`<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>${types.join('')}</Types>`);
  return zipSync(files,{level:0});
}

export async function present(cards,download,allowExport) {
  check(cards.length&&cards.length<=100,tr('Select 1 to 100 cards to present'));
  const images=[];
  for(const card of cards)images.push(await slide(card));
  const panel=el('div',null,document.body,'presentation'),bar=el('div',null,panel,'bar');
  let index=0;
  const label=el('strong',null,bar);
  const back=button(tr('Previous'),()=>go(index-1),bar),next=button(tr('Next'),()=>go(index+1),bar);
  if(document.fullscreenEnabled)button(tr('Full screen'),()=>panel.requestFullscreen(),bar);
  if(allowExport) {
    button('JPG',()=>download(tr('Slide-{0}.jpg',index+1),imageBytes(images[index])),bar);
    button('PPTX',()=>download('Collection.pptx',pptx(images)),bar);
    button(tr('PDF slides'),()=>window.print(),bar);
  }
  const close=()=>{document.removeEventListener('keydown',keys);panel.remove();};
  button(tr('Close presentation'),close,bar);
  const slides=images.map((src,i)=>{
    const img=el('img',null,panel);img.alt=cards[i].name;img.src=src;return img;
  });
  function go(i) {
    index=Math.max(0,Math.min(slides.length-1,i));
    label.textContent=`${index+1} / ${slides.length}`;
    back.disabled=index===0;next.disabled=index===slides.length-1;
    slides.forEach((img,j)=>img.classList.toggle('current',j===index));
  }
  const keys=guard(e=>{
    if(e.key==='Escape')close();
    if(e.key==='ArrowRight')go(index+1);
    if(e.key==='ArrowLeft')go(index-1);
  });
  el('style','@page{size:320mm 180mm;margin:0}',panel);
  document.addEventListener('keydown',keys);go(0);
}
