import {createHash} from "node:crypto";
export const DEFAULT_SETTINGS = Object.freeze({ theme: 'light', layout: 'grid', cards: 'normal', wallpaper: 'plain', maxTabs: 6, toolsImage:true, toolsDesign:true, toolsPdf:true, toolsCalc:true, toolsText:true, toolsAI:true, toolsSampleTally:false, toolsBrowserAI:false, toolsOnlineAI:false, toolsExcel:true, toolsCodes:true, toolsScan:true, toolsFiles:true, toolsWord:true, announcement:"", privacyMode:"standard", idleMinutes:5, statusChecks:false, toolsPdfExtract:true, toolsPdfRaster:true, toolsPdfBatch:true, toolsExcelFormula:true, toolsExcelPivot:true, toolsImageBatch:true, toolsImageColor:true, brandName:"LifeCare", brandColor:"#174d85", brandTagline:"Your health, our priority." });
const choices = { theme: ['light','dark','ocean','forest'], layout: ['grid','list','compact'], cards: ['normal','small','large'], wallpaper: ['plain','soft','warm'], privacyMode:['standard','restricted','offline'] };
export function normalizeSettings(value) {
  const s = {...DEFAULT_SETTINGS};
  for (const [k, allowed] of Object.entries(choices)) if (allowed.includes(value?.[k])) s[k] = value[k];
  if (Number.isInteger(value?.maxTabs) && value.maxTabs >= 1 && value.maxTabs <= 12) s.maxTabs = value.maxTabs;
  for (const k of Object.keys(DEFAULT_SETTINGS).filter(k=>k.startsWith("tools"))) if(typeof value?.[k]==="boolean") s[k]=value[k];
  if(typeof value?.announcement==="string")s.announcement=value.announcement.trim().slice(0,500);
  if([2,5,10,15].includes(value?.idleMinutes))s.idleMinutes=value.idleMinutes;
  if(typeof value?.statusChecks==="boolean")s.statusChecks=value.statusChecks;
  if(typeof value?.brandName==="string"&&value.brandName.trim())s.brandName=value.brandName.trim().slice(0,60);
  if(typeof value?.brandTagline==="string"&&value.brandTagline.trim())s.brandTagline=value.brandTagline.trim().slice(0,140);
  if(typeof value?.brandColor==="string"&&/^#[0-9a-f]{6}$/i.test(value.brandColor))s.brandColor=value.brandColor.toLowerCase();
  return s;
}
export async function readWorkspace(store) {
  const w = await store.get('workspace-v14', {type:'json'});
  if (w && Array.isArray(w.apps)) return {apps:w.apps, settings:normalizeSettings(w.settings), ...(Array.isArray(w.history)?{history:w.history.slice(-50)}:{})};
  const legacy = await store.get('apps', {type:'json'});
  return {apps:Array.isArray(legacy)?legacy:[], settings:{...DEFAULT_SETTINGS}};
}

export function configurationEvent(before, after, now=new Date()){const a=new Map(before.apps.map(x=>[x.id,x])),b=new Map(after.apps.map(x=>[x.id,x]));return {at:now.toISOString(),added:[...b.keys()].filter(k=>!a.has(k)).length,removed:[...a.keys()].filter(k=>!b.has(k)).length,edited:[...b.keys()].filter(k=>a.has(k)&&JSON.stringify(a.get(k))!==JSON.stringify(b.get(k))).length,reordered:before.apps.map(x=>x.id).join(',')!==after.apps.map(x=>x.id).join(','),settings:Object.keys(DEFAULT_SETTINGS).filter(k=>before.settings[k]!==after.settings[k])};}

// Detect stale drafts from another admin session; not a distributed compare-and-set.
export const workspaceRevision = w => createHash("sha256").update(JSON.stringify({apps:w.apps,settings:w.settings,history:w.history||[]})).digest("hex");

// Serialize concurrent saves in a single function instance. Other instances still need a
// distributed transactional store; never describe this as a global compare-and-set.
let saveTail=Promise.resolve();
export function saveWorkspaceIfCurrent(store,expected,apps,settings){
  const op=saveTail.then(async()=>{const current=await readWorkspace(store);if(expected!==workspaceRevision(current))return null;
    const next={apps,settings:settings===undefined?current.settings:normalizeSettings(settings)};
    next.history=[...(current.history||[]),configurationEvent(current,next)].slice(-50);
    await store.setJSON('workspace-v14',next);return {...next,revision:workspaceRevision(next)};});
  saveTail=op.catch(()=>{});return op;
}
