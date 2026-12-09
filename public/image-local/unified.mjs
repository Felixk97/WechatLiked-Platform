import {watchRelease} from '../release-notice.mjs';
watchRelease({onlineCheck:true});
import {clearRestoreCache,inspectModelStorage,clearAllModelCaches,pruneExpiredRestoreModels} from './model-cache.mjs';
import './local.mjs?v=77';
import './advanced.mjs?v=77';
const $=id=>document.getElementById(id),pick=$('studio-mode');let previous='portrait';
function select(){const next=pick.value;if(next===previous)return;const advanced=['sam','deblur'].includes(next),wasAdvanced=['sam','deblur'].includes(previous);dispatchEvent(new Event(wasAdvanced?'ai-advanced-deactivate':'ai-local-deactivate'));$('basic-panel').hidden=advanced;$('advanced-panel').hidden=!advanced;const target=$(advanced?'adv-mode':'model');target.value=next;target.dispatchEvent(new Event('change'));previous=next;}
pick.addEventListener('change',select);

const cacheButton=$('clear-restoration-cache');if(cacheButton)cacheButton.onclick=async()=>{if(!confirm('Remove downloaded NAFNet weights? A future preparation will download them again.'))return;cacheButton.disabled=true;try{const removed=await clearRestoreCache();$('model-cache-status').textContent=removed?'Downloaded NAFNet model removed. A currently loaded model is unchanged.':'No stored NAFNet model found.';}catch{$('model-cache-status').textContent='Cache unavailable in this browser.';}finally{cacheButton.disabled=false;}};

const refreshCache=$('model-cache-refresh'),clearAll=$('clear-all-model-cache');
async function showCache(){try{const info=await inspectModelStorage(),mb=n=>(n/1048576).toFixed(1)+' MiB';const list=info.models.map(x=>`${x.name}: ${x.entries} files, ${mb(x.knownBytes)} known${x.unknown?', '+x.unknown+' unknown-size files':''}${x.partial?', '+x.partial+' partial':''}${x.expired?', '+x.expired+' stale':''}`);if(info.usage!==null&&info.quota!==null)list.push(`Site storage estimate: ${mb(info.usage)} / ${mb(info.quota)} (all site data)`);if(info.lowSpace)list.push('Low available storage: large model downloads may not be cached.');$('model-cache-status').textContent=list.join(' · ')||'No recognized AI model caches found.';}catch{$('model-cache-status').textContent='Browser cache unavailable.';}}
if(refreshCache)refreshCache.onclick=showCache;
if(clearAll)clearAll.onclick=async()=>{if(!confirm('Cancel AI work, clear current images and delete recognized AI model downloads? Offline document tools will not be removed.'))return;clearAll.disabled=true;try{dispatchEvent(new Event('ai-local-deactivate'));dispatchEvent(new Event('ai-advanced-deactivate'));await clearAllModelCaches();await showCache();}catch{$('model-cache-status').textContent='Could not clear the cache.';}finally{clearAll.disabled=false;}};

const prune=$('prune-model-cache');if(prune)prune.onclick=async()=>{if(!confirm('Cancel current AI work and remove expired verified model downloads only?'))return;prune.disabled=true;try{dispatchEvent(new Event('ai-local-deactivate'));dispatchEvent(new Event('ai-advanced-deactivate'));const count=await pruneExpiredRestoreModels();await showCache();$('model-cache-status').textContent=`Removed ${count} expired file(s). `+$('model-cache-status').textContent;}catch{$('model-cache-status').textContent='Could not remove expired downloads.';}finally{prune.disabled=false;}};
