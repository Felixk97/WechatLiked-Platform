import test from 'node:test';
import assert from 'node:assert/strict';
import {RELEASE,watchRelease} from '../public/release-notice.mjs';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({online=true,hidden=false,fetcher,timeoutMs}={}){
 const root=new EventTarget(),events=new EventTarget(),network={onLine:online};let notices=0,calls=0,now=0;
 root.hidden=hidden;root.querySelector=()=>({prepend(){notices++}});root.createElement=()=>({setAttribute(){}});
 watchRelease({root,events,network,worker:null,onlineCheck:true,timeoutMs,clock:()=>now,fetcher:async(...args)=>{calls++;return fetcher?fetcher(...args):{ok:true,json:async()=>({version:RELEASE+1})}}});
 return {root,events,network,get notices(){return notices},get calls(){return calls},advance:n=>now+=n};
}
test('returning online checks for an update without reloading or opening another tab',async()=>{const f=fixture({online:false});assert.equal(f.calls,0);f.network.onLine=true;f.events.dispatchEvent(new Event('online'));await settle();assert.equal(f.calls,1);assert.equal(f.notices,1);f.advance(600000);f.events.dispatchEvent(new Event('pageshow'));await settle();assert.equal(f.calls,1);});
test('failed request retries on a later foreground event; concurrent events are deduplicated',async()=>{let tries=0;const f=fixture({fetcher:async()=>{if(++tries===1)throw Error('offline');return {ok:true,json:async()=>({version:RELEASE+1})}}});f.events.dispatchEvent(new Event('pageshow'));await settle();assert.equal(f.calls,1);f.advance(15000);f.root.dispatchEvent(new Event('visibilitychange'));await settle();assert.equal(f.calls,2);assert.equal(f.notices,1);});
test('invalid version is ignored and successful checks are throttled',async()=>{let tries=0;const f=fixture({fetcher:async()=>({ok:true,json:async()=>({version:++tries===1?'999':RELEASE})})});await settle();assert.equal(f.notices,0);f.advance(15000);f.events.dispatchEvent(new Event('online'));await settle();assert.equal(f.calls,2);f.advance(15000);f.events.dispatchEvent(new Event('pageshow'));await settle();assert.equal(f.calls,2);assert.equal(f.notices,0);});
test('hidden documents do not request update metadata',async()=>{const f=fixture({hidden:true});f.events.dispatchEvent(new Event('online'));await settle();assert.equal(f.calls,0);f.root.hidden=false;f.root.dispatchEvent(new Event('visibilitychange'));await settle();assert.equal(f.notices,1);});

test('stalled release request times out and permits a later retry',async()=>{let signal;let tries=0;const f=fixture({timeoutMs:10,fetcher:async(_url,opts)=>{if(++tries===1){signal=opts.signal;return new Promise(()=>{});}return {ok:true,json:async()=>({version:RELEASE+1})};}});await new Promise(r=>setTimeout(r,35));assert.equal(signal.aborted,true);f.advance(15000);f.events.dispatchEvent(new Event('online'));await settle();assert.equal(f.calls,2);assert.equal(f.notices,1);});
test('timed out response cannot publish a stale update',async()=>{let resolve;const f=fixture({timeoutMs:10,fetcher:()=>new Promise(r=>resolve=r)});await new Promise(r=>setTimeout(r,35));resolve({ok:true,json:async()=>({version:RELEASE+1})});await settle();assert.equal(f.notices,0);});
