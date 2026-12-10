// Optional isolated Supabase operations backend. Never fall back to a stale Blob
// workspace after relational mode is selected. No user payloads in diagnostics.
import {readWorkspace,workspaceRevision,normalizeSettings,configurationEvent,saveWorkspaceIfCurrent} from './workspace.mjs';
export const validAdminPassword = value => typeof value==='string' && value.length>=8;
export function createOperationsStore({url,key,fetcher=fetch}){
 const base=new URL(url);if(base.protocol!=='https:'||!/^([a-z0-9-]+)\.supabase\.co$/.test(base.hostname)||base.port||base.pathname!=='/'||base.search||base.hash||base.username||base.password)throw Error('Invalid operations database URL');
 if(!key||!(key.startsWith('sb_secret_')||key.split('.').length===3))throw Error('Server secret key required');
 const headers={apikey:key,'content-type':'application/json',...(key.startsWith('sb_secret_')?{}:{authorization:'Bearer '+key})};
 async function rpc(name,body={},timeout=5000){const r=await fetcher(new URL('/rest/v1/rpc/'+name,base),{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(timeout)});if(!r.ok)throw Error('Operations RPC unavailable');return r.json()}
 return {read:()=>rpc('lifecare_workspace_read_v55'),initialize:state=>rpc('lifecare_workspace_init_v55',{initial_state:state}),commit:(revision,state)=>rpc('lifecare_workspace_commit_v55',{expected:revision,next_state:state}),record:event=>rpc('lifecare_diagnostic_record_v55',{event},1500),recent:()=>rpc('lifecare_diagnostic_recent_v55',{}),alertCount:hourStart=>rpc('lifecare_diagnostic_hour_count_v57',{hour_start:hourStart}),alertAccept:(id,hour)=>rpc('lifecare_alert_accept_v62',{p_id:id,p_hour:hour}),alertStatus:(id,status)=>rpc('lifecare_alert_status_v62',{p_id:id,p_status:status}),alertHistory:(pending=false)=>rpc('lifecare_alert_history_v62',{p_pending:pending})};
}
export const operationsFromEnv=(env=process.env)=>createOperationsStore({url:env.TALLY_SUPABASE_URL,key:env.TALLY_SUPABASE_SECRET});
function decode(snap){if(!snap||typeof snap.revision!=='string'||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(snap.revision)||!Array.isArray(snap.state?.apps)||!Array.isArray(snap.state?.history))throw Error('Workspace unavailable or not initialized');return {apps:snap.state.apps,settings:normalizeSettings(snap.state.settings),history:snap.state.history.slice(-50),revision:snap.revision};}
export function createWorkspaceBackend({blob,remote,bootstrap=false}){
 async function read(){if(!remote){const w=await readWorkspace(blob);return {...w,revision:workspaceRevision(w)}}let snap=await remote.read();if(snap===null&&bootstrap){const old=await readWorkspace(blob);snap=await remote.initialize({apps:old.apps,settings:old.settings,history:old.history||[]})}return decode(snap)}
 async function save(expected,apps,settings){if(!remote)return saveWorkspaceIfCurrent(blob,expected,apps,settings);const current=await read();if(expected!==current.revision)return null;const next={apps,settings:settings===undefined?current.settings:normalizeSettings(settings)};next.history=[...current.history,configurationEvent(current,next)].slice(-50);const result=await remote.commit(expected,next);if(result===null)return null;return decode(result)}
 return {read,save};
}
export function configuredWorkspace(blob,env=process.env){return createWorkspaceBackend({blob,remote:env.ADMIN_WORKSPACE_SQL==='true'?operationsFromEnv(env):null,bootstrap:env.ADMIN_WORKSPACE_BOOTSTRAP==='true'})}
const components=new Set(['apps','status','image-ai','sync','sample-tally']);
const routes=new Set(['unknown','session','batches','issue-pic','access-list','renew-pic','revoke','create','transfer-owner','invite','list','details','stats','scan','upload','assign','unassign','undo','remove','attend','note','archive','restore','clear','auth-login','auth-enroll','auth-verify']);
export function safeDiagnostic(event){if(!components.has(event.component)||!Number.isInteger(event.status)||event.status<500||event.status>599||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(event.reference))return null;return {component:event.component,route:routes.has(event.route)?event.route:'unknown',status:event.status,reference:event.reference,elapsedMs:Math.min(120000,Math.max(0,Math.round(Number(event.elapsedMs)||0)))};}
export async function persistDiagnostic(event,{env=process.env,remote}={}){if(env.PLATFORM_DIAGNOSTICS_SQL!=='true'&&!remote)return false;const safe=safeDiagnostic(event);if(!safe)return false;try{return await (remote||operationsFromEnv(env)).record(safe)===true}catch{return false}}
// Bounded summary of the returned recent sample, not a full incident count.
export function summarizeDiagnostics(events,now=Date.now()){
 const counts={},hour=3600000;let recent=0,total=0;
 for(const e of (Array.isArray(events)?events.slice(0,100):[])){
  const t=Date.parse(e?.recorded_at);if(!components.has(e?.component)||!Number.isInteger(e?.status)||e.status<500||e.status>599||!Number.isFinite(t)||t>now||t<now-7*24*hour)continue;
  total++;if(t>=now-hour){recent++;counts[e.component]=(counts[e.component]||0)+1;}
 }
 return {sampleSize:total,lastHourInSample:recent,components:Object.entries(counts).map(([component,count])=>({component,count})).sort((a,b)=>b.count-a.count),attention:recent>=5};
}
