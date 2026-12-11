export const RELEASE=151;
export function watchRelease({root=document,worker=navigator.serviceWorker,onlineCheck=false,fetcher=fetch,network=navigator,events=globalThis,clock=Date.now,timeoutMs=10000}={}){
 let shown=false,lastSuccess=null,lastAttempt=null,pending=false;
 const notify=()=>{if(shown)return;const target=root.querySelector('main, header, body');if(!target)return;shown=true;const el=root.createElement('p');el.id='lc-release-notice';el.setAttribute('role','status');el.textContent='LifeCare software update available. Finish and save your work, then close all LifeCare tabs and reopen the platform. Offline tools may need preparation again.';target.prepend(el);};
 if(worker){worker.getRegistration('/').then(reg=>{if(!reg)return;if(reg.waiting&&worker.controller)notify();reg.addEventListener('updatefound',()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed'&&worker.controller)notify()});});}).catch(()=>{});}
 async function check(){
  const now=clock();if(!onlineCheck||shown||pending||!network.onLine||root.hidden||(lastSuccess!==null&&now-lastSuccess<300000)||(lastAttempt!==null&&now-lastAttempt<15000))return;
  pending=true;lastAttempt=now;
  const controller=new AbortController();let timer;
  try{const version=await Promise.race([
   (async()=>{const r=await fetcher('/release.json',{cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});return r.ok?(await r.json()).version:null;})(),
   new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('Release check timed out'));},timeoutMs);})
  ]);if(!Number.isSafeInteger(version)||version<1)return;lastSuccess=clock();if(version>RELEASE)notify();}catch{}finally{clearTimeout(timer);pending=false;}
 }
 if(onlineCheck){check();root.addEventListener('visibilitychange',check);events.addEventListener('online',check);events.addEventListener('pageshow',check);if(typeof events.setInterval==='function')events.setInterval(check,300000);}
 return notify;
}
