// Real local Supabase gateway, PostgREST, Auth and PostgreSQL. No hosted access.
// The fetch adapter maps only a reserved test origin to the disposable loopback API.
// It translates the placeholder publishable key only if the local CLI provides legacy keys.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomBytes,randomUUID,createHash,createHmac} from 'node:crypto';
const source=resolve(process.argv[2]||'v67-source');
const status=JSON.parse(readFileSync(process.argv[3],'utf8'));
const api=new URL(status.API_URL??status.api_url);
if(api.protocol!=='http:'||api.hostname!=='127.0.0.1'||api.port!=='54321'||api.pathname!=='/'||api.search||api.hash||api.username||api.password)throw Error('Only fresh CLI loopback API on port 54321 is allowed');
const legacyAdmin=status.SERVICE_ROLE_KEY??status.service_role_key;
const adminKey=legacyAdmin||status.SECRET_KEY||status.secret_key;
const anonKey=status.ANON_KEY??status.anon_key;
const publish=status.PUBLISHABLE_KEY??status.publishable_key;
const testPublish=publish?.startsWith('sb_publishable_')?publish:'sb_publishable_local_ci_placeholder';
if(!adminKey||(!anonKey&&!publish))throw Error('Disposable local API keys unavailable');
const reserved='https://lifecare-ci-only.supabase.co';
const report={scope:'Disposable Supabase CLI stack, real Auth/TOTP and PostgREST. Test-only URL adapter; no hosted Supabase, Netlify runtime or production approval.',keyMode:testPublish===publish?'local publishable':'local legacy anon translation',checks:{},productionApproved:false};
const output=resolve(process.argv[4]||'local-supabase-report.json');
const save=()=>writeFileSync(output,JSON.stringify(report,null,2)+'\n');
function check(ok,label){if(!ok)throw Error(label)}
function code(n){return randomBytes(n).toString('hex')}
function requestHeaders(key,token){
 const h=new Headers({'apikey':key,'content-type':'application/json'});
 if(token)h.set('authorization','Bearer '+token);
 else if(key.split('.').length===3)h.set('authorization','Bearer '+key);
 return h;
}
async function local(path,{key=adminKey,token,method='GET',body}={}){
 const url=new URL(path,api);
 check(url.origin===api.origin,'Local API origin mismatch');
 const res=await fetch(url,{method,headers:requestHeaders(key,token),...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(10000)});
 let data;try{data=await res.json()}catch{data=null}
 return {status:res.status,data};
}
let authRequests=0, rpcRequests=0;
async function adapter(input,init={}){
 const u=new URL(input);check(u.origin===reserved,'Adapter refused non-test origin');
 check(u.pathname.startsWith('/auth/v1/')||u.pathname.startsWith('/rest/v1/rpc/'),'Adapter refused non-test API route');
 const headers=new Headers(init.headers);
 if(headers.get('apikey')==='sb_publishable_local_ci_placeholder'){
  headers.set('apikey',anonKey);
  if(!headers.has('authorization'))headers.set('authorization','Bearer '+anonKey);
 }
 if(u.pathname.startsWith('/auth/v1/'))authRequests++;else rpcRequests++;
 const target=new URL(u.pathname+u.search,api);check(target.origin===api.origin,'Adapter origin mismatch');
 return fetch(target,{...init,headers,redirect:'error'});
}
const {createSupabaseStore,createPersistentHandler}=await import(pathToFileURL(join(source,'netlify/lib/tally-persistent.mjs')));
const {createStaffAuth,verifyActiveInvitation}=await import(pathToFileURL(join(source,'netlify/lib/tally-auth.mjs')));
const {createOperationsStore}=await import(pathToFileURL(join(source,'netlify/lib/operations-store.mjs')));
const {createHash:hash}=await import('node:crypto');
const config={url:reserved,key:adminKey,mode:'relational',eventTransactions:true,fetcher:adapter};
const store=createSupabaseStore(config),ops=createOperationsStore({url:reserved,key:adminKey,fetcher:adapter});
const adminCode=code(32);
const digest=x=>hash('sha256').update(x).digest('hex');
function req(route,access,body,event='',token){
 return new Request('https://synthetic.invalid/api/sample-tally/'+route,{method:body===undefined?'GET':'POST',headers:{'x-code':access,'x-list':event,'content-type':'application/json','origin':'https://synthetic.invalid',...(token?{authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
const persistent=()=>createPersistentHandler({store:createSupabaseStore(config),adminCode,maxParticipants:10000,requireRateLimit:true});
async function tally(route,access,body,event){
 const r=await persistent()(req(route,access,body,event));return {http:r.status,...await r.json()};
}
async function run(name,fn){
 const start=Date.now();
 try{const detail=await fn();report.checks[name]={status:'PASS',detail,ms:Date.now()-start};console.log(name+': PASS');return detail}
 catch(e){report.checks[name]={status:'FAIL',error:String(e.message).slice(0,240),ms:Date.now()-start};console.error(name+': FAIL');throw e}
 finally{save()}
}
async function newUser(){
 const email='synthetic-'+code(8)+'@example.com',password=code(24)+'aA!';
 const r=await local('/auth/v1/admin/users',{method:'POST',body:{email,password,email_confirm:true}});
 check(r.status===200||r.status===201,'Local Auth create user status '+r.status);
 check(typeof r.data?.id==='string','Missing synthetic user id');
 return {id:r.data.id,email,password};
}
function totp(secret,step=Math.floor(Date.now()/30000)){
 let bits=0,value=0;const octets=[];
 for(const c of secret.toUpperCase().replace(/=+$/,'')){
  const x='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);check(x>=0,'Unexpected TOTP secret format');
  value=(value<<5)|x;bits+=5;if(bits>=8){bits-=8;octets.push((value>>bits)&255)}
 }
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));
 const mac=createHmac('sha1',Buffer.from(octets)).update(counter).digest(),offset=mac.at(-1)&15;
 return String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
let picA,picB,eventA,eventB,staffA,staffB,gen,userA,userB,auth,aal1,aal2,factor;
const authReq=(route,body,token,access=staffA.token)=>req(route,access,body,'',token);
const authCall=async(route,body,token,access=staffA.token)=>{
 const request=authReq(route,body,token,access);
 const denied=await verifyActiveInvitation(request,persistent());
 const response=denied||await auth.handle(request,route);
 return {http:response.status,...await response.json()};
};
try{
 await run('rest_rpc_empty_relational_store',async()=>{
  const initial=await store.read();
  check(initial.state.events.length===0&&initial.state.users.length===0&&initial.state.operations.length===0,'Expected fresh empty local relational store');
  check(await store.rateLimit(adminCode)===true,'Rate-limit RPC failed');
  return 'Real PostgREST JSON response and rate limiter';
 });
 await run('rpc_permissions',async()=>{
  const publicKey=anonKey||publish;
  for(const path of ['/rest/v1/rpc/lifecare_tally_read_v51','/rest/v1/rpc/lifecare_workspace_read_v55']){
   const a=await local(path,{key:publicKey,method:'POST',body:{}});
   check([401,403,404].includes(a.status),'Anonymous RPC was not denied: '+a.status);
  }
  const hidden=await local('/rest/v1/tally_rel_people',{key:publicKey});
  check([401,403,404,406].includes(hidden.status),'Private table exposed: '+hidden.status);
  return 'Anonymous RPC and private-table access denied';
 });
 await run('event_creation_and_scoped_scan_transactions',async()=>{
  picA=await tally('issue-pic',adminCode,{name:'Synthetic PIC A'});
  picB=await tally('issue-pic',adminCode,{name:'Synthetic PIC B'});
  check(picA.http===200&&picB.http===200,'PIC creation failed');
  const fixture={label:'CI synthetic event',people:[{name:'Synthetic 1',barcode:'0001'},{name:'Synthetic 2',barcode:'0002'}]};
  [eventA,eventB]=await Promise.all([tally('create',picA.token,{...fixture,op:randomUUID()}),tally('create',picB.token,{...fixture,op:randomUUID()})]);
  check(eventA.http===200&&eventB.http===200&&eventA.event!==eventB.event,'Concurrent event creation failed');
  check((await tally('list',picA.token,undefined,eventB.event)).http===403,'Cross-event read exposed');
  staffA=await tally('invite',picA.token,{name:'Synthetic scanner A'},eventA.event);
  staffB=await tally('invite',picA.token,{name:'Synthetic scanner B'},eventA.event);
  check(staffA.http===200&&staffB.http===200,'Staff invitation failed');
  const list=await tally('list',staffA.token,undefined,eventA.event);gen=list.generation;check(list.http===200&&typeof gen==='string','Missing generation');
  const a={barcode:'0001',generation:gen,op:randomUUID()},b={...a,op:randomUUID()};
  const result=await Promise.all([tally('scan',staffA.token,a,eventA.event),tally('scan',staffB.token,b,eventA.event)]);
  check(result.every(x=>x.http===200)&&result.map(x=>x.status).sort().join(',')==='dup,ok','Incorrect concurrent scan result');
  const replay=await tally('scan',staffA.token,a,eventA.event);
  check(replay.http===200&&replay.status===result[0].status,'Idempotent retry mismatch');
  const fresh=await tally('list',picA.token,undefined,eventA.event);
  check(fresh.got.length===1&&fresh.got[0]==='0001','Receipt count or leading zero lost');
  check((await tally('scan',staffA.token,{...a,op:randomUUID()},eventB.event)).http===403,'Cross-event scan not denied');
  return {events:2,staff:2,uniqueReceipt:1,duplicate:1,idempotency:true};
 });
 await run('actual_auth_password_and_account_binding',async()=>{
  userA=await newUser();userB=await newUser();
  const bindings=JSON.stringify({[digest(staffA.token)]:userA.id,[digest(staffB.token)]:userB.id});
  const base={url:reserved,publishableKey:testPublish,bindings,fetcher:adapter};
  const closed=createStaffAuth({...base,enrollmentWindows:'{}'});
  auth=createStaffAuth({...base,enrollmentWindows:JSON.stringify({[userA.id]:Date.now()+15*60*1000})});
  const wrong=await authCall('auth-login',{email:userB.email,password:userB.password});
  check(wrong.http===401,'Wrong account binding not denied');
  const login=await authCall('auth-login',{email:userA.email,password:userA.password});
  check(login.http===200&&login.aal==='aal1'&&login.token,'Real password sign-in failed');
  aal1=login.token;
  check(!await auth.guard(req('list',staffA.token,undefined,eventA.event,aal1)),'AAL1 allowed protected access');
  const blocked=await closed.handle(authReq('auth-enroll',{},aal1),'auth-enroll');
  check(blocked.status===403,'Enrollment outside window was not denied');
  const direct=await local('/rest/v1/rpc/lifecare_tally_read_v51',{key:anonKey||publish,token:aal1,method:'POST',body:{}});
  check([401,403,404].includes(direct.status),'Authenticated user direct RPC not denied');
  return 'Actual Auth password login, wrong binding denied, AAL1 denied, supervised enrollment enforced';
 });
 await run('actual_totp_mfa_and_aal2',async()=>{
  const enrolled=await authCall('auth-enroll',{},aal1);
  check(enrolled.http===200&&enrolled.id&&enrolled.secret,'Real TOTP enrollment failed');
  factor=enrolled.id;
  // Avoid crossing a TOTP time boundary during the negative/positive tests.
  const left=30-(Math.floor(Date.now()/1000)%30);if(left<8)await new Promise(r=>setTimeout(r,(left+1)*1000));
  const current=Math.floor(Date.now()/30000);
  const validCodes=new Set([current-1,current,current+1].map(x=>totp(enrolled.secret,x)));
  let wrong='000000';while(validCodes.has(wrong))wrong=String(Number(wrong)+1).padStart(6,'0');
  const denied=await authCall('auth-verify',{factorId:factor,code:wrong},aal1);
  check(denied.http===401,'Invalid OTP was not rejected');
  const verified=await authCall('auth-verify',{factorId:factor,code:totp(enrolled.secret)},aal1);
  check(verified.http===200&&verified.token,'Real TOTP challenge failed');
  aal2=verified.token;
  check(await auth.guard(req('list',staffA.token,undefined,eventA.event,aal2)),'AAL2 guard denied verified factor');
  check(!await auth.guard(req('list',staffB.token,undefined,eventA.event,aal2)),'AAL2 token usable with different invitation');
  const parts=aal2.split('.');parts[2]=(parts[2][0]==='A'?'B':'A')+parts[2].slice(1);
  check(!await auth.guard(req('list',staffA.token,undefined,eventA.event,parts.join('.'))),'Tampered token accepted');
  const direct=await local('/rest/v1/rpc/lifecare_tally_read_v51',{key:anonKey||publish,token:aal2,method:'POST',body:{}});
  check([401,403,404].includes(direct.status),'AAL2 client bypassed private RPC');
  const session=await persistent()(req('list',staffA.token,undefined,eventA.event,aal2));
  check(session.status===200,'Verified staff route failed after guard');
  return 'Actual TOTP challenge, invalid code rejected, AAL2 granted, wrong binding and forged token rejected';
 });
 await run('workspace_diagnostics_and_alert_history_rpc',async()=>{
  check(await ops.read()===null,'Expected empty workspace');
  const init=await ops.initialize({apps:[],settings:{},history:[]});
  check(typeof init.revision==='string','Workspace init failed');
  const proposed={apps:[],settings:{toolsSampleTally:true},history:[]};
  const writes=await Promise.all([ops.commit(init.revision,proposed),ops.commit(init.revision,proposed)]);
  check(writes.filter(Boolean).length===1,'Workspace CAS did not reject stale revision');
  const diag={component:'sample-tally',route:'scan',status:503,reference:randomUUID(),elapsedMs:12};
  check(await ops.record(diag)===true,'Diagnostic record failed');
  const recent=await ops.recent();check(recent.some(x=>x.reference===diag.reference),'Diagnostic not persisted');
  const hour=new Date(Math.floor(Date.now()/3600000)*3600000-3600000).toISOString();
  const id='synthetic-'+code(8);
  check(await ops.alertAccept(id,hour)===true,'Alert history acceptance failed');
  check(await ops.alertStatus(id,'delivered')===true,'Alert history status failed');
  const history=await ops.alertHistory();check(history.some(x=>x.provider_id===id&&x.delivery_status==='delivered'),'Alert history read failed');
  return 'Real workspace CAS, diagnostic and simulated provider-status persistence; no email sent';
 });
 await run('archive_and_revoked_auth_invitation',async()=>{
  check((await tally('archive',picA.token,{},eventA.event)).http===200,'Archive failed');
  check((await tally('session',staffA.token)).http===401,'Archived staff access was not revoked');
  const next=await authCall('auth-login',{email:userA.email,password:userA.password});
  check(next.http===401,'Revoked invitation reached account authentication');
  check((await tally('archive',picB.token,{},eventB.event)).http===200,'Second archive failed');
  return 'Revoked staff invitation cannot access data or start auth';
 });
 report.authRequests=authRequests;report.rpcRequests=rpcRequests;report.completed=true;
 console.log('Local Supabase integration checks passed: '+Object.keys(report.checks).length);
}catch(e){
 report.completed=false;process.exitCode=1;
 // Do not print tokens, user credentials, TOTP secrets or HTTP bodies.
 console.error('Integration stopped at failed prerequisite; see report.');
}finally{save()}
