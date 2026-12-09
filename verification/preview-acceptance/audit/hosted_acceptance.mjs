// V145 extension of the existing deployed smoke check. Authorized preview only.
// No credentials, writes, participant response parsing, redirects or external targets.
import {pathToFileURL} from 'node:url';
import {smoke,previewOrigin} from './deployed_smoke.mjs';
const policies={
 '/studio/index.html':{'default-src':["'none'"],'script-src':["'self'","'wasm-unsafe-eval'"],'connect-src':['data:'],'object-src':["'none'"],'frame-src':["'none'"],'frame-ancestors':["'self'"],'base-uri':["'none'"],'form-action':["'none'"]},
 '/sample-tally/index.html':{'default-src':["'none'"],'script-src':["'self'","'wasm-unsafe-eval'"],'connect-src':["'self'"],'frame-ancestors':["'none'"],'object-src':["'none'"],'base-uri':["'none'"],'form-action':["'none'"]},
 '/offline-tools/index.html':{'default-src':["'none'"],'script-src':["'self'"],'connect-src':["'none'"],'frame-ancestors':["'none'"],'object-src':["'none'"],'base-uri':["'none'"],'form-action':["'none'"]}
};
function exactPolicy(raw,required){
 if(!raw||raw.includes(','))return false;
 const seen=new Map();for(const part of raw.split(';')){const [key,...values]=part.trim().split(/\s+/);if(!key)continue;const k=key.toLowerCase();if(seen.has(k))return false;seen.set(k,values);}
 return Object.entries(required).every(([key,values])=>{const actual=seen.get(key)||[];return actual.length===values.length&&values.every(v=>actual.includes(v));});
}
function token(r,key,value){return (r.headers.get(key)||'').toLowerCase().split(',').some(x=>x.trim()===value);}
function noStore(r){return token(r,'cache-control','no-store');}
function jsonType(r){return /^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||'');}
async function discard(r){try{await r.body?.cancel();}catch{}}
const anonymousRoutes=['/api/apps?diagnostics=1','/api/apps?alert-history=1','/api/sample-tally/session','/api/sample-tally/batches','/api/sample-tally/access-list'];
export async function hostedAcceptance(value,{fetcher=fetch}={}){
 const origin=previewOrigin(value);const results=[];
 // Existing smoke verifies the release version, essential assets and baseline headers.
 const base=await smoke(origin,{fetcher});
 const check=async(id,path,method,verify)=>{
  let r;try{r=await fetcher(origin+path,{method,redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});results.push({id,status:verify(r)});}catch{results.push({id,status:'BLOCKED'});}finally{if(r)await discard(r);}
 };
 for(const [path,required] of Object.entries(policies))await check('policy:'+path,path,'HEAD',r=>r.ok&&exactPolicy(r.headers.get('content-security-policy'),required)&&token(r,'x-content-type-options','nosniff')&&token(r,'referrer-policy','no-referrer')&&(path!=='/studio/index.html'||noStore(r))?'PASS':'FAIL');
 for(const path of anonymousRoutes)await check('anonymous:'+path,path,'GET',r=>{
  // Do not parse even an unexpected success body; discard it and fail closed.
  if(!jsonType(r)||!noStore(r))return 'FAIL';
  if(r.status===401||r.status===403)return 'PASS';
  if(r.status===503&&path.startsWith('/api/sample-tally/'))return 'BLOCKED';
  return 'FAIL';
 });
 // A successful anonymous capability hint is not authenticated access. No body is read.
 await check('tally-capability-route','/api/sample-tally/auth-mode','GET',r=>jsonType(r)&&noStore(r)?r.status===200?'PASS':r.status===503||r.status===403?'BLOCKED':'FAIL':'FAIL');
 return {version:base.expectedVersion,baseline:base.results,checks:results,passed:base.passed&&results.every(r=>r.status==='PASS'),authenticatedSessionVerified:false,liveRestoreVerified:false,productionApproved:false};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){try{const r=await hostedAcceptance(process.argv[2]||'');console.log(JSON.stringify(r,null,2));process.exitCode=r.passed?0:1;}catch{console.error('Supply the exact authorized HTTPS Netlify preview origin.');process.exitCode=1;}}
