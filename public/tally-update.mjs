// V156.3: silent, bounded startup. Current cached software or a fresh online session.
const status=document.getElementById('status'),back=document.getElementById('back');
const worker=navigator.serviceWorker,invitation=location.hash;
const scope=new URL('/sample-tally/',location.origin).href;
let leaving=false,busy=false;
function go(live=false){if(leaving)return;leaving=true;location.replace((live?'/tally-live.html':'/sample-tally/index.html')+invitation);}
function readWorkerVersion(active){return new Promise(resolve=>{if(!active||active.state!=='activated')return resolve(null);const ch=new MessageChannel();const finish=v=>{clearTimeout(timer);ch.port1.close();resolve(v);};const timer=setTimeout(()=>finish(null),600);ch.port1.onmessage=e=>finish(e.data);try{active.postMessage({type:'TALLY_RELEASE'},[ch.port2]);}catch{finish(null);}});}
async function readRelease(){const r=await fetch('/release.json',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(2500)});if(!r.ok)throw Error('Cannot verify deployed software');const release=await r.json();if(!Number.isSafeInteger(release.version)||release.version<153)throw Error('The latest deployment is not ready.');return release;}
async function check(){
 if(leaving||busy)return;
 if(!navigator.onLine){status.textContent='You are offline. Opening will resume when connected.';back.hidden=false;return;}
 busy=true;back.hidden=true;status.textContent='Opening Sample Tally…';
 try{
  // Network entry is itself current software; only cached entry needs a version check.
  if(!worker){go(true);return;}
  let reg;try{reg=await worker.getRegistration('/sample-tally/');}catch{go(true);return;}
  if(!reg||reg.scope!==scope||(!reg.active&&!reg.waiting&&!reg.installing)){go();return;}
  if(reg.waiting||reg.installing){go(true);return;}
  const [release,active]=await Promise.all([readRelease().catch(()=>null),readWorkerVersion(reg.active)]);
  go(!release||!active||active.version!==release.version||active.revision!==release.revision||!!reg.waiting||!!reg.installing);
 }catch{go(true);}
 finally{busy=false;}
}
back.addEventListener('click',check);addEventListener('online',check);setInterval(check,2500);check();
