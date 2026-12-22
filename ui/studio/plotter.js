import {tr} from './i18n.js';
import {check,number} from './library.js';
import {add,sub,point,bounds,command,contour,distance,envelope,piece,validatePieces,validateMarkings,grainMarks,notchPath} from './geometry.js';
import {productionInfo,encodedChunks,decodeInfo,restoreInfo} from './exchangeData.js';

// Each pair is a point on a 4 x 6 grid. A space lifts the pen.
const glyphs={
  A:'062046 053543',B:'06003041422303 233344453606',C:'4100100105163645',D:'06002041453606',
  E:'40000646 0323',F:'400006 0323',G:'411001051636454323',H:'0006 4046 0343',I:'0040 2026 0646',
  J:'4045361605',K:'0006 400346',L:'000646',M:'0600234046',N:'06004640',O:'103041453616050110',
  P:'06003041423303',Q:'103041453616050110 2346',R:'06003041423303 2346',S:'40100102133344453606',
  T:'0040 2026',U:'000516364540',V:'002640',W:'0006234640',X:'0046 4006',Y:'002340 2326',Z:'00400646',
  0:'103041453616050110 0541',1:'022026 0646',2:'0110304142030646',3:'003041422344453606 0323',
  4:'3044043046',5:'4000033344453606',6:'40100105163645443303',7:'004016',8:'103041423313020110 1304051636454433',
  9:'43330301103041453606','-':'0343','/':'0640','.':'2526',':':'2122 2425','+':'0343 2125','?':'01103041422324 2526'
};

export function strokeText(label,x,y,height=6) {
  const lines=[];
  for(const c of label.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase()) {
    if(c!==' ')for(const stroke of (glyphs[c]??glyphs['?']).split(' ')) {
      const points=[];
      for(let i=0;i<stroke.length;i+=2)points.push([x+Number(stroke[i])*height/6,y+(Number(stroke[i+1])-6)*height/6]);
      lines.push(points);
    }
    x+=height;
  }
  return lines;
}

export function exportPlt(doc,{width=0,labels=true,grid=false,metadata=true}={}) {
  number(width,tr('Plotter width'),0,100000);
  validatePieces(doc.pieces);
  validateMarkings(doc.pieces,doc.studio.markings);
  const paths=[],info=productionInfo(doc,{plotter:true,labels});
  for(const p of doc.pieces) {
    const path=(pen,points,closed=false)=>{
      if(closed)points=[...points,points[0]];
      paths.push({pen,points:points.map(q=>add(q,p.position))});
    };
    const outline=contour(p,.01),box=bounds(outline);
    const boundary=doc.studio.markings.find(m=>m.piece===p.id&&m.boundary);
    path(1,boundary?boundary.points.slice(0,-1):envelope(p),true);
    if(boundary||p.seams.some(s=>s.millimeters>0))path(2,outline,true);
    for(const m of grainMarks(p))path(3,m.points);
    for(const notch of p.notches)path(4,notchPath(notch));
    for(const mark of doc.studio.markings.filter(m=>m.piece===p.id&&!m.boundary)) {
      if(mark.kind==='label') {
        if(labels)for(const line of strokeText(mark.text,...mark.points[0],distance(...mark.points)))path(6,line);
      } else if(['button','ribbon'].includes(mark.kind)&&mark.points.length===2&&distance(...mark.points)<.025) {
        const [x,y]=mark.points[0];
        path(5,[[x,y],[x-2,y],[x+2,y],[x,y],[x,y-2],[x,y+2]]);
      } else path(mark.kind==='notch'?4:5,mark.points);
    }
    const label=[p.name,info.designation?.label].filter(Boolean).join(' / ');
    if(labels)for(const line of strokeText(label,box.x+5,box.y+box.h/2,Math.min(6,box.w/(label.length+2))))path(6,line);
  }
  const b=bounds(paths.flatMap(line=>line.points));
  check(!width||b.w+10<=width,tr('Pattern width of {0} mm exceeds plotter width',(b.w+10).toFixed(1)));
  if(grid) {
    check(b.w+b.h<1e5,tr('Grid too large'));
    for(let x=0;x<=b.w;x+=50)paths.push({pen:7,points:[[x+b.x,b.y],[x+b.x,b.y+b.h]]});
    for(let y=0;y<=b.h;y+=50)paths.push({pen:7,points:[[b.x,y+b.y],[b.x+b.w,y+b.y]]});
  }
  if(doc.studio.watermark)for(const points of strokeText(doc.studio.watermark,b.x,b.y+b.h/2,
    Math.min(12,b.w/doc.studio.watermark.length)))paths.push({pen:6,points});
  const xy=([x,y])=>`${Math.round((x-b.x+5)*40)},${Math.round((b.y+b.h-y+5)*40)}`;
  const out=['IN;PA;'];
  if(metadata)for(const chunk of encodedChunks({...info,origin:[b.x-5,b.y+b.h+5]}))out.push(`CO"PSMETA ${chunk}";`);
  for(const {pen,points} of paths) {
    out.push(`SP${pen};PU${xy(points[0])};`);
    for(let i=1;i<points.length;i+=50)out.push(`PD${points.slice(i,i+50).map(xy).join(',')};`);
    out.push('PU;');
  }
  return out.join('\n')+'\nSP0;\n';
}

