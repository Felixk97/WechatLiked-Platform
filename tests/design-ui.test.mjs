import test from 'node:test';import assert from 'node:assert/strict';import {designStudio} from '../public/studio/design.mjs';
// In-memory DOM/canvas doubles: test controller state transitions, not rendering.
test('multipage controller preserves independent layers and supports undo, redo and local project export',async()=>{
 const elements=new Map(),handlers=new Map(),exports=[];let cleanup;
 const ctx=new Proxy({measureText:t=>({width:t.length*10})},{get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
 function element(){return {value:'',checked:false,hidden:false,children:[],dataset:{},setAttribute(){},append(...e){this.children.push(...e)},replaceChildren(){this.children=[]},getContext(){return ctx},getBoundingClientRect(){return {width:400,height:400}},setPointerCapture(){}}}
 const $=k=>{if(!elements.has(k))elements.set(k,element());return elements.get(k)};
 const oldDocument=globalThis.document,oldEvent=globalThis.addEventListener,oldConfirm=globalThis.confirm;
 globalThis.document={createElement:element};globalThis.addEventListener=()=>{};globalThis.confirm=()=>true;
 try{
 await designStudio({$,say:()=>{},el:(id,fn)=>handlers.set(id,fn),button:()=>'',field:()=>'',num:()=>'',download:(data,name)=>exports.push({data,name}),canvas:element,toBlob:async()=>new Blob(),imageFile:async()=>{},script:async()=>{},setup:()=>{},onCleanup:fn=>cleanup=fn,brand:{name:"Example brand",color:"#335577",tagline:"Example tagline"}});
 await handlers.get('d-text')();$('d-content').value='First page';await handlers.get('d-apply')();
 await handlers.get('d-page-add')();assert.equal($('d-page').children.length,2);assert.equal($('d-layers').children.length,0);
 await handlers.get('d-rect')();$('d-page').value='0';$('d-page').onchange();assert.equal($('d-layers').children.length,1);assert.equal($('d-content').value,'First page');
 await handlers.get('d-page-copy')();assert.equal($('d-page').children.length,3);await handlers.get('d-undo')();assert.equal($('d-page').children.length,2);await handlers.get('d-redo')();assert.equal($('d-page').children.length,3);
 await handlers.get('d-save')();const saved=JSON.parse(exports[0].data);assert.equal(saved.version,2);assert.equal(saved.pages.length,3);assert.deepEqual(saved.pages.map(p=>p.layers[0].kind),['text','text','rect']);
 $('d-project').files=[{size:exports[0].data.length,text:async()=>exports[0].data}];await handlers.get('d-open')();assert.equal($('d-page').children.length,3);await handlers.get('d-page-delete')();assert.equal($('d-page').children.length,2);await handlers.get('d-text')();$('d-group').value='Example';await handlers.get('d-apply')();$('d-target-page').value='2';await handlers.get('d-copy-page')();$('d-page').value='1';$('d-page').onchange();assert.equal($('d-layers').children.length,2);$('d-page').value='0';$('d-page').onchange();$('d-brand').value='#335577';$('d-template-kind').value='social';await handlers.get('d-template')();await handlers.get('d-save')();const branded=JSON.parse(exports.at(-1).data);assert.equal(branded.pages[0].H,1080);assert.ok(branded.pages[0].layers.some(l=>l.content==='Example brand'));assert.ok(branded.pages[0].layers.some(l=>l.content.includes('Example tagline')));cleanup();assert.equal($('d-view').width,1);
 }finally{globalThis.document=oldDocument;globalThis.addEventListener=oldEvent;globalThis.confirm=oldConfirm}
});
