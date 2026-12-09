// Opt-in diagnostic: two tiny byte-range requests to one allowlisted model URL.
// Never downloads the full weight file, logs redirect tokens, or uses credentials.
import {isModelWeightURL} from '../public/image-local/model-cache.mjs';
export async function probeModelRange(url,fetcher=fetch){
 if(!isModelWeightURL(url))throw Error('Supply a configured HTTPS model weight URL');
 const request=async(range,etag)=>{const r=await fetcher(url,{headers:{Range:range,...(etag?{'If-Range':etag}:{})},credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});const h=r.headers;try{return {status:r.status,range:h.get('content-range'),etag:h.get('etag'),encoding:h.get('content-encoding')};}finally{await r.body?.cancel().catch(()=>{});}};
 const a=await request('bytes=0-0');const match=/^bytes 0-0\/(\d+)$/.exec(a.range||'');if(a.status!==206||!match||Number(match[1])<2||!/^"[^"\r\n]+"$/.test(a.etag||'')||a.encoding&&a.encoding!=='identity')return {state:'resume-not-confirmed',firstStatus:a.status};
 const b=await request('bytes=1-1',a.etag);return {state:b.status===206&&b.range===`bytes 1-1/${match[1]}`&&b.etag===a.etag&&(!b.encoding||b.encoding==='identity')?'range-verified':'resume-not-confirmed',firstStatus:a.status,secondStatus:b.status,totalBytes:Number(match[1]),note:'Node check only; browser CORS/header exposure and actual inference remain separate.'};
}
if(process.argv[1]&&new URL('file:'+process.argv[1]).href===import.meta.url){try{console.log(JSON.stringify(await probeModelRange(process.argv[2])));}catch(e){console.error('Model range probe failed:',e.name);process.exitCode=1;}}
