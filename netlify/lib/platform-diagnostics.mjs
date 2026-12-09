import {persistDiagnostic} from './operations-store.mjs';
import {randomUUID} from 'node:crypto';
const allowed=new Set(['apps','status','image-ai','sync']);
export async function withPlatformDiagnostics(component,req,handler,{log=console.error,id=randomUUID,clock=Date.now,persist=persistDiagnostic}={}){
 const start=clock();let response;try{response=await handler(req)}catch{response=new Response(JSON.stringify({error:'Service unavailable'}),{status:503,headers:{'content-type':'application/json','cache-control':'no-store'}})}
 if(response.status<500)return response;
 const reference=id();const event={component:allowed.has(component)?component:'unknown',status:response.status,reference,elapsedMs:Math.max(0,clock()-start)};log(JSON.stringify(event));try{await persist(event)}catch{};
 const headers=new Headers(response.headers);headers.set('x-support-reference',reference);headers.set('cache-control','no-store');return new Response(response.body,{status:response.status,headers});
}
