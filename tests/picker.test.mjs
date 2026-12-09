import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../public/studio/studio.mjs',import.meta.url),'utf8');
function fixture(protectedMode=true){
 const listeners={},global={},nodes=new Map();let now=1000,timer;
 const $=id=>{if(!nodes.has(id))nodes.set(id,{});return nodes.get(id)};
 const document={hidden:false,body:{classList:{add(){},remove(){}}},addEventListener(n,f){(listeners[n]??=[]).push(f)},dispatchEvent(){}};
 const ctx=vm.createContext({document,$,Event,Date:{now:()=>now},setTimeout:f=>{timer=f;return 1},clearTimeout(){},addEventListener:(n,f)=>global[n]=f,parent:{},location:{origin:'https://test'}});
 vm.runInContext(`let ended=false,started=true,previewLocked=false,parentHidden=false,idleTimer;const onCleanup=()=>{};const idleMs=300000;const offlineHost=!${protectedMode};const params={get:k=>k==='private'?'1':null};${src.slice(src.indexOf('let picker=null'),src.indexOf("$('end-preview').onclick"))};globalThis.api={get locked(){return previewLocked},end(){ended=true}}`,ctx);
 const input={matches:()=>true};const emit=(n,e={})=>(listeners[n]??[]).forEach(f=>f(e));
 return {api:ctx.api,open:()=>{emit('pointerdown');emit('click',{isTrusted:true,target:input})},select:(trusted=true)=>emit('change',{isTrusted:trusted,target:input}),cancel:()=>emit('cancel',{isTrusted:true,target:input}),hide:()=>{document.hidden=true;emit('visibilitychange')},show:()=>{document.hidden=false;emit('visibilitychange')},tab:(type)=>global.message({origin:'https://test',source:ctx.parent,data:{type}}),tick:ms=>{now+=ms},idle:()=>timer?.()};
}
test('trusted file picker selection releases only the temporary visibility lock',()=>{const e=fixture();e.open();e.hide();assert.equal(e.api.locked,true);e.select();assert.equal(e.api.locked,true);e.show();assert.equal(e.api.locked,false)});
test('trusted cancel or selection after visibility return resumes the workspace',()=>{const e=fixture();e.open();e.hide();e.show();assert.equal(e.api.locked,true);e.cancel();assert.equal(e.api.locked,false)});
test('normal app switch and synthetic picker events do not resume a locked workspace',()=>{const e=fixture();e.hide();e.show();e.select();assert.equal(e.api.locked,true);const f=fixture();f.open();f.hide();f.show();f.select(false);assert.equal(f.api.locked,true)});
test('parent tab switch, expiry, idle and ended session cannot be auto-unlocked',()=>{let e=fixture();e.open();e.hide();e.tab('studio-hidden');e.tab('studio-visible');e.show();e.select();assert.equal(e.api.locked,true);e=fixture();e.open();e.hide();e.tick(300001);e.select();e.show();assert.equal(e.api.locked,true);e=fixture();e.open();e.hide();e.idle();e.show();e.select();assert.equal(e.api.locked,true);e=fixture();e.open();e.hide();e.api.end();e.select();e.show();assert.equal(e.api.locked,true)});

test("ordinary workspace stays visible on picker, idle and tab changes",()=>{const e=fixture(false);e.open();e.hide();e.show();e.select();e.tab("studio-hidden");e.tab("studio-visible");e.idle();assert.equal(e.api.locked,false);});