export function readPlt(source) {
  check(source.length<16000000&&/^\s*IN;/i.test(source)&&/;\s*$/.test(source),tr('Incomplete or oversized PLT'));
  const chunks=[];
  source=source.replace(/CO"PSMETA ([^";]+)";/g,(_,chunk)=>{chunks.push(chunk);return '';});
  const meta=chunks.length?decodeInfo(chunks):null;
  const origin=meta?point(meta.origin):[0,0];
  const pieces=[],markings=[],warnings=new Set();
  if(!meta)warnings.add(tr('HP-GL: plotter origin, identifiers and labels cannot be recovered.'));
  let pen=1,points=[],current,info,position=[0,0],down=false,marks=[],markIndex=0;
  function checkPiece() {
    if(info)check(markIndex===marks.length&&current.notches.length===info.notches.length,
      tr('PLT markings do not match metadata'));
  }
  function finish() {
    if(points.length>=2) {
      const closed=distance(points[0],points.at(-1))<.001;
      if(pen===1) {
        checkPiece();
        check(closed&&points.length>3,tr('Open PLT contour'));
        info=meta?.pieces[pieces.length];
        check(!meta||info?.position&&Array.isArray(info.marks)&&Array.isArray(info.notches),tr('Missing PLT metadata'));
        const id=info?.id??`plot-${pieces.length+1}`;
        const local=points.map(q=>sub(q,info?.position??[0,0]));
        current=piece(id,info?.name??id,[command('M',local[0]),...local.slice(1,-1).map(q=>command('L',q)),command('Z')],0);
        restoreInfo(current,info);
        if(info) {
          current.position=info.position;
          markIndex=0;marks=info.marks.filter(m=>m.kind!=='label');
          for(const m of info.marks)if(m.kind==='label')markings.push({piece:id,kind:'label',text:m.text,points:m.points});
        }
        pieces.push(current);
      } else if(current&&pen>=2&&pen<=5) {
        points=points.map(q=>sub(q,current.position));
        if(pen===2&&closed) {
          const cut=contour(current);
          current.commands=[command('M',points[0]),...points.slice(1,-1).map(q=>command('L',q)),command('Z')];
          current.seams=[];
          markings.push({piece:current.id,kind:'cut',boundary:true,points:[...cut,cut[0]]});
          warnings.add(tr('Cutting and stitching lines differ. Fixed outline retained; allowances are not parametric.'));
        } else if(pen===3) {
          if(points.length===2&&distance(current.grain_start,current.grain_end)===0)
            [current.grain_start,current.grain_end]=points;
          else if(!info)markings.push({piece:current.id,kind:'grain',points});
        } else if(pen===4&&info?.notches[current.notches.length]) {
          const {type,label}=info.notches[current.notches.length];
          check(points.length===({double:5,t:4,v:3})[type],tr('Incomplete PLT notch'));
          const pos=type==='double'?points[2]:type==='t'?points[1]:[points[1][0],points[0][1]];
          current.notches.push({type,label,position:point(pos)});
        } else {
          const kind=marks[markIndex++]?.kind??({2:'stitch',4:'notch',5:'construction'})[pen];
          check(!info||pen===(kind==='notch'?4:5),tr('Incompatible PLT pen and marking type'));
          markings.push({piece:current.id,kind,points});
        }
      } else if(!meta||![6,7].includes(pen))warnings.add(tr('Pen {0} ignored',pen));
    }
    points=[];
  }
  for(const entry of source.split(';')) {
    if(!entry.trim())continue;
    const [,op,raw]=/^([a-z]{2})\s*([-\d,\s+]*)$/i.exec(entry.trim())??[];
    check(['IN','PA','SP','PU','PD'].includes(op?.toUpperCase()),tr('Unsupported HP-GL command: {0}',entry.slice(0,12)));
    check(!raw||/^[+-]?\d+(?:(?:\s*,\s*|\s+)[+-]?\d+)*$/.test(raw),tr('Invalid PLT coordinates'));
    const code=op.toUpperCase(),values=raw?raw.split(/[,\s]+/).map(Number):[];
    if(code==='SP') {finish();check(values.length===1&&Number.isSafeInteger(values[0])&&values[0]>=0,
      tr('Invalid pen selection'));pen=values[0];continue;}
    if(code==='IN'){check(!values.length&&!pieces.length&&!points.length,tr('Unexpected HP-GL reset'));continue;}
    if(code==='PU'){finish();down=false;}
    if(code==='PD')down=true;
    check(values.length%2===0&&values.every(Number.isSafeInteger),tr('Invalid PLT coordinates'));
    for(let i=0;i<values.length;i+=2) {
      if(down&&!points.length)points.push(position);
      position=point(add([values[i]/40,-values[i+1]/40],origin));
      if(down&&distance(points.at(-1),position)>0)points.push(position);
    }
  }
  finish();checkPiece();validatePieces(pieces);validateMarkings(pieces,markings);
  check(!meta||meta.pieces.length===pieces.length,tr('Inconsistent PLT piece count'));
  return {pieces,markings,layers:meta?.layers,garment_name:meta?.name,watermark:meta?.watermark,
    designation:meta?.designation,sourceUnit:tr('40 units/mm'),profile:meta?'HP-GL/2':'HP-GL',warnings:[...warnings]};
}
