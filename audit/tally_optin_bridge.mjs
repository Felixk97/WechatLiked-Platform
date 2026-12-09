// Synthetic in-process backend; stdin/stdout transport avoids binding a network port.
import {createInterface} from 'node:readline';
import {createAccessHandler} from '../netlify/lib/tally-access.mjs';
const handler=createAccessHandler({adminCode:'synthetic-admin-2026'});
for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
 try{const {url,method,headers,body}=JSON.parse(line);const u=new URL(url);if(u.origin!=='https://tally-fixture.invalid')throw Error('Synthetic fixture only');const res=await handler(new Request(url,{method,headers,...(method==='POST'?{body}:{})}));console.log(JSON.stringify({status:res.status,body:await res.text()}));}
 catch(e){console.log(JSON.stringify({status:500,body:JSON.stringify({error:e.message})}));}
}
