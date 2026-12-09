// Optional operator-run check of a public, authorized preview URL. No login, API writes or patient records.
import {pathToFileURL} from 'node:url';
import {RELEASE} from '../public/release-notice.mjs';
export function previewOrigin(value){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!u.hostname.endsWith('.netlify.app')||u.hostname==='netlify.app')throw Error('Enter the exact HTTPS Netlify preview origin');return u.origin;}
export async function smoke(value,{fetcher=fetch,expected=RELEASE}={}){
 const origin=previewOrigin(value),results=[];
 const check=async(path,method,verify)=>{try{const r=await fetcher(origin+path,{method,redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});results.push({path,pass:r.ok&&await verify(r)===true});}catch{results.push({path,pass:false});}};
 const type=(r,re)=>re.test(r.headers.get('content-type')||'');const has=(r,k,v)=>r.headers.get(k)?.toLowerCase().includes(v)===true;
 await check('/release.json','GET',async r=>{if(!type(r,/application\/json/i)||!has(r,'cache-control','no-store'))return false;const reader=r.body?.getReader();if(!reader)return false;let text='',size=0;const decoder=new TextDecoder();try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return false;}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();return JSON.parse(text).version===expected;}finally{reader.releaseLock();}});
 for(const path of ['/','/index.html'])await check(path,'HEAD',r=>type(r,/text\/html/i)&&has(r,'content-security-policy',"frame-ancestors 'self'")&&has(r,'x-frame-options','sameorigin')&&has(r,'x-content-type-options','nosniff'));
 await check('/sample-tally/index.html','HEAD',r=>type(r,/text\/html/i)&&has(r,'content-security-policy',"frame-ancestors 'none'")&&has(r,'permissions-policy','camera=(self)'));
 await check('/studio/index.html','HEAD',r=>type(r,/text\/html/i)&&has(r,'content-security-policy',"connect-src data:")&&has(r,'cache-control','no-store'));
 await check('/image-local/index.html','HEAD',r=>type(r,/text\/html/i)&&has(r,'content-security-policy',"frame-ancestors 'none'"));
 for(const path of ['/sw.js','/sample-tally/sw.js','/studio/vendor/exceljs.js','/image-local/unified.mjs'])await check(path,'HEAD',r=>type(r,/(javascript|ecmascript)/i));
 return {passed:results.every(r=>r.pass),expectedVersion:expected,results,productionApproved:false};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){try{const result=await smoke(process.argv[2]||'');console.log(JSON.stringify(result,null,2));process.exitCode=result.passed?0:1;}catch{console.error('Use: node audit/deployed_smoke.mjs https://your-authorized-preview.netlify.app');process.exitCode=1;}}
