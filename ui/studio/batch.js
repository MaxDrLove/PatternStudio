import {tr} from './i18n.js';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {check,migrateModel,validateCatalog} from './library.js';
import {validatePieces,validateMarkings} from './geometry.js';
import {baseSizeRow,gradedRows,pomTable,reconcileNative,geometryKey} from './grading.js';
import {pack} from './construction.js';
import {csv} from './measurements.js';
import {exportDxf} from './dxf.js';
import {exportPlt} from './plotter.js';
import {allowed} from './providers.js';

const here=dirname(fileURLToPath(import.meta.url));
const formats=['svg','pdf','plt','dxf','aama','astm','csv'];

async function browserPage(browser) {
  const {build}=await import('esbuild');
  const {outputFiles}=await build({entryPoints:[join(here,'browserExport.js')],bundle:true,write:false});
  const page=await browser.newPage();
  await page.route('**/*',route=>route.abort());
  await page.setContent('<!doctype html><html lang="en-US"><body><div class="print-sheets"></div></body></html>');
  await page.addStyleTag({path:join(here,'style.css')});
  await page.evaluate(()=>{document.head.appendChild(document.createElement('style')).id='paper';});
  await page.addScriptTag({content:outputFiles[0].text});
  return page;
}

export async function exportBatch(project,directory,{sizes,outputs=['svg'],paper='A4',projection=false}={}) {
  check(project.version===1,tr('Unknown project format'));
  let s=project.studio??{schema:1,markings:[],models:[]};
  check(s.schema===1&&allowed(s,'export'),tr('Unknown version or export denied'));
  check(outputs.length&&new Set(outputs).size===outputs.length&&outputs.every(f=>formats.includes(f)),
    tr('Specify each format only once: {0}',formats.join(', ')));
  validatePieces(project.pieces);
  if(s.geometry&&s.geometry!==geometryKey(project)) {
    project=structuredClone(project);
    reconcileNative(project);
    s=project.studio;
  }
  validateMarkings(project.pieces,s.markings);
  if(s.models?.length) {
    s={...s,models:structuredClone(s.models).map(migrateModel)};
    project={...project,studio:s};
  }
  let rows;
  if(sizes) {
    validateCatalog(s.catalog);
    check(s.grade,tr('Save the sizing chart in Grading before exporting multiple sizes'));
    rows=gradedRows(project,sizes==='all'?s.grade:{...s.grade,labels:sizes});
    for(const row of rows)pack(row.pieces);
  } else rows=[baseSizeRow({...project,studio:s})];
  check(!outputs.includes('csv')||s.patternSize!==undefined||rows.every(row=>row.body),tr('A profile is required for points of measure'));
  const files=[];
  await mkdir(directory,{recursive:true});
  const write=async(name,content)=>{
    const path=join(directory,name);
    await writeFile(path,content,{flag:'wx'});
    files.push(path);
  };
  let browser,page;
  try {
    if(outputs.some(f=>['svg','pdf'].includes(f))) {
      const {chromium}=await import('playwright-core');
      browser=await chromium.launch({channel:'msedge',headless:true});
      page=await browserPage(browser);
    }
    for(const [index,row] of rows.entries()) {
      const label=sizes||s.patternSize?row.label:'base';
      const prefix=`${index+1}-${label.replace(/[^a-z0-9_-]+/gi,'_').slice(0,50)}`;
      const doc={garment_name:project.garment_name,pieces:row.pieces,layers:project.layers,annotations:sizes?[]:project.annotations,
        studio:{markings:row.markings,seams:row.seams,watermark:s.watermark,patternSize:row.designation,models:[]}};
      for(const format of outputs) {
        if(format==='csv')continue;
        if(format==='plt')await write(prefix+'.plt',exportPlt(doc,{grid:projection}));
        else if(['dxf','aama','astm'].includes(format))
          await write(`${prefix}-${format}.dxf`,await exportDxf(doc,format.toUpperCase()));
        else {
          const result=await page.evaluate(args=>globalThis.renderPattern(args),{doc,format,options:{paper,projection}});
          await write(`${prefix}.${format}`,format==='svg'?result:await page.pdf({preferCSSPageSize:true,printBackground:true}));
        }
      }
    }
    if(outputs.includes('csv'))await write('POM.csv',csv(pomTable(rows,project.unit,true)));
    return files;
  } finally {await browser?.close();}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [source,destination,formats='svg',labels,paper='A4',mode]=process.argv.slice(2);
  check(source&&destination,'Usage: node batch.js project.patproj output svg,dxf,plt,pdf,csv [all|S,M|base] [A4] [projection]');
  check(!mode||mode==='projection',tr('Unknown output mode'));
  const sizes=!labels||labels==='base'?undefined:labels==='all'?'all':labels.split(',');
  const root=JSON.parse(await readFile(source,'utf8'));
  const files=await exportBatch(root,destination,{sizes,outputs:formats.split(','),paper,projection:!!mode});
  for(const path of files)console.log(path);
}
