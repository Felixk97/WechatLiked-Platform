// V156.2: use the current network application when a scoped worker cannot safely serve it.
// The live route is outside the tally worker's scope. Never unregister, clear storage or force activation.
const status=document.getElementById('status'),back=document.getElementById('back');
const worker=navigator.serviceWorker,invitation=location.hash;
const scope=new URL('/sample-tally/',location.origin).href;
let leaving=false,busy=false;
function go(live=false){if(leaving)return;leaving=true;status.textContent=live?'Opening current online software…':'Opening Sample Tally…';location.replace((live?'/tally-live.html':'/sample-tally/index.html')+invitation);}
function readWorkerVersion(active){return new Promise(resolve=>{if(!active||active.state!=='activated')return resolve(null);const ch=new MessageChannel();const finish=v=>{clearTimeout(timer);ch.port1.close();resolve(v);};const timer=setTimeout(()=>finish(null),1500);ch.port1.onmessage=e=>finish(e.data?.version);try{active.postMessage({type:'TALLY_RELEASE'},[ch.port2]);}catch{finish(null);}});}
async function readRelease(){const r=await fetch('/release.json',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Cannot verify the deployed version.');const release=await r.json();if(!Number.isSafeInteger(release.version)||release.version<153)throw Error('The latest deployment is not ready.');return release.version;}
async function check(){
 if(leaving||busy)return;
 if(!navigator.onLine){status.textContent='Reconnect to continue. Opening will resume automatically.';return;}
 busy=true;
 try{
  const expected=await readRelease();
  if(!worker){go();return;}
  try{
   const reg=await worker.getRegistration('/sample-tally/');
   if(!reg||reg.scope!==scope||(!reg.active&&!reg.waiting&&!reg.installing)){go();return;}
   // A waiting or installing worker never gates a new online session.
   if(reg.waiting||reg.installing){go(true);return;}
   const v=await readWorkerVersion(reg.active);
   // Recheck the lifecycle in case a replacement appeared during the version request.
   go(v!==expected||!!reg.waiting||!!reg.installing);
  }catch{go(true);}
 }catch{status.textContent='Connection or software check interrupted. Retrying automatically…';}
 finally{busy=false;}
}
back.addEventListener('click',check);setInterval(check,2500);addEventListener('online',check);check();
