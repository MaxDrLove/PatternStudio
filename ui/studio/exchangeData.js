import {tr} from './i18n.js';
import {check,text,unique,patternDesignation} from './library.js';
import {point} from './geometry.js';

// An evaluated pattern has no script environment in which to resolve a notch formula.
export const evaluatedMarkings=marks=>marks.map(({spec,...mark})=>mark);

// Only production metadata is exchanged. Coordinates come from the CAD entities,
// except for plotter lettering, which is converted to anonymous pen strokes.
export function productionInfo(doc,{plotter=false,labels=true}={}) {
  const s=doc.studio;
  const designation=patternDesignation(s);
  return {name:doc.garment_name,designation,watermark:s.watermark,layers:doc.layers,
    pieces:doc.pieces.map(p=>({
      id:p.id,name:p.name,layer:p.layer,role:p.role,stroke:p.stroke,stroke_width:p.stroke_width,fill:p.fill,grain_ways:p.grain_ways,
      cut_instruction:p.cut_instruction,position:plotter?p.position:undefined,
      notches:p.notches.map(({type,label})=>({type,label})),
      marks:s.markings.filter(m=>m.piece===p.id&&!m.boundary&&(labels||m.kind!=='label')).map(m=>({
        kind:m.kind,text:m.text,points:plotter&&m.kind==='label'?m.points:undefined
      }))
    }))};
}

export function encodedChunks(info) {
  return encodeURIComponent(JSON.stringify(info)).match(/.{1,200}/g);
}

export function decodeInfo(chunks) {
  const info=JSON.parse(decodeURIComponent(chunks.join('')));
  check(Array.isArray(info?.pieces),tr('Invalid production metadata'));
  unique(info.pieces,'id');
  if(info.layers) {
    unique(info.layers,'id');
    for(const layer of info.layers) {
      text(layer.name,tr('Layer name'));
      check(typeof layer.visible==='boolean'&&/^#[\da-f]{6}$/i.test(layer.color),tr('Invalid production layer'));
    }
  }
  if(info.watermark!==undefined)check(typeof info.watermark==='string'&&info.watermark.length<=100,tr('Invalid watermark'));
  for(const p of info.pieces) {
    text(p.name,tr('Piece name'));text(p.layer,tr('Layer'));
    for(const key of ['role','fill','cut_instruction'])if(p[key]!==undefined)
      check(typeof p[key]==='string',tr('Invalid piece metadata: {0}',key));
    if(p.position)point(p.position);
    check(Array.isArray(p.notches??[])&&Array.isArray(p.marks??[]),tr('Invalid list of markings'));
    for(const n of p.notches??[])check(['t','double','v'].includes(n.type)&&typeof n.label==='string',tr('Invalid notch'));
    for(const m of p.marks??[]) {
      text(m.kind,tr('Reference'));
      if(m.kind==='label') {
        text(m.text,tr('Label'));
        if(m.points) {
          check(m.points.length===2,tr('Invalid plotter label'));
          m.points.forEach(point);
        }
      }
    }
  }
  return info;
}

export function restoreInfo(piece,info) {
  for(const key of ['role','layer','grain_ways','stroke','stroke_width','fill','cut_instruction'])
    if(info?.[key]!==undefined)piece[key]=info[key];
}
