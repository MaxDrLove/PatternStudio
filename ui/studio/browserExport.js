import {exportSvg} from './exchange.js';
import {printPlan,renderSheets} from './printing.js';

globalThis.renderPattern=({doc,format,options})=>{
  if(format==='svg')return exportSvg(doc,options);
  const sheets=document.querySelector('.print-sheets');
  sheets.replaceChildren();
  const plan=printPlan(doc,options);
  renderSheets(plan,sheets,document.getElementById('paper'));
  return plan.sheets.length;
};
