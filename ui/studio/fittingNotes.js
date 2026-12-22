import {tr} from './i18n.js';
import {check,number,unique} from './library.js';

export function fittingNotes(studio,pieceId) {
  return (studio.tech?.fittingNotes??[]).filter(item=>item.pieceId===pieceId);
}

export function addFittingNote(studio,pieceId,{iteration,adjustment,note},pieces) {
  const piece=pieces.find(item=>item.id===pieceId);
  check(piece,tr('Select a garment piece'));
  number(iteration,tr('Toile iteration'),1,1000);
  check(Number.isInteger(iteration),tr('Toile iteration must be a whole number'));
  check(typeof adjustment==='string'&&adjustment.length<=120&&
    typeof note==='string'&&note.length<=1000&&(adjustment.trim()||note.trim()),tr('Enter an adjustment or fitting note'));
  const records=studio.tech?.fittingNotes??[];
  check(records.length<200,tr('Maximum of 200 fitting notes'));
  studio.tech??={};
  studio.tech.fittingNotes??=[];
  const record={id:crypto.randomUUID(),pieceId,pieceName:piece.name,iteration,
    adjustment:adjustment.trim(),note:note.trim(),at:new Date().toISOString()};
  studio.tech.fittingNotes.push(record);
  return record;
}

export function removeFittingNote(studio,id) {
  const records=studio.tech?.fittingNotes??[];
  const index=records.findIndex(item=>item.id===id);
  check(index>=0,tr('Fitting note not found'));
  records.splice(index,1);
}

export function validateFittingNotes(records=[]) {
  check(Array.isArray(records)&&records.length<=200,tr('Invalid fitting notes'));
  unique(records,'id');
  for(const item of records) {
    check(typeof item.pieceId==='string'&&typeof item.pieceName==='string'&&item.pieceName.length>0&&
      Number.isInteger(item.iteration)&&item.iteration>=1&&item.iteration<=1000&&
      typeof item.adjustment==='string'&&item.adjustment.length<=120&&
      typeof item.note==='string'&&item.note.length<=1000&&(item.adjustment.trim()||item.note.trim())&&
      Number.isFinite(Date.parse(item.at)),tr('Invalid fitting note'));
  }
}
