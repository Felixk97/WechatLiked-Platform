import {createSupabaseStore,createPersistentHandler} from '../lib/tally-persistent.mjs';
import {createOperationsStore,createWorkspaceBackend} from '../lib/operations-store.mjs';
export const config={path:'/api/sample-tally/*',rateLimit:{windowLimit:2400,windowSize:60,aggregateBy:['ip','domain']}};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
export function createStaffEndpoint({env=process.env,workspace,store}={}){return async req=>{
 if(env.LC_STAFF_SITE!=='yes'||env.TALLY_DATABASE_PREVIEW!=='true'||env.TALLY_STAFF_LINKS_ENABLED!=='true'||env.ADMIN_WORKSPACE_SQL!=='true'||env.TALLY_REQUIRE_MFA==='true')return reply({error:'Staff scanner preview not enabled'},503);
 try{const u=new URL(req.url);if(u.protocol!=='https:'||u.origin!==env.TALLY_ALLOWED_ORIGIN||(req.headers.get('origin')&&req.headers.get('origin')!==u.origin))return reply({error:'Forbidden'},403);
 const route=u.pathname.split('/').pop();if(route==='auth-mode'&&req.method==='GET')return reply({requireMfa:false});
 if(!(req.method==='GET'&&['session','batches','list','details','stats'].includes(route)||req.method==='POST'&&route==='scan'))return reply({error:'Staff scanner only'},403);
 if(!/^[A-Za-z0-9_-]{43}$/.test(req.headers.get('x-code')||''))return reply({error:'Open a valid staff invitation'},401);
 const options={url:env.TALLY_SUPABASE_URL,key:env.TALLY_SUPABASE_SECRET};
 const w=workspace||createWorkspaceBackend({remote:createOperationsStore(options),bootstrap:false});
 const {settings}=await w.read();if(!settings.toolsSampleTally||settings.privacyMode!=='standard')return reply({error:'Sample Tally disabled by administrator'},403);
 const mode=env.TALLY_STORAGE_MODE||'snapshot';
 const s=store||createSupabaseStore({...options,mode,eventTransactions:env.TALLY_EVENT_TRANSACTIONS==='true'});
 return createPersistentHandler({store:s,staffOnly:true,publicStaffOrigin:env.TALLY_ALLOWED_ORIGIN,requireRateLimit:true,maxParticipants:mode==='relational'?10000:5000})(req);
 }catch{return reply({error:'Staff scanner unavailable. Keep waiting scans and contact your PIC.'},503);}
};}
export default createStaffEndpoint();
