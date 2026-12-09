import test from 'node:test';import assert from 'node:assert/strict';
// Exercise real UI handlers with a minimal DOM and a controllable worker (not real inference).
for(const advanced of [false,true])test(`${advanced?'Advanced':'Basic'} AI: cancel, retry same input, clear and replace without manual prepare`,async()=>{
 const items=new Map(),workers=[];let count=0;const mode=advanced?'deblur':'portrait';
 function el(id){if(items.has(id))return items.get(id);const e={id,disabled:false,hidden:true,value:'',files:[],width:1,height:1,children:[],classList:{add(){},remove(){},contains(){return false}},setAttribute(){},addEventListener(){},removeAttribute(){},replaceChildren(...a){this.children=a;},append(a){this.children.push(a);},getContext(){return {drawImage(){},getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h}}};}};if(id==='model'||id==='mode')e.value=mode;if(id==='quality')e.value='standard';if(id==='file')Object.defineProperty(e,'value',{get(){return this.files.length?'file':'';},set(v){if(!v)this.files=[];}});items.set(id,e);return e;}
 const panel={hidden:true,querySelector:sel=>el(sel)};
 globalThis.document={body:el("body"),getElementById:id=>id==='advanced-panel'?null:el(id),querySelector:sel=>sel==='[data-ai-progress]'?panel:el(sel.replace('#','')),createElement:()=>el('temp'+count++)};
 globalThis.addEventListener=()=>{};globalThis.fetch=async()=>({ok:true,json:async()=>({settings:{toolsBrowserAI:true,privacyMode:'standard'}})});globalThis.createImageBitmap=async()=>({width:20,height:20,close(){}});
 globalThis.Worker=class{constructor(){workers.push(this);}postMessage(m){this.m=m;if(m.action==='prepare')queueMicrotask(()=>this.onmessage({data:{id:m.id,kind:'result',value:true}}));}terminate(){this.terminated=true;}};
 const path=advanced?'advanced':'local';await import(`../public/image-local/${path}.mjs`);await new Promise(r=>setImmediate(r));await el('prepare').onclick();assert.equal(el('file').disabled,false);
 const choose=async(name)=>{el('file').files=[{name,size:100,type:'image/png'}];await el('file').onchange();};
 await choose('one');const start=async()=>{const promise=el('run').onclick();await new Promise(r=>setImmediate(r));assert.equal(workers.at(-1).m.action,'infer');return {promise};};
 const first=await start();el('button').onclick();await first.promise;assert.equal(workers[0].terminated,true);assert.equal(el('run').disabled,false);assert.equal(el('file').disabled,false);assert.equal(el('download').disabled,true);
 const retry=await start();assert.equal(workers.length,2);el('button').onclick();await retry.promise;
 el('clear').onclick();assert.equal(el('file').disabled,false);assert.equal(el('run').disabled,true);await choose('two');assert.equal(el('run').disabled,false);
 const replacement=await start();assert.equal(workers.length,3);el('button').onclick();await replacement.promise;assert.equal(el('file').disabled,false);
});
