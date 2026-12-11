// V153.3: scope-aware launcher; first online visit does not wait for offline preparation.
// Preserve the release gate for existing tally workers and never clear saved data.
const status=document.getElementById('status'),back=document.getElementById('back');
let leaving=false,busy=false,expected=null,started=Date.now(),lastManifest=-Infinity,nextAttempt=-Infinity;
const worker=navigator.serviceWorker,invitation=location.hash;
const scope=new URL('/sample-tally/',location.origin).href;
async function tallyRegistration(){const reg=await worker.getRegistration('/sample-tally/');return reg?.scope===scope?reg:null;}
function go(){if(leaving)return;leaving=true;location.replace('/sample-tally/index.html'+invitation);}
function readWorkerVersion(active){return new Promise(resolve=>{if(!active||active.state!=='activated')return resolve(null);const ch=new MessageChannel();const finish=v=>{clearTimeout(timer);ch.port1.close();resolve(v);};const timer=setTimeout(()=>finish(null),2000);ch.port1.onmessage=e=>finish(e.data?.version);try{active.postMessage({type:'TALLY_RELEASE'},[ch.port2]);}catch{finish(null);}});}
async function readRelease(){const r=await fetch('/release.json',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Cannot verify the deployed version.');const release=await r.json();if(!Number.isSafeInteger(release.version)||release.version<153)throw Error('The latest deployment is not ready.');expected=release.version;lastManifest=Date.now();}
async function check(){
 if(leaving||busy)return;
 if(!navigator.onLine){status.textContent='Reconnect to continue. Opening will resume automatically.';return;}
 busy=true;
 try{
  if(expected===null||Date.now()-lastManifest>=15000)await readRelease();
  if(!worker){go();return;}
  let reg=await tallyRegistration();
  // With no tally worker serving or installing software, navigation is network-first.
  // The tally page registers its own worker in the background. The root worker is not a tally cache.
  if(!reg||(!reg.active&&!reg.waiting&&!reg.installing)){go();return;}
  const v=await readWorkerVersion(reg.active);if(v===expected&&!reg.waiting&&!reg.installing){go();return;}
  if(!reg.waiting&&!reg.installing&&Date.now()>=nextAttempt){
   nextAttempt=Date.now()+5000;await reg.update();reg=await tallyRegistration();
   if(!reg||(!reg.active&&!reg.waiting&&!reg.installing)){go();return;}
   const updated=await readWorkerVersion(reg.active);if(updated===expected&&!reg.waiting&&!reg.installing){go();return;}
  }
  status.textContent=Date.now()-started>10000?(reg.waiting?'Finish and save your work, then close other Sample Tally tabs.':reg.installing?'Preparing essential software…':'Checking latest software again automatically…'):'Opening Sample Tally…';
 }catch{status.textContent='Connection or software check interrupted. Retrying automatically…';}
 finally{busy=false;}
}
function retry(){started=Date.now();expected=null;nextAttempt=-Infinity;void check();}
back.addEventListener('click',retry);setInterval(check,1500);addEventListener('online',retry);check();
