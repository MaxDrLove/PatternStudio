import {tr} from './i18n.js';
import DxfParser from 'dxf-parser';
import {check} from './library.js';
import {add,command,piece,validatePieces,validateMarkings,distance,point,contour,envelope,bounds} from './geometry.js';
import {available,provide} from './providers.js';
import {productionInfo,encodedChunks,decodeInfo,restoreInfo,evaluatedMarkings} from './exchangeData.js';

// Editable local exchange profiles, not a claim of AAMA/ASTM certification.
export const layers={boundary:'1',notch:'4',fold:'6',grain:'7',internal:'8',stitch:'11',label:'15'};
const named={boundary:'CUT',notch:'NOTCHES',fold:'FOLD',grain:'GRAINLINE',internal:'MARKS',stitch:'STITCH',label:'LABELS'};
const profiles=['DXF','AAMA','ASTM'];
function mapping(profile,rules) {
  check(profiles.includes(profile),tr('Unknown DXF profile'));
  const map=rules??(profile==='DXF'?named:layers);
  const keys=Object.keys(layers);
  check(Object.keys(map).length===keys.length&&keys.every(k=>typeof map[k]==='string'&&
    map[k]===map[k].trim()&&/^[\w -]{1,80}$/.test(map[k]))&&
    new Set(keys.map(k=>map[k].toUpperCase())).size===keys.length,tr('Invalid DXF layer mapping'));
  return map;
}

export function exportDxf(doc,profile='DXF',rules) {
  validatePieces(doc.pieces);
  validateMarkings(doc.pieces,doc.studio.markings);
  const map=mapping(profile,rules),metadata=productionInfo(doc);
  if(profile!=='DXF'&&available('industrialExport'))return Promise.resolve(provide('industrialExport',
    structuredClone({profile,map,metadata,pieces:doc.pieces,markings:evaluatedMarkings(doc.studio.markings)}))).then(result=>{
    check(typeof result==='string'&&/0\s+EOF\s*$/i.test(result),tr('Incomplete DXF from the adapter'));
    return result;
  });
  const lines=[];
  const emit=(...values)=>lines.push(...values);
  const xy=([x,y],code=10)=>[code,x,code+10,-y];
  const clean=s=>s.replace(/[^\x20-\x7e]/g,'_').slice(0,120);
  emit(999,`PatternStudio ${profile} subset`,0,'SECTION',2,'HEADER',9,'$INSUNITS',70,4,0,'ENDSEC');
  for(const chunk of encodedChunks({...metadata,map}))emit(999,'PSMETA '+chunk);
  emit(0,'SECTION',2,'TABLES',0,'TABLE',2,'LAYER',70,Object.keys(map).length);
  for(const layer of Object.values(map))emit(0,'LAYER',2,layer,70,0,62,7,6,'CONTINUOUS');
  emit(0,'ENDTAB',0,'ENDSEC',0,'SECTION',2,'BLOCKS');
  const poly=(layer,points,closed)=>{
    emit(0,'POLYLINE',8,layer,66,1,70,closed?1:0);
    for(const pt of points)emit(0,'VERTEX',8,layer,...xy(pt));
    emit(0,'SEQEND',8,layer);
  };
  for(const [i,p] of doc.pieces.entries()) {
    emit(0,'BLOCK',8,0,2,`P${i+1}`,70,0,10,0,20,0,30,0);
    const path=contour(p,.01),box=bounds(path);
    const explicit=doc.studio.markings.find(m=>m.boundary&&m.piece===p.id);
    const seam=explicit||p.seams.some(s=>s.millimeters>0);
    poly(map.boundary,explicit?explicit.points.slice(0,-1):seam?envelope(p):path,true);
    if(seam)poly(map.stitch,path,true);
    if(distance(p.grain_start,p.grain_end)>0)emit(0,'LINE',8,map.grain,...xy(p.grain_start),...xy(p.grain_end,11));
    for(const n of p.notches)emit(0,'POINT',8,map.notch,...xy(n.position));
    for(const m of doc.studio.markings.filter(m=>m.piece===p.id&&!m.boundary)) {
      if(m.kind==='label')emit(0,'TEXT',8,map.label,...xy(m.points[0]),40,distance(...m.points),1,clean(m.text));
      else poly(m.kind==='fold'?map.fold:m.kind==='notch'?map.notch:map.internal,m.points,false);
    }
    const label=[p.name,metadata.designation?.label,metadata.watermark].filter(Boolean).join(' / ');
    emit(0,'TEXT',8,map.label,...xy([box.x,box.y]),40,6,1,clean(label),0,'ENDBLK',8,0);
  }
  emit(0,'ENDSEC',0,'SECTION',2,'ENTITIES');
  doc.pieces.forEach((p,i)=>emit(0,'INSERT',8,0,2,`P${i+1}`,...xy(p.position)));
  emit(0,'ENDSEC',0,'EOF');
  return lines.join('\n')+'\n';
}

