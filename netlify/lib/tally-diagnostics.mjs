import {persistDiagnostic} from './operations-store.mjs';
import {randomUUID} from 'node:crypto';
const ROUTES=new Set(['session','batches','issue-pic','access-list','renew-pic','revoke','create','transfer-owner','invite','list','details','stats','scan','upload','assign','unassign','undo','remove','attend','note','archive','restore','clear']);
export async function withTallyDiagnostics(req,handle,{log=console.error,id=randomUUID,clock=Date.now,persist=persistDiagnostic}={}){
 const reference=id(),start=clock();let response;
 try{response=await handle(req)}catch{response=new Response(JSON.stringify({error:'Service unavailable'}),{status:503,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}})}
 if(response.status>=500){const segment=new URL(req.url).pathname.split('/').pop();const event={component:'sample-tally',reference,route:ROUTES.has(segment)?segment:'unknown',status:response.status,elapsedMs:Math.max(0,clock()-start)};log(JSON.stringify(event));try{await persist(event)}catch{};const headers=new Headers(response.headers);headers.set('x-support-reference',reference);return new Response(response.body,{status:response.status,headers});}
 return response;
}
