export function workerTask(worker,data,onProgress) {
  let settled=false,rejectTask;
  function finish(callback,value) {
    if(settled)return;
    settled=true;
    worker.terminate();
    callback(value);
  }
  const promise=new Promise((resolve,reject)=>{
    rejectTask=reject;
    worker.onmessage=({data})=>{
      if(data.progress){onProgress?.(data.progress);return;}
      if(typeof data.error==='string')finish(reject,new Error(data.error));
      else finish(resolve,data.result);
    };
    worker.onerror=event=>{
      event.preventDefault();
      finish(reject,new Error(event.message));
    };
    worker.onmessageerror=()=>finish(reject,new Error('Could not read the worker response.'));
    try {worker.postMessage(data);}
    catch(error) {finish(reject,error);}
  });
  return {promise,cancel(){finish(rejectTask,new DOMException('Cancelled','AbortError'));}};
}
