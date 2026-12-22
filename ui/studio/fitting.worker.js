import {solveFit} from './fitting.js';
import {setLocale} from './i18n.js';

self.addEventListener('message',({data})=>{
  try {
    setLocale(data.locale);
    const result=solveFit(data.model,data.pieces,data.seams,data.fabric,data.settings);
    self.postMessage({result},result.panels.map(panel=>panel.position.buffer));
  } catch(error) {
    self.postMessage({error:error instanceof Error?error.message:String(error)});
  }
});
