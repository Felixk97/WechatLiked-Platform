import test from 'node:test';
import assert from 'node:assert/strict';
import {openMore} from '../public/studio/more.mjs';

test('scanner success persists, delay stops camera, new scan and privacy exit cancel pending work',async()=>{
 const nodes=new Map(),handlers=new Map(),listeners=new Map(),timers=new Map(),status=[];
 let cleanup,serial=0,stops=0,vibrations=0,code='DEMO-123';
 const stream=()=>({getTracks:()=>[{stop(){stops++}}]});
 const makeNode=()=>({hidden:true,value:'',textContent:'',dataset:{},children:[],videoWidth:192,videoHeight:192,play:async()=>{},setAttribute(){},append(...items){this.children.push(...items)},before(){},after(){},addEventListener(){},querySelector(q){return $(q)},closest(q){return $(this===nodes.get('type')?'type-label':q)}});const $=id=>{if(!nodes.has(id))nodes.set(id,makeNode());return nodes.get(id)};
 const ctx={drawImage(){},getImageData(){return {data:new Uint8ClampedArray(4),width:1,height:1}}};
 const keys=['document','navigator','jsQR','addEventListener','setTimeout','clearTimeout','BarcodeDetector'];
 const previous=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const bind=(k,v)=>Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
 bind('document',{hidden:false,createElement:makeNode,addEventListener:(n,f)=>listeners.set(n,f)});
 bind('navigator',{mediaDevices:{getUserMedia:async()=>stream()},vibrate(){vibrations++}});
 bind('jsQR',()=>code?{data:code}:null);bind('BarcodeDetector',undefined);
 bind('addEventListener',()=>{});bind('setTimeout',(f,ms)=>{timers.set(++serial,{f,ms});return serial});bind('clearTimeout',id=>timers.delete(id));
 try{
 await openMore('codes',{$,say:t=>status.push(t),el:(id,fn)=>handlers.set(id,fn),button:()=>'',field:()=>'',num:()=>'',val:()=>'',number:()=>0,download:()=>{},canvas:()=>({getContext:()=>ctx}),toBlob:async()=>new Blob(),imageFile:async()=>{},script:async()=>{},setup:()=>{},workspaceActive:()=>true,sessionActive:()=>true,onCleanup:f=>cleanup=f});
 await handlers.get('live')();
 assert.equal($('decoded').value,'DEMO-123');assert.equal($('scan-feedback').hidden,false);assert.match($('scan-title').textContent,/Code detected/);assert.equal($('live').textContent,'Scan again');assert.equal($('livevideo').hidden,false);assert.equal(stops,0);assert.equal(vibrations,1);
 const delayed=[...timers.values()][0];assert.equal(delayed.ms,3000);delayed.f();assert.equal(stops,1);assert.equal($('livevideo').hidden,true);assert.equal($('decoded').value,'DEMO-123');assert.equal($('scan-feedback').hidden,false);assert.match($('scan-note').textContent,/Camera stopped/);
 code='SECOND';await handlers.get('live')();const stale=[...timers.values()][0];assert.equal($('decoded').value,'SECOND');code='';await handlers.get('live')();assert.equal($('decoded').value,'');assert.equal($('scan-feedback').hidden,true);assert.equal($('livevideo').hidden,false);stale.f();assert.equal($('livevideo').hidden,false);
 document.hidden=true;listeners.get('visibilitychange')();assert.equal($('livevideo').hidden,true);assert.equal(timers.size,0);cleanup();
 }finally{for(const [k,d] of previous){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}}
});
