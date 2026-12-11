// Check at launch, on return online, on foreground, and every 5 minutes.
// No skipWaiting: an out-of-scope holding page allows the old worker to retire naturally.
export function watchTallyUpdate({safe,save,worker=navigator.serviceWorker,root=document,network=navigator,events=window,nav=location,clock=Date.now,timers=globalThis,storage=globalThis.sessionStorage}={}){
 // A network-only session is outside the old tally worker's scope. Prepare offline
 // software in the background, but never navigate or reload this session.
 if(nav.pathname==='/tally-live.html'){
  const notice=root.createElement('p');notice.id='tallyUpdate';notice.setAttribute('role','status');
  notice.textContent='Online session. Offline software will be available after reopening Sample Tally once preparation completes.';
  root.querySelector('header')?.after(notice);
  worker.register('/sample-tally/sw.js',{scope:'/sample-tally/',updateViaCache:'none'}).catch(()=>{});
  return;
 }
 let reg,checking=false,last=-Infinity,leaving=false,notice,hadController=!!worker.controller,activated=false;
 const render=()=>{if(!reg?.waiting&&!activated)return;if(!notice){notice=root.createElement('p');notice.id='tallyUpdate';notice.setAttribute('role','status');root.querySelector('header').after(notice);}notice.textContent='Update ready. Finish work and sign out; the software updates automatically when safe.';};
 async function apply(){render();let deferred=false;try{deferred=Number(storage?.getItem("lc-tally:update-defer-until")||0)>clock();}catch{}if(deferred||leaving||(!reg?.waiting&&!activated)||!network.onLine||!safe())return;leaving=true;try{await save();if(!network.onLine||!safe())return;if(activated&&!reg?.waiting)nav.reload();else nav.replace('/tally-update.html');}catch{if(notice)notice.textContent='Update deferred: local work could not be saved.';}finally{leaving=false;}}
 async function check(){if(!reg||checking||!network.onLine)return;if(root.hidden){if(reg.waiting)await apply();return;}const now=clock();if(now-last<300000){await apply();return;}checking=true;last=now;try{await reg.update();}catch{}finally{checking=false;}await apply();}
 worker.addEventListener('controllerchange',()=>{if(!hadController){hadController=true;return;}activated=true;void apply();});
 worker.register('/sample-tally/sw.js',{scope:'/sample-tally/',updateViaCache:'none'}).then(r=>{reg=r;r.addEventListener('updatefound',()=>{r.installing?.addEventListener('statechange',()=>{void apply();});});void check();}).catch(()=>{});
 root.addEventListener('visibilitychange',()=>{void check();});events.addEventListener('pageshow',()=>{void check();});events.addEventListener('online',()=>{last=-Infinity;void check();});
 timers.setInterval(()=>{void check();},15000);
}
