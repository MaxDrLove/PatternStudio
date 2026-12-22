import {tr} from './i18n.js';
import {check,units,patternDesignation} from './library.js';
import {add,sub,mul,distance,validatePieces,envelope,bounds,edges,edgeLength,atLength,grainMarks,piece,command} from './geometry.js';
import {strokeText} from './plotter.js';
import {evaluatedMarkings} from './exchangeData.js';
export {readDxf} from './dxf.js';

export function pathData(p) {
  return p.commands.map(c=>c.type==='Z'?'Z':c.type+c.p1.join(' ')+
    (c.type==='C'||c.type==='Q'?' '+c.p2.join(' '):'')+(c.type==='C'?' '+c.p3.join(' '):'')).join(' ');
}

const ns='http://www.w3.org/2000/svg';
export function svgElement(tag,attrs={},label='') {
  const el=document.createElementNS(ns,tag);
  for(const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
  el.textContent=label;
  return el;
}

export function pieceGroup(p,cut,markings,selected='',{showNotchDots=true}={}) {
  const group=svgElement('g',{transform:`translate(${p.position.join(' ')})`,'data-layer':p.layer});
  if(cut) group.append(svgElement('polygon',{points:cut.join(' '),fill:'none',
    stroke:'#0284c7','stroke-width':1.5,'stroke-dasharray':'7 5','data-type':'cut'}));
  group.append(svgElement('path',{d:pathData(p),'data-piece':p.id,'data-name':p.name,
    'data-seam':p.seams.map(s=>s.millimeters).join(','),stroke:p.stroke,'stroke-width':p.stroke_width,
    'data-selected':String(p.id===selected),fill:p.id===selected?'#dbeafe':'transparent'}));
  if(markings) {
    const marks=markings.filter(m=>m.piece===p.id);
    marks.push(...grainMarks(p));
    for(const m of marks) {
      if(m.kind==='label') {
        const [[x,y],tip]=m.points;
        group.append(svgElement('text',{x,y,'font-size':distance([x,y],tip),'data-type':'label'},m.text));
      } else group.append(svgElement('polyline',{points:m.points.join(' '),'data-type':m.kind,
        fill:'none',stroke:m.kind==='grain'?'#047857':m.kind==='notch'?'#e11d48':'#9333ea',
        'stroke-width':1.8,'stroke-dasharray':m.kind==='fold'?'9 3 1 3':
          ['grain','drill','notch','cut'].includes(m.kind)?'none':'9 4'}));
    }
    if(showNotchDots)for(const n of p.notches) group.append(svgElement('circle',{cx:n.position[0],cy:n.position[1],
      r:4,fill:'#e11d48','data-type':n.type,'data-label':n.label}));
  }
  return group;
}

export function drawing(pieces,markings=[],selected='') {
  const svg=svgElement('svg');
  if(!pieces.length) return svg;
  const extent=[];
  for(const p of pieces) {
    const marks=markings.filter(m=>m.piece===p.id);
    const boundary=marks.find(m=>m.boundary);
    const cut=boundary?.points.slice(0,-1)??(p.seams.length?envelope(p):null);
    for(const pt of cut??edges(p).flat())extent.push(add(pt,p.position));
    svg.append(pieceGroup(p,cut,marks.filter(m=>!m.boundary),selected));
  }
  const b=bounds(extent),w=b.w+60,h=b.h+80;
  svg.setAttribute('viewBox',`${b.x-30} ${b.y-50} ${w} ${h}`);
  svg.setAttribute('width',`${w}mm`);svg.setAttribute('height',`${h}mm`);
  return svg;
}

// This screen-only layer uses CSS pixels for arrows and text, not the drawing's millimetres.
export function drawMeasurements(svg,pieces,selected,display,unit) {
  svg.querySelector('.measurements')?.remove();
  const rows=[];
  if(!display.visible || !pieces.length) return rows;
  const {a:scale,e,f}=svg.getCTM();
  if(!scale) return rows;
  const layer=svgElement('g',{class:'measurements','pointer-events':'none',
    transform:`translate(${-e/scale} ${-f/scale}) scale(${1/scale})`});
  const defs=svgElement('defs'),labels=svgElement('g'),occupied=[];
  const inks={normal:'#036987',selected:'#1d4ed8'};
  for(const [key,ink] of Object.entries(inks)) {
    const marker=svgElement('marker',{id:`arrow-${key}`,orient:'auto-start-reverse',
      markerUnits:'userSpaceOnUse',refX:7,refY:4,markerWidth:9,markerHeight:8});
    marker.append(svgElement('polyline',{points:'1.5,1.2 7,4 1.5,6.8',fill:'none',stroke:ink,'stroke-width':1.6}));
    defs.append(marker);
  }
  layer.append(defs);
  const pen=document.createElement('canvas').getContext('2d');
  pen.font='600 12px "Segoe UI",sans-serif';
  const width=text=>pen.measureText(text).width+6;
  const value=mm=>+(mm/10/units[unit]).toFixed(2);
  const format=mm=>`${value(mm)} ${unit==='in'?tr('in'):unit}`;
  const place=([x,y],[u,v],lines,ink)=>{
    const w=Math.max(...lines.map(width)),h=lines.length*16+2;
    const dx=(Math.abs(u)*w+Math.abs(v)*h)/2,dy=(Math.abs(v)*w+Math.abs(u)*h)/2;
    if(x-dx<0 || y-dy<0 || x+dx>svg.clientWidth || y+dy>svg.clientHeight ||
      occupied.some(b=>Math.abs(x-b.x)<dx+b.dx+2 && Math.abs(y-b.y)<dy+b.dy+2)) return false;
    occupied.push({x,y,dx,dy});
    const angle=Math.atan2(v,u)*180/Math.PI;
    const rotation=angle>=90?angle-180:angle< -90?angle+180:angle;
    const label=svgElement('g',{transform:`translate(${x} ${y}) rotate(${rotation})`,fill:ink});
    label.append(svgElement('rect',{x:-w/2,y:-h/2,width:w,height:h,rx:3,fill:'white'}));
    lines.forEach((text,i)=>label.append(svgElement('text',{y:(i-(lines.length-1)/2)*16,
      'text-anchor':'middle','dominant-baseline':'central'},text)));
    labels.append(label);
    return true;
  };
  const ordered=pieces.filter(p=>p.id===selected);
  if(!display.selected_only) ordered.push(...pieces.filter(p=>p.id!==selected));
  for(const p of ordered) {
    const active=p.id===selected,key=active?'selected':'normal',ink=inks[key];
    const screen=pt=>add(mul(add(pt,p.position),scale),[e,f]);
    const paths=edges(p,.005),lengths=paths.map(edgeLength),b=bounds(paths.flat());
    const center=screen([b.x+b.w/2,b.y+b.h/2]);
    const summary=[];
    if(display.dimensions) summary.push(`${value(b.w)} × ${format(b.h)}`);
    if(display.perimeter) summary.push('P '+format(lengths.reduce((a,b)=>a+b,0)));
    if(summary.length) place(center,[1,0],summary,'#1e293b');
    if(!display.edges && !display.allowances) continue;
    for(const [i,pts] of paths.entries()) {
      const mm=lengths[i],span=mm*scale;
      if(!mm) continue;
      const parts=[];
      if(display.edges) parts.push(format(mm));
      if(display.allowances && p.seams[i]) parts.push('M '+format(p.seams[i].millimeters));
      if(!parts.length) continue;
      const text=parts.join(' · ');
      if(active) rows.push([i+1,text]);
      if(span<14 || (!active && span<40)) continue;
      const [mid,axis]=atLength(pts,mm/2),anchor=screen(mid);
      const a=screen(pts[0]),b=screen(pts.at(-1)),chord=distance(a,b);
      const [dx,dy]=chord?mul(sub(b,a),1/chord):axis;
      const normal=[-dy,dx],toward=sub(center,anchor);
      const side=normal[0]*toward[0]+normal[1]*toward[1]<0?-1:1;
      const gap=span<width(text)+16?13:0;
      for(const sign of active?[-1,1]:[1,-1]) {
        const n=mul(normal,side*sign);
        if(!place(add(anchor,mul(n,14+gap)),axis,[text],ink)) continue;
        if(display.edges) {
          const offset=mul(n,14),arrow=`url(#arrow-${key})`;
          const group=svgElement('g',{'data-segment':i+1,'data-owner':p.id,stroke:ink,fill:'none'});
          for(const pt of [a,b]) {
            const [x1,y1]=add(pt,mul(n,2)),[x2,y2]=add(pt,mul(n,17));
            group.append(svgElement('line',{x1,y1,x2,y2,opacity:.6}));
          }
          group.append(svgElement('polyline',{points:pts.map(pt=>add(screen(pt),offset)).join(' '),
            'stroke-width':1.1,'marker-start':arrow,'marker-end':arrow}));
          layer.append(group);
        }
        break;
      }
    }
  }
  layer.append(labels);svg.append(layer);
  return rows;
}

const inkscape='http://www.inkscape.org/namespaces/inkscape';
function layer(node,id,title) {
  node.id=id;
  node.setAttributeNS(inkscape,'inkscape:label',title);
  node.setAttributeNS(inkscape,'inkscape:groupmode','layer');
}

export function exportSvg(project,{projection=false,grades=[],strokeLabels=false}={}) {
  const svg=drawing(project.pieces,project.studio.markings);
  const {pieces,layers,annotations,garment_name}=project;
  const s=project.studio;
  const designation=patternDesignation(s);
  const nameLayers=(parent,items,prefix,size)=>{
    [...parent.children].forEach((g,i)=>{
      const p=items[i];
      layer(g,`${prefix}-${i+1}`,`${p.name} · ${p.id}`);
      if(strokeLabels) {
        const box=bounds(edges(p).flat());
        const lettering=(text,x,y,h)=>{
          for(const points of strokeText(text,x,y,h))
            g.append(svgElement('polyline',{points:points.join(' '),'data-type':'lettering',stroke:'#111827','stroke-width':.35,fill:'none'}));
        };
        for(const node of g.querySelectorAll('text[data-type="label"]')) {
          lettering(node.textContent,+node.getAttribute('x'),+node.getAttribute('y'),+node.getAttribute('font-size'));
          node.remove();
        }
        const caption=[p.name,size].filter(Boolean).join(' / ');
        lettering(caption,box.x+5,box.y+box.h/2,Math.min(6,box.w/(caption.length+2)));
      }
    });
  };
  if(grades.length) {
    svg.replaceChildren();
    const points=[];
    grades.forEach((row,i)=>{
      const group=svgElement('g',{'data-size':row.label});
      layer(group,`size-${i+1}`,row.label);
      const temp=drawing(row.pieces,row.markings);
      const [x,y,w,h]=temp.getAttribute('viewBox').split(' ').map(Number);
      points.push([x,y],[x+w,y+h]);
      group.append(...temp.children);
      nameLayers(group,row.pieces,`size-${i+1}-piece`,row.label);svg.append(group);
    });
    const box=bounds(points);
    svg.setAttribute('viewBox',[box.x,box.y,box.w,box.h].join(' '));
    svg.setAttribute('width',`${box.w}mm`);svg.setAttribute('height',`${box.h}mm`);
  } else nameLayers(svg,pieces,'piece',designation?.label);
  const [x,y,w,h]=svg.getAttribute('viewBox').split(' ').map(Number);
  if(s.watermark)svg.append(svgElement('text',{x:x+w/2,y:y+h/2,'text-anchor':'middle',
    'font-size':Math.min(40,w/s.watermark.length),fill:'#94a3b8',opacity:.5},s.watermark));
  if(projection) {
    for(const path of svg.querySelectorAll('[stroke]')){
      path.setAttribute('stroke','black');path.setAttribute('stroke-width','2');
    }
    const grid=svgElement('g',{'data-grid-mm':50});
    layer(grid,'calibration',tr('Calibration grid · 50 mm'));
    check(w+h<1e5,tr('Layout too large for the grid'));
    const lines=[];
    for(let i=x;i<x+w;i+=50)lines.push(`M${i} ${y}v${h}`);
    for(let j=y;j<y+h;j+=50)lines.push(`M${x} ${j}h${w}`);
    grid.append(svgElement('path',{d:lines.join(' '),stroke:'#64748b',fill:'none','stroke-width':.4}));
    svg.prepend(grid);
  }
  svg.prepend(svgElement('metadata',{id:'patternstudio'},JSON.stringify({
    schema:1,pieces,layers,annotations,garment_name,markings:evaluatedMarkings(s.markings),seams:s.seams,watermark:s.watermark,designation,
    sizes:grades.map(({label,pieces,markings,designation})=>({label,pieces,markings:evaluatedMarkings(markings),designation}))
  })));
  return new XMLSerializer().serializeToString(svg);
}

export function importSvg(source) {
  check(!/<!DOCTYPE/i.test(source),tr('DTD is not supported'));
  const doc=new DOMParser().parseFromString(source,'image/svg+xml');
  check(!doc.querySelector('parsererror'),tr('Invalid SVG'));
  const meta=doc.querySelector('metadata#patternstudio');
  if(meta) {
    const data=JSON.parse(meta.textContent);
    check(data.schema===1,tr('Unknown SVG version'));
    validatePieces(data.pieces);
    return data;
  }
  const sourceRoot=doc.documentElement;
  check(sourceRoot.localName==='svg',tr('Invalid SVG root'));
  const viewBox=(sourceRoot.getAttribute('viewBox')??'').trim().split(/[ ,]+/).map(Number);
  check(viewBox.length===4&&viewBox.every(Number.isFinite)&&viewBox[2]>0&&viewBox[3]>0,
    tr('Generic SVG import requires a positive viewBox.'));
  const mm=value=>{
    const match=/^\s*([\d.]+)\s*(mm|cm|in|pt|pc|px)?\s*$/i.exec(value??'');
    if(!match)return null;
    const amount=Number(match[1]),factor={mm:1,cm:10,in:25.4,pt:25.4/72,pc:25.4/6,px:25.4/96}[match[2]?.toLowerCase()??'px'];
    return Number.isFinite(amount)&&amount>0?amount*factor:null;
  };
  const width=mm(sourceRoot.getAttribute('width')),height=mm(sourceRoot.getAttribute('height'));
  const scaleX=(width??viewBox[2]*25.4/96)/viewBox[2];
  const scaleY=(height??viewBox[3]*25.4/96)/viewBox[3];
  const svg=doc.importNode(sourceRoot,true);
  const allowedShapes=new Set(['path','rect','circle','ellipse','polygon']);
  const safeAttributes=new Set(['viewBox','preserveAspectRatio','transform','d','id','data-name','x','y','width','height',
    'cx','cy','r','rx','ry','points']);
  for(const node of [...svg.querySelectorAll('*')].reverse()) {
    if(node.localName==='g') {
      for(const attr of [...node.attributes])if(attr.name!=='transform')node.removeAttribute(attr.name);
    } else if(!allowedShapes.has(node.localName))node.remove();
    else for(const attr of [...node.attributes])if(!safeAttributes.has(attr.name))node.removeAttribute(attr.name);
  }
  for(const attr of [...svg.attributes])if(!safeAttributes.has(attr.name))svg.removeAttribute(attr.name);
  svg.setAttribute('viewBox',viewBox.join(' '));
  svg.setAttribute('width','1200');svg.setAttribute('height','1200');
  svg.setAttribute('preserveAspectRatio','none');
  Object.assign(svg.style,{position:'fixed',left:'-2000px',top:'0',visibility:'hidden',pointerEvents:'none'});
  document.body.append(svg);
  try {
    const rootMatrix=svg.getScreenCTM();
    check(rootMatrix,tr('SVG coordinate system is unavailable.'));
    const rootInverse=rootMatrix.inverse();
    const shapes=[...svg.querySelectorAll('path,rect,circle,ellipse,polygon')];
    check(shapes.length>0&&shapes.length<=100,tr('Generic SVG import requires 1–100 closed shapes.'));
    const pieces=[],warnings=[];
    let remaining=20000,open=0;
    for(const [index,shape] of shapes.entries()) {
      const path=shape.getAttribute('d')??'';
      if(shape.localName==='path'&&(!/[zZ]\s*$/.test(path)||(path.match(/[mM]/g)??[]).length!==1)) {
        open++;continue;
      }
      const length=shape.getTotalLength();
      check(Number.isFinite(length)&&length>0,tr('SVG contains an invalid shape.'));
      const steps=Math.min(400,Math.max(8,Math.ceil(length/3)));
      check(steps+1<=remaining,tr('SVG contains too many path points.'));
      remaining-=steps+1;
      const matrix=shape.getScreenCTM();
      check(matrix,tr('SVG shape transform is unavailable.'));
      const points=[];
      for(let i=0;i<=steps;i++) {
        const local=shape.getPointAtLength(length*i/steps);
        const rootPoint=new DOMPoint(local.x,local.y).matrixTransform(matrix).matrixTransform(rootInverse);
        const point=[(rootPoint.x-viewBox[0])*scaleX,(rootPoint.y-viewBox[1])*scaleY];
        check(point.every(Number.isFinite)&&point.every(value=>Math.abs(value)<1e7),
          tr('SVG shape exceeds supported dimensions.'));
        if(!points.length||distance(points.at(-1),point)>.05)points.push(point);
      }
      if(points.length>1&&distance(points[0],points.at(-1))<.05)points.pop();
      check(points.length>=3,tr('SVG closed outline has too few points.'));
      const name=shape.getAttribute('data-name')||shape.getAttribute('id')||tr('Piece {0}',index+1);
      const commands=[command('M',points[0]),...points.slice(1).map(point=>command('L',point)),command('Z')];
      pieces.push(piece(`svg-${index+1}`,name,commands,0));
    }
    check(pieces.length>0,tr('Generic SVG import found no closed outlines.'));
    if(open)warnings.push(tr('{0} open or compound path(s) were skipped; only single closed outlines become pieces.',open));
    if(width===null||height===null)warnings.push(tr('SVG physical dimensions were not fully specified; CSS pixels were converted at 96 dpi.'));
    validatePieces(pieces);
    return {profile:'Generic SVG · editable outlines',sourceUnit:'SVG units',pieces,layers:[{id:'fabric',
      name:tr('Fabric'),visible:true,color:'#1e293b'}],annotations:[],markings:[],seams:[],sizes:[],warnings,
      garment_name:sourceRoot.getAttribute('aria-label')||tr('Imported SVG pattern')};
  } finally {
    svg.remove();
  }
}
