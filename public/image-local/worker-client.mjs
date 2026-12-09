// One model and one operation per worker. Termination is real cancellation, not just hiding the result.
export class AIWorkerClient {
  constructor(factory=()=>new Worker(new URL('./inference-worker.mjs',import.meta.url),{type:'module'})){this.factory=factory;this.worker=null;this.pending=null;this.serial=0;}
  request(action,payload={},progress=()=>{}, {transferImage=false}={}){
    if(this.pending)return Promise.reject(Error('Another AI operation is running.'));
    try{if(!this.worker)this.worker=this.factory();}catch(e){return Promise.reject(Error('Background AI is unavailable in this browser: '+e.message));}
    const worker=this.worker,id=++this.serial;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{if(this.pending?.id!==id)return;this.stop('AI operation exceeded its 20-minute safety limit. Try a smaller image or prepare again.');},20*60*1000);
      this.pending={reject,id,timer};
      const finish=()=>{if(this.pending?.id!==id)return false;clearTimeout(timer);this.pending=null;return true;};
      worker.onmessage=({data:m})=>{if(!m||typeof m!=='object'||worker!==this.worker||m.id!==id||this.pending?.id!==id)return;if(m.kind==='progress'){try{progress(typeof m.message==='string'?m.message:String(m.message??'Processing…'));}catch{/* A presentation callback must not interrupt the worker result. */}return;}if(!finish())return;if(m.kind==='result')resolve(m.value);else{this.stop();reject(Error(m.message||'AI worker failed.'));}};
      worker.onerror=e=>{if(worker!==this.worker)return;if(!finish()){this.stop();return;}this.stop();reject(Error(e.message||'AI worker stopped. Retry with Fast quality or a smaller image.'));};
      worker.onmessageerror=()=>{if(worker!==this.worker||!finish())return;this.stop();reject(Error('Cannot read AI worker output.'));};
      try{const data=payload.img?.data;const transfer=transferImage&&action==='infer'&&ArrayBuffer.isView(data)&&data.buffer instanceof ArrayBuffer&&data.byteOffset===0&&data.byteLength===data.buffer.byteLength?[data.buffer]:[];worker.postMessage({id,action,payload},transfer);}catch(e){if(finish()){this.stop();reject(e);}}
    });
  }
  stop(message='AI operation cancelled.'){const p=this.pending;this.pending=null;const w=this.worker;this.worker=null;try{w?.terminate();}catch{/* A failed termination must not strand the pending promise. */}finally{if(p){clearTimeout(p.timer);p.reject(Error(message));}}}
}
// A real elapsed clock; no invented inference percentages.
export function progressPanel(root,cancel){
  const panel=root.querySelector('[data-ai-progress]'),stage=panel.querySelector('[data-ai-stage]'),clock=panel.querySelector('[data-ai-clock]');let timer=null,started=0;
  const tick=()=>{const seconds=Math.floor((Date.now()-started)/1000);clock.textContent=`${Math.floor(seconds/60)}m ${String(seconds%60).padStart(2,'0')}s`;};
  panel.querySelector('button').onclick=cancel;stage.setAttribute?.('role','status');stage.setAttribute?.('aria-live','polite');clock.setAttribute?.('aria-live','off');
  return {start(message){clearInterval(timer);started=Date.now();stage.textContent=message;panel.hidden=false;tick();timer=setInterval(tick,500);},update(message){stage.textContent=message;},end(){clearInterval(timer);timer=null;panel.hidden=true;}};
}

export function constrainedAIDevice({deviceMemory,userAgent=''}={}){return (Number.isFinite(deviceMemory)&&deviceMemory>0&&deviceMemory<=4)||/Android/i.test(userAgent);}
export function aiIdleDelay(device){return constrainedAIDevice(device)?60000:300000;}
// Schedule release at the UI operation boundary, not between individual batch requests.
// Keep the prepared selection and completed results in the caller; only terminate the worker.
export function idleWorkerRelease(client,{delay=5*60*1000,schedule=setTimeout,unschedule=clearTimeout,onRelease=()=>{},isBusy=()=>false}={}){
 let timer=null,generation=0;
 function cancel(){generation++;if(timer!==null)unschedule(timer);timer=null;}
 function release(){if(isBusy()||client.pending||!client.worker)return false;cancel();client.stop();onRelease();return true;}
 function update(){cancel();if(isBusy()||client.pending||!client.worker)return;const token=generation;timer=schedule(()=>{if(token!==generation)return;timer=null;release();},delay);}
 return {update,release,cancel};
}
// All worker fetch paths, including custom model-cache downloaders, use this gate.
// Inference has no permitted fetch requests; model preparation is separate.
// Only anonymous software downloads are allowed. Validate before a weight URL
// is rerouted to the downloader, so rerouting cannot silently discard a body.
export function softwareRequestOptions(input,init){
 const method=String(init?.method??input?.method??'GET').toUpperCase();
 if(method!=='GET'||init?.body!=null||input?.body!=null)throw Error('Only software GET requests are permitted during model preparation.');
 const raw=typeof input==='string'?input:input instanceof URL?input.href:input?.url;
 if(typeof raw==='string'&&/^[a-z][a-z0-9+.-]*:/i.test(raw)){const url=new URL(raw);if(url.username||url.password)throw Error('Software URLs cannot contain credentials.');if(!['http:','https:'].includes(url.protocol))throw Error('Unsupported software URL.');}
 const headers=new Headers(init?.headers??input?.headers);
 if(['authorization','proxy-authorization','cookie','x-admin-session'].some(h=>headers.has(h)))throw Error('Software requests cannot include credentials.');
 return {...init,method:'GET',headers,credentials:'omit',referrerPolicy:'no-referrer',referrer:''};
}
export function imageWorkerFetchGate(fetcher){
 let sealed=true;
 return {allowPreparation(){sealed=false;},seal(){sealed=true;},async fetch(input,init){
  if(sealed)throw Error('Network fetch disabled during image inference. Prepare the model again if runtime files are missing.');
  return fetcher(input,softwareRequestOptions(input,init));
 }};
}
