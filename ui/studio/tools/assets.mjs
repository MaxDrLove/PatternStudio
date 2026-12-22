import {chromium} from 'playwright-core';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const assets=fileURLToPath(new URL('../../Assets/',import.meta.url));
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
  const page=await browser.newPage();
  await page.setContent('<canvas></canvas>');
  async function load(path) {
    await page.evaluate(async source=>{
      window.art=new Image();
      art.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(source);
      await art.decode();
    },await readFile(path,'utf8'));
  }
  async function render(size) {
    const data=await page.evaluate(size=>{
      const canvas=document.querySelector('canvas');
      canvas.width=canvas.height=size;
      const scale=size/Math.max(art.naturalWidth,art.naturalHeight);
      const x=Math.round(art.naturalWidth*scale),y=Math.round(art.naturalHeight*scale);
      canvas.getContext('2d').drawImage(art,Math.floor((size-x)/2),Math.floor((size-y)/2),x,y);
      return canvas.toDataURL().split(',')[1];
    },size);
    return Buffer.from(data,'base64');
  }
  await load(join(assets,'PatternStudio.svg'));
  // Each Windows icon directory entry points to a complete PNG at its native size.
  const sizes=[16,20,24,32,40,48,64,96,128,256];
  const header=Buffer.alloc(6+16*sizes.length),images=[];
  header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
  let offset=header.length;
  for(const [i,size] of sizes.entries()) {
    const png=await render(size);
    const pos=6+i*16;
    header[pos]=header[pos+1]=size%256;
    header.writeUInt16LE(1,pos+4);header.writeUInt16LE(32,pos+6);
    header.writeUInt32LE(png.length,pos+8);header.writeUInt32LE(offset,pos+12);
    images.push(png);offset+=png.length;
  }
  await writeFile(join(assets,'PatternStudio.ico'),Buffer.concat([header,...images]));
} finally {await browser.close();}
