import {tr} from './i18n.js';
import {check} from './library.js';
import UTIF from 'three/addons/libs/utif.module.js';

export function validateImage(image) {
  check(typeof image==='string' && image.length<=8*1024*1024 && /^data:image\/webp;base64,[\w+/]+=*$/.test(image),
    tr('Invalid embedded WebP image or larger than 8 MB'));
}

export async function thumbnail(file,limit=1024) {
  if(file.type==='image/tiff'||/\.tiff?$/i.test(file.name??'')) {
    check(file.size<=8*1024*1024,tr('TIFF exceeds 8 MB'));
    const buffer=await file.arrayBuffer(),[frame]=UTIF.decode(buffer);
    const width=frame?.t256?.[0],height=frame?.t257?.[0];
    check(width>0&&height>0&&width*height<=16000000,tr('Invalid TIFF dimensions or over 16 megapixels'));
    UTIF.decodeImage(buffer,frame);
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const pixels=new Uint8ClampedArray(UTIF.toRGBA8(frame));
    canvas.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.9));
    check(blob,tr('TIFF conversion failed'));
    return thumbnail(blob,limit);
  }
  check(['image/png','image/jpeg','image/webp','image/bmp','image/svg+xml'].includes(file.type) &&
    file.size<=8*1024*1024,tr('Choose a PNG, JPEG, BMP, SVG or WebP image up to 8 MB'));
  const image=new Image(),url=URL.createObjectURL(file);
  try {
    image.src=url;
    await image.decode();
    const scale=Math.min(1,limit/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/webp',.88);
    validateImage(data);
    return data;
  } finally {URL.revokeObjectURL(url);}
}