function checkRecords(source) {
  const lines=source.trimEnd().split(/\r?\n/);
  check(lines.length%2===0,tr('Incomplete DXF code pair'));
  let polyline=false,record,expected,vertices;
  for(let i=0;i<lines.length;i+=2) {
    check(/^\s*\d+\s*$/.test(lines[i]),tr('Invalid DXF code'));
    const code=Number(lines[i]),value=lines[i+1].trim();
    // The parser reads numeric prefixes and drops the POLYLINE header elevation.
    if((code>=10&&code<=59)||(code>=210&&code<=239))
      check(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)&&Number.isFinite(Number(value)),
        tr('Invalid DXF number on line {0}',i+2));
    if(code>=60&&code<=99)check(/^[+-]?\d+$/.test(value)&&Number.isSafeInteger(Number(value)),
      tr('Invalid DXF integer on line {0}',i+2));
    if(record==='POLYLINE'&&code===30)check(Number(value)===0,tr('3D DXF elevation is not supported'));
    if(record==='LWPOLYLINE') {
      if(code===90)expected=Number(value);
      if(code===10)vertices++;
      if(code===0)check(expected===vertices&&vertices>0,tr('Inconsistent LWPOLYLINE vertex count'));
    }
    if(code!==0)continue;
    if(value==='EOF')check(i===lines.length-2,tr('Records after EOF'));
    if(polyline)check(value==='VERTEX'||value==='SEQEND',tr('POLYLINE without SEQEND'));
    if(value==='POLYLINE')polyline=true;
    if(value==='SEQEND')polyline=false;
    if(value==='LWPOLYLINE'){expected=undefined;vertices=0;}
    record=value;
  }
  check(!polyline,tr('POLYLINE without SEQEND'));
  check(record==='EOF',tr('Missing DXF end of file'));
}

