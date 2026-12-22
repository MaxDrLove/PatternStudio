import {nest} from './cutting.js';
import {gradedRows} from './grading.js';
import {setLocale} from './i18n.js';

self.addEventListener('message',({data})=>{
  try {
    setLocale(data.locale);
    const result=data.grade?gradedRows(data.grade):
      nest(data.batch,data.fabric,{...data.options,onProgress:progress=>self.postMessage({progress})});
    self.postMessage({result});
  } catch(error) {
    self.postMessage({error:error instanceof Error?error.message:String(error)});
  }
});
