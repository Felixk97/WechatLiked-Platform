import {createHash} from 'node:crypto';
import {createAccessHandler} from './tally-access.mjs';
import {readJson} from './body.mjs';
const reply=(data,status)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
export function createSupabaseStore({url,key,fetcher=fetch,mode="snapshot",eventTransactions=false}){
 if(!['snapshot','relational'].includes(mode))throw Error('Invalid storage mode');
 const version=mode==='relational'?'v51':'v46';
 const base=new URL(url);if(base.protocol!=='https:'||!/^([a-z0-9-]+)\.supabase\.co$/.test(base.hostname)||base.port||base.pathname!=='/'||base.search||base.hash||base.username||base.password)throw Error('Use a dedicated hosted Supabase project URL');
 if(!key||!(key.startsWith('sb_secret_')||key.split('.').length===3))throw Error('Server secret key required');
 const headers={'apikey':key,'content-type':'application/json',...(key.startsWith('sb_secret_')?{}:{authorization:'Bearer '+key})};
 async function rpc(name,body){const r=await fetcher(new URL('/rest/v1/rpc/'+name,base),{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('Database RPC failed');return r.json();}
 return {adminAttempt:ip=>rpc('lifecare_admin_attempt_v54',{client_hash:createHash('sha256').update(ip).digest('hex')}),...(mode==='relational'&&eventTransactions?{readEvent:(target,code)=>rpc('lifecare_tally_event_read_v52',{target,credential_hash:createHash('sha256').update(code).digest('hex')}),commitEvent:(target,expected,expected_event,next_event)=>rpc('lifecare_tally_event_commit_v52',{target,expected,expected_event,next_event})}:{}),read:()=>rpc('lifecare_tally_read_'+version,{}),commit:(version,state)=>rpc('lifecare_tally_commit_'+(mode==='relational'?'v51':'v46'),{expected:version,next_state:state}),rateLimit:code=>rpc('lifecare_tally_rate_v48',{credential_hash:createHash('sha256').update(code).digest('hex')})};
}
export function createPersistentHandler({store,adminCode,clock=Date.now,requireRateLimit=false,maxParticipants=5000,staffOnly=false,publicPicEnabled=false,picInvitationOrigin=null,publicStaffOrigin=null}){
 // One request is authenticated and evaluated against each fresh snapshot. No result
 // (including issued credentials) is returned until the corresponding CAS succeeds.
 return async req=>{
  try{
   if(!['GET','POST'].includes(req.method))return reply({error:'Method not allowed'},405);
   const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Forbidden'},403);
   if(!req.headers.get('x-code')||req.headers.get('x-code').length>256)return reply({error:'Invalid access'},401);
   if(requireRateLimit){if(typeof store.rateLimit!=='function')throw Error('Rate limiter missing');const allowed=await store.rateLimit(req.headers.get('x-code'));if(allowed===false)return new Response(JSON.stringify({error:'Too many requests; retry shortly. Keep waiting scans.'}),{status:429,headers:{'content-type':'application/json','cache-control':'no-store','retry-after':'60'}});if(allowed!==true)throw Error('Rate limiter unavailable');}
   let body;if(req.method==='POST'){try{body=JSON.stringify(await readJson(req,2000000))}catch(e){return reply({error:'Invalid or oversized request'},e.tooLarge?413:400)}}
   const target=req.headers.get('x-list')||'';
   const scoped=req.method==='POST'&&new URL(req.url).pathname==='/api/sample-tally/scan'&&/^[a-f0-9-]{36}$/i.test(target)&&typeof store.readEvent==='function'&&typeof store.commitEvent==='function';
   const started=Date.now();
   for(let i=0;i<8&&Date.now()-started<7500;i++){
    const snap=scoped?await store.readEvent(target,req.headers.get('x-code')):await store.read();if(scoped&&!snap)return reply({error:'Choose an assigned event'},403);if(!snap?.version||!snap.state||!['users','events','operations'].every(k=>Array.isArray(snap.state[k])))throw Error('Invalid database snapshot');
    const state=structuredClone(snap.state),before=JSON.stringify(state);
    const handle=createAccessHandler({adminCode,clock,state,maxParticipants,staffOnly,publicPicEnabled,picInvitationOrigin,publicStaffOrigin});
    const response=await handle(new Request(req.url,{method:req.method,headers:req.headers,...(body===undefined?{}:{body})}));
    if(!response.ok||JSON.stringify(state)===before)return response;
    if(Buffer.byteLength(JSON.stringify(state))>7500000)return reply({error:'Pilot storage limit reached; contact administrator. No change saved.'},507);
    if(scoped){if(state.events.length!==1||state.events[0][0]!==target||JSON.stringify(state.users)!==JSON.stringify(snap.state.users)||state.operations.length!==0)throw Error('Unexpected scoped mutation');if(await store.commitEvent(target,snap.version,snap.eventVersion,state.events[0][1])===true)return response;}
    else if(await store.commit(snap.version,state)===true)return response;
    await pause(20+i*35+Math.floor(Math.random()*40));
   }
   return reply({error:'Busy; retry without discarding pending scans'},503);
  }catch(e){console.error('Tally persistence unavailable:',e.name);return reply({error:'Persistent service unavailable; keep pending scans'},503)}
 };
}