export function readDxf(source,profile,rules) {
  check(source.length<16000000 && /0\s+EOF\s*$/i.test(source),tr('ASCII DXF is incomplete or too large'));
  source=source.replace(/^\uFEFF/,'');
  const generated=/^999\r?\nPatternStudio (DXF|AAMA|ASTM) subset/m.exec(source);
  profile??=generated?.[1]??(/\bASTM\b/i.test(source)?'ASTM':/\bAAMA\b/i.test(source)?'AAMA':'DXF');
  const chunks=generated?[...source.matchAll(/^999\r?\nPSMETA (.+)$/gm)].map(m=>m[1]):[];
  const meta=chunks.length?decodeInfo(chunks):{};
  const map=mapping(profile,rules??meta.map);
  if(profile!=='DXF'&&available('industrialImport'))return provide('industrialImport',{source,profile,map});
  checkRecords(source);
  const doc=new DxfParser().parseSync(source);
  const unit=doc.header?.$INSUNITS;
  const scale={1:25.4,4:1,5:10,6:1000}[unit];
  check(scale,tr('Missing or unsupported DXF units'));
  check(Array.isArray(doc.entities),tr('Missing ENTITIES section'));
  const pieces=[],markings=[],warnings=new Set();
  if(profile!=='DXF')warnings.add(tr('Partial {0} profile: verify layers and sizes. External grading rules were not imported.',profile));
  const flip=generated||profile!=='DXF'?-1:1;
  const world=v=>point([v.x*scale,v.y*flip*scale]);
  const supported=new Set(['VERTEX','SEQEND','POLYLINE','LWPOLYLINE','LINE','TEXT','POINT','CIRCLE','INSERT',
    'SECTION','ENDSEC','TABLE','ENDTAB','BLOCK','ENDBLK','LAYER','EOF']);
  for(const [,name] of source.matchAll(/^\s*0[ \t]*\r?\n([A-Z][A-Z0-9_]*)[ \t]*$/gm))
    if(!supported.has(name))warnings.add(name);
  function decode(entities,insert,block) {
    if(insert)check((insert.rowCount??1)===1&&(insert.columnCount??1)===1&&insert.position&&!insert.position.z&&
      block.position&&!block.position.z&&(insert.xScale??1)!==0&&(insert.yScale??1)!==0,
      tr('DXF arrays and 3D inserts are not supported'));
    const radians=(insert?.rotation??0)*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
    const xy=v=>{
      check(v&&!v.bulge&&!v.z&&!v.threeDPolylineVertex&&!v.threeDPolylineMesh&&!v.polyfaceMeshVertex,
        tr('Unsupported 3D coordinate or DXF arc'));
      check(!v.curveFittingVertex&&!v.curveFitTangent&&!v.splineVertex&&!v.splineControlPoint,
        tr('Interpolated DXF vertex not supported'));
      if(!insert)return world(v);
      const u=(v.x-block.position.x)*(insert.xScale??1),w=(v.y-block.position.y)*(insert.yScale??1);
      return world({x:u*c-w*s,y:u*s+w*c});
    };
    const polyline=e=>['LWPOLYLINE','POLYLINE'].includes(e.type);
    const outlines=entities.filter(e=>polyline(e)&&(e.layer===map.boundary||
      (!insert&&profile==='DXF'&&!Object.values(map).includes(e.layer))));
    if(insert)check(outlines.length===1,tr('Block {0}: a cutting outline is required',insert.name));
    const read=e=>{
      const points=e.vertices.map(xy);
      check(points.length>=3,tr('Invalid polyline'));
      if(distance(points[0],points.at(-1))<1e-7)points.pop();
      else check(e.shape,tr('Open DXF polyline'));
      return points;
    };
    let current,info,markIndex=0,stitch;
    const ordered=insert?[...outlines,...entities.filter(e=>!outlines.includes(e))]:entities;
    for(const entity of ordered) {
      const normal=entity.extrusionDirection;
      check(!entity.is3dPolyline&&!entity.is3dPolygonMesh&&!entity.isPolyfaceMesh&&!entity.elevation&&
        !entity.depth&&!entity.thickness&&!entity.extrusionDirectionX&&!entity.extrusionDirectionY&&
        (entity.extrusionDirectionZ??1)===1&&(!normal||(!normal.x&&!normal.y&&normal.z===1)),
        tr('3D DXF entities and tilted work planes are not supported'));
      check(!entity.includesCurveFitVertices&&!entity.includesSplineFitVertices,tr('Interpolated DXF curve not supported'));
      if(entity.type==='INSERT') {
        check(!insert&&doc.blocks?.[entity.name]?.entities,tr('Missing or nested block not supported'));
        const child=doc.blocks[entity.name];decode(child.entities,entity,child);continue;
      }
      const layer=entity.layer;
      if(outlines.includes(entity)) {
        const cut=read(entity);
        stitch=insert&&entities.find(e=>polyline(e)&&e.layer===map.stitch&&e.shape);
        const pts=stitch?read(stitch):cut;
        info=meta.pieces?.[insert&&/^P\d+$/.test(insert.name)?Number(insert.name.slice(1))-1:pieces.length];
        markIndex=0;
        const id=info?.id??`dxf-${pieces.length+1}`;
        current=piece(id,info?.name??insert?.name??layer??id,
          [command('M',pts[0]),...pts.slice(1).map(q=>command('L',q)),command('Z')],0);
        current.layer=info?.layer??layer??'fabric';
        if(insert)current.position=world(insert.position);
        restoreInfo(current,info);
        pieces.push(current);
        if(stitch) {
          current.seams=[];
          markings.push({piece:id,kind:'cut',boundary:true,points:[...cut,cut[0]]});
          warnings.add(tr('Cutting and stitching lines differ. Check allowances before nesting.'));
        }
      } else if(!current)warnings.add(`${entity.type} / ${layer}`);
      else if(layer===map.grain&&entity.type==='LINE')[current.grain_start,current.grain_end]=entity.vertices.map(xy);
      else if(layer===map.notch&&['POINT','CIRCLE'].includes(entity.type)) {
        const {type='v',label='DXF'}=info?.notches?.[current.notches.length]??{};
        current.notches.push({type,label,position:xy(entity.position??entity.center)});
      } else if(layer===map.label&&entity.type==='TEXT') {
        if(generated&&entity===entities.at(-1)&&(!info?.marks||markIndex===info.marks.length))continue;
        const a=xy(entity.startPoint),height=entity.textHeight*scale*Math.abs(insert?.yScale??1);
        const text=info?.marks?.[markIndex++]?.text??entity.text;
        if(text&&height>0)markings.push({piece:current.id,kind:'label',text,points:[a,add(a,[0,-height])]});
        else warnings.add(tr('Empty DXF label or missing height'));
      } else if((polyline(entity)||entity.type==='LINE')&&[map.internal,map.fold,map.notch].includes(layer)) {
        const kind=info?.marks?.[markIndex++]?.kind??(layer===map.fold?'fold':layer===map.notch?'notch':'construction');
        const points=entity.vertices.map(xy);
        if(entity.shape&&distance(points[0],points.at(-1))>1e-7)points.push(points[0]);
        markings.push({piece:current.id,kind,points});
      } else if(entity!==stitch)warnings.add(`${entity.type} / ${layer}`);
    }
  }
  decode(doc.entities);
  validatePieces(pieces);
  validateMarkings(pieces,markings);
  return {pieces,markings,layers:meta.layers,garment_name:meta.name,designation:meta.designation,
    sourceUnit:{1:'in',4:'mm',5:'cm',6:'m'}[unit],profile,
    watermark:meta.watermark,warnings:[...warnings]};
}
