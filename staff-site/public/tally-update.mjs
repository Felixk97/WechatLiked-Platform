// V153.1 launcher: refresh registration and retry stalled installs automatically.
// Keep the release gate; never force activation or remove another tab's storage.
const status=document.getElementById('status'),back=document.getElementById('back');
let leaving=false,busy=false,expected=null,started=Date.now(),lastManifest=-Infinity,nextAttempt=-Infinity;
const worker=navigator.serviceWorker,invitation=location.hash;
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
  // A previous registration can become redundant or disappear after install fails.
  // Reacquire it on every check, rather than retaining the first registration forever.
  let reg=await worker.getRegistration('/sample-tally/');
  if(reg){const v=await readWorkerVersion(reg.active);if(v===expected&&!reg.waiting&&!reg.installing){go();return;}}
  if(!reg?.waiting&&!reg?.installing&&Date.now()>=nextAttempt){
   nextAttempt=Date.now()+5000;
   if(reg)await reg.update();else await worker.register('/sample-tally/sw.js',{scope:'/sample-tally/',updateViaCache:'none'});
   reg=await worker.getRegistration('/sample-tally/');
   if(reg){const v=await readWorkerVersion(reg.active);if(v===expected&&!reg.waiting&&!reg.installing){go();return;}}
  }
  status.textContent=Date.now()-started>10000?(reg?.waiting?'Finish and save your work, then close other Sample Tally tabs.':reg?.installing?'Preparing essential software…':'Checking latest software again automatically…'):'Opening Sample Tally…';
 }catch{status.textContent='Connection or software check interrupted. Retrying automatically…';}
 finally{busy=false;}
}
function retry(){started=Date.now();expected=null;nextAttempt=-Infinity;void check();}
back.addEventListener('click',retry);setInterval(check,1500);addEventListener('online',retry);check();
