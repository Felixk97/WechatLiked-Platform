import {createHash} from 'node:crypto';
import {readJson} from './body.mjs';
const digest=s=>createHash('sha256').update(s).digest('hex');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const respond=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
export function createStaffAuth({url,publishableKey,bindings,enrollmentWindows,fetcher=fetch,clock=Date.now}){
 const base=new URL(url);if(base.protocol!=='https:'||!/^([a-z0-9-]+)\.supabase\.co$/.test(base.hostname)||base.port||base.pathname!=='/'||base.search||base.hash||base.username||base.password)throw Error('Invalid Auth project');
 if(!publishableKey?.startsWith('sb_publishable_'))throw Error('Dedicated publishable key required');
 const map=JSON.parse(bindings||'{}');if(!map||Array.isArray(map)||typeof map!=='object'||!Object.keys(map).length||Object.entries(map).some(([k,v])=>!/^[a-f0-9]{64}$/.test(k)||!uuid.test(v)))throw Error('Invalid staff binding configuration');
 const windows=JSON.parse(enrollmentWindows||'{}');if(!windows||Array.isArray(windows)||typeof windows!=='object'||Object.entries(windows).some(([k,v])=>!uuid.test(k)||!Number.isFinite(v)))throw Error('Invalid enrollment window configuration');
 const enrollmentAllowed=id=>Object.hasOwn(windows,id)&&windows[id]>clock()&&windows[id]-clock()<=30*60*1000;
 const assigned=code=>Object.hasOwn(map,digest(code))?map[digest(code)]:null;
 async function call(path,token,body){const r=await fetcher(new URL('/auth/v1/'+path,base),{method:body===undefined?'GET':'POST',headers:{apikey:publishableKey,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});if(!r.ok)return null;return r.json()}
 const extract=req=>{const v=req.headers.get('authorization')||'';return v.startsWith('Bearer ')&&v.length<8192?v.slice(7):''};
 async function identity(token,code){if(!token||!assigned(code))return null;let claims;try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))}catch{return null}if(claims.sub!==assigned(code)||!Number.isFinite(claims.exp)||claims.exp*1000<=clock()||!['aal1','aal2'].includes(claims.aal))return null;
 // The remote Auth service validates the SAME token before its claims are trusted.
 const user=await call('user',token);if(user?.id!==claims.sub)return null;return {user,claims};}
 async function guard(req){const code=req.headers.get('x-code')||'';const verified=await identity(extract(req),code);return !!(verified&&verified.claims.aal==='aal2'&&verified.user.factors?.some(f=>f.status==='verified'&&f.factor_type==='totp'));}
 async function handle(req,route){const code=req.headers.get('x-code')||'';if(req.method!=='POST'||!assigned(code))return respond({error:'Account not authorized for this access code'},403);
 let b;try{b=await readJson(req,8192)}catch{return respond({error:'Invalid request'},400)}
 if(route==='auth-login'){
  if(typeof b.email!=='string'||typeof b.password!=='string'||b.email.length>254||b.password.length>1024)return respond({error:'Invalid credentials'},400);
  const result=await call('token?grant_type=password',null,{email:b.email,password:b.password});const token=result?.access_token, verified=await identity(token,code);if(!verified)return respond({error:'Account authentication failed'},401);
  return respond({token,factors:(verified.user.factors||[]).filter(f=>f.status==='verified'&&f.factor_type==='totp').map(f=>({id:f.id})),aal:verified.claims.aal});
 }
 const token=extract(req), verified=await identity(token,code);if(!verified)return respond({error:'Account session invalid'},401);
 if(route==='auth-enroll'){
  if(!enrollmentAllowed(verified.user.id))return respond({error:'Authenticator enrollment requires an administrator-supervised setup window. Contact your administrator.'},403);
  if(verified.user.factors?.some(f=>f.status==='verified'&&f.factor_type==='totp'))return respond({error:'Use your existing authenticator'},409);
  const result=await call('factors',token,{factor_type:'totp',friendly_name:'LifeCare staff'});return result?.id&&result?.totp?.secret?respond({id:result.id,secret:result.totp.secret}):respond({error:'Enrollment failed; contact administrator'},400);
 }
 if(route==='auth-verify'){
  if(!uuid.test(b.factorId||'')||!/^\d{6}$/.test(b.code||''))return respond({error:'Enter a valid authenticator code'},400);
  const challenge=await call('factors/'+b.factorId+'/challenge',token,{});if(!challenge?.id)return respond({error:'Challenge failed'},401);
  const result=await call('factors/'+b.factorId+'/verify',token,{challenge_id:challenge.id,code:b.code});const next=result?.access_token;
  if(!next||!await guard(new Request(req.url,{headers:{'x-code':code,authorization:'Bearer '+next}})))return respond({error:'MFA verification failed'},401);
  return respond({token:next});
 }
 return respond({error:'Not found'},404);
 }
 return {guard,handle,isBound:code=>typeof code==='string'&&!!assigned(code)};
}

// Verify the same invitation against current tally state before any password or MFA operation.
// Never forwards account credentials to the session check. Fail closed during outages.
export async function verifyActiveInvitation(req,sessionHandler){
 const url=new URL('/api/sample-tally/session',req.url);
 const result=await sessionHandler(new Request(url,{headers:{'x-code':req.headers.get('x-code')||''}}));
 return result.ok?null:respond({error:result.status>=500?'Access verification temporarily unavailable':'Access expired, revoked or invalid'},result.status>=500?503:401);
}
