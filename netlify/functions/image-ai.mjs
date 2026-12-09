import {withPlatformDiagnostics} from '../lib/platform-diagnostics.mjs';
import {getStore} from '@netlify/blobs';
import {configuredWorkspace} from '../lib/operations-store.mjs';
import {readJson} from '../lib/body.mjs';
import {buildRequest} from '../lib/image-ai.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(error,status)=>new Response(JSON.stringify({error}),{status,headers:{...headers,'Content-Type':'application/json'}});
const handle = async req=>{
 if(req.method!=='POST')return json('Method not allowed',405);
 if(req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('x-requested-with')!=='lifecare-image-ai')return json('Request denied',403);
 // No site-owned API key, no persistent user token, no image storage.
 const key=req.headers.get('x-image-key')||'';if(!/^[A-Za-z0-9_-]{12,200}$/.test(key))return json('Enter a valid personal Stability API key',400);
 try{const {settings}=await configuredWorkspace(getStore({name:'launcher',consistency:'strong'})).read();if(!settings.toolsOnlineAI)return json('Online AI is disabled by your administrator',403);}catch{return json('Cannot verify workspace settings',503);}
 let payload;try{payload=buildRequest(await readJson(req,5_900_000));}catch(e){return json(e.tooLarge?'Input too large':e.message,e.tooLarge?413:400);}
 try{const r=await fetch(payload.url,{method:'POST',headers:{Authorization:'Bearer '+key,Accept:'image/*'},body:payload.form,redirect:'error',signal:AbortSignal.timeout(25000)});if(!r.ok){await r.body?.cancel();return json(({401:'Provider rejected API key',402:'Provider credits insufficient',403:'Provider refused the request',429:'Provider rate limit reached'})[r.status]||'AI provider rejected the request; check image and parameters',r.status===429?429:422);}if(!['image/png','image/jpeg','image/webp'].includes((r.headers.get('content-type')||'').split(';')[0])){await r.body?.cancel();return json('Unexpected provider response',502);}const reader=r.body.getReader();let size=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>12*1024*1024){await reader.cancel();return json('AI result exceeds download limit',502);}chunks.push(value);}return new Response(Buffer.concat(chunks),{headers:{...headers,'Content-Type':r.headers.get('content-type')}});}catch{return json('Provider request failed or timed out. Check provider usage before retrying.',502);}
};
export const config={path:'/api/image-ai'};

export default req=>withPlatformDiagnostics('image-ai',req,handle);
