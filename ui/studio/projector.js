import {tr} from './i18n.js';
import {check} from './library.js';
import {drawing,svgElement} from './exchange.js';
import {button,el,input} from './controls.js';

const calibrationKey='patternstudio.projector.calibration.v1';

export function openProjector(root) {
  check(root.pieces.length>0,tr('No pattern pieces to project.'));
  const saved=Number(localStorage.getItem(calibrationKey));
  const overlay=el('div',null,document.body,'projector-overlay');
  let observer;
  const finish=()=>{
    document.removeEventListener('keydown',escape);
    observer?.disconnect();
    overlay.remove();
  };
  overlay.setAttribute('role','dialog');
  overlay.setAttribute('aria-modal','true');
  overlay.setAttribute('aria-label',tr('Calibrated projector'));
  const toolbar=el('div',null,overlay,'projector-toolbar');
  el('strong',tr('Calibrated projector'),toolbar);
  const measured=input(tr('Measured test line (mm)'),Number.isFinite(saved)&&saved>0?100/saved:100,'number',toolbar);
  measured.min=10;measured.max=500;measured.step='.1';
  const fullscreen=button(tr('Enter full screen'),async()=>{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await overlay.requestFullscreen();
  },toolbar);
  fullscreen.disabled=!overlay.requestFullscreen;
  const updateFullscreen=()=>{fullscreen.textContent=tr(document.fullscreenElement?'Exit full screen':'Enter full screen');};
  document.addEventListener('fullscreenchange',updateFullscreen);
  const close=button(tr('Close projector'),finish,toolbar);
  const stage=el('div',null,overlay,'projector-stage');
  const line=el('div',null,stage,'projector-calibration-line');
  const calibration=svgElement('svg',{viewBox:'0 0 100 20',class:'projector-ruler','aria-label':tr('100 mm calibration line')});
  calibration.append(svgElement('path',{d:'M0 10H100M0 4V16M100 4V16',stroke:'#111827','stroke-width':.5,fill:'none'}));
  line.append(calibration);
  el('span',tr('Measure this line with a physical ruler; enter its actual length above.'),line);
  const pattern=drawing(root.pieces,root.studio.markings);
  pattern.classList.add('projector-pattern');
  stage.append(pattern);
  const box=pattern.viewBox.baseVal;
  const scale=()=>{
    check(Number.isFinite(measured.valueAsNumber)&&measured.valueAsNumber>=10&&measured.valueAsNumber<=500,
      tr('Enter a measured length between 10 and 500 mm.'));
    const factor=100/measured.valueAsNumber;
    localStorage.setItem(calibrationKey,String(factor));
    for(const svg of [calibration,pattern]) {
      const base=svg===calibration?100:box.width;
      const height=svg===calibration?20:box.height;
      svg.setAttribute('width',`${base*factor}mm`);
      svg.setAttribute('height',`${height*factor}mm`);
    }
    return factor;
  };
  measured.oninput=()=>{
    if(!Number.isFinite(measured.valueAsNumber)||measured.valueAsNumber<10||measured.valueAsNumber>500) {
      measured.setCustomValidity(tr('Enter a measured length between 10 and 500 mm.'));
      measured.reportValidity();
      return;
    }
    measured.setCustomValidity('');
    scale();
  };
  scale();
  const escape=e=>{if(e.key==='Escape')finish();};
  overlay.addEventListener('keydown',escape);
  document.addEventListener('keydown',escape);
  close.focus();
  observer=new MutationObserver(()=>{
    if(!overlay.isConnected) {
      document.removeEventListener('keydown',escape);
      document.removeEventListener('fullscreenchange',updateFullscreen);
      observer.disconnect();
    }
  });
  observer.observe(document.body,{childList:true});
}
