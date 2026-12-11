// Outside /sample-tally/ scope; no credentials or participant data are used here.
const status=document.getElementById('status'),back=document.getElementById('back');
let leaving=false,busy=false;const started=Date.now();
function go(){if(leaving)return;leaving=true;location.replace('/sample-tally/index.html');}
back.addEventListener('click',()=>{try{sessionStorage.setItem('lc-tally:update-defer-until',String(Date.now()+300000));}catch{}go();});
async function check(){if(leaving||busy)return;busy=true;try{const reg=await navigator.serviceWorker?.getRegistration('/sample-tally/');if(reg?.active?.state==='activated'&&!reg.waiting&&!reg.installing){go();return;}if(!navigator.onLine){status.textContent='Reconnect to finish the update.';return;}if(Date.now()-started>10000)status.textContent='Close any other Sample Tally tabs or installed app windows. This page will continue automatically.';}catch{status.textContent='Update unavailable. Return and retry online.';}finally{busy=false;}}
setInterval(check,1000);addEventListener('online',check);check();
