import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../public/studio/studio.mjs',import.meta.url),'utf8');
function env(auto=true){
 const nodes=new Map(), events=[], revoked=[], timers=[];let seq=0;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{id,checked:id==='auto-clean'?auto:false,hidden:false,value:'',textContent:'',disabled:false,setAttribute(){},removeAttribute(){},addEventListener(n,f){this[n]=f},replaceChildren(){this.empty=true}});return nodes.get(id)};
 const file={type:'file',value:'dummy.pdf'},input={type:'text',value:'secret'},canvas={width:100,height:100};
 const document={querySelectorAll(s){return s.includes('textarea')?[file,input]:s.includes('canvas')?[canvas]:[]},dispatchEvent(e){events.push(e.type)},body:{classList:{remove(){}}},createElement(){return{click(){events.push('download')}}}};
 const code=src.slice(src.indexOf('function revoke(u)'),src.indexOf('const canvas=(w,h)'));
 const context=vm.createContext({document,Event,Blob,URL:{createObjectURL:()=>`blob:${++seq}`,revokeObjectURL:u=>revoked.push(u)},setTimeout:fn=>{timers.push(fn)},clearTimeout(){},addEventListener(){},confirm:()=>true,location:{reload(){}},$:node,offlineHost:false,policy:{}});
 vm.runInContext(`const sessionUrls=new Set(),downloadUrls=new Set(),cleanups=new Set();let ended=false,previewLocked=false,finishAfterAction=false,idleTimer;${code};globalThis.api={endSession,download,sessionUrl,el,cleanups,markUnsaved(){hasUnsavedDownloadWork=()=>true},get ended(){return ended}}`,context);
 return {api:context.api,node,file,input,canvas,events,revoked,timers};
}
test('successful export ends workspace, clears file and preview state and retains the download URL briefly',async()=>{const e=env();let clean=0;e.api.cleanups.add(()=>clean++);let preview=e.api.sessionUrl(new Blob(['preview']));e.api.el('export',()=>e.api.download('output','result.pdf','application/pdf'));await e.node('export').click();assert.equal(e.api.ended,true);assert.equal(clean,1);assert.equal(e.file.value,'');assert.equal(e.input.value,'');assert.equal(e.canvas.width,1);assert.equal(e.node('work').empty,true);assert.equal(e.node('session-finished').hidden,false);assert.deepEqual(e.revoked,[preview]);assert.equal(e.events.includes('download'),true);e.timers.forEach(f=>f());assert.equal(e.revoked.length,2);});
test('opt-out keeps workspace open and failed export does not clear inputs',async()=>{let e=env(false);e.api.el('export',()=>e.api.download('x','out.pdf'));await e.node('export').click();assert.equal(e.api.ended,false);assert.equal(e.file.value,'dummy.pdf');e=env();e.api.el('export',()=>{throw Error('failure')});await e.node('export').click();assert.equal(e.api.ended,false);assert.equal(e.file.value,'dummy.pdf');assert.equal(e.node('status').textContent,'failure');});
test('ending while processing blocks export and scrubs after in-flight operation settles',async()=>{const e=env();let resume;let count=0;e.api.cleanups.add(()=>count++);e.api.el('export',async()=>{await new Promise(r=>resume=r);e.api.download('x','out.pdf')});let done=e.node('export').click();e.api.endSession('Workspace cleared.');assert.equal(e.node('work').hidden,true);assert.equal(count,0);resume();await done;assert.equal(count,1);assert.equal(e.events.includes('download'),false);assert.equal(e.node('status').textContent,'');});

test('auto-clean protects unsaved PDF work on derivative downloads but cleans completed exports',async()=>{
 const e=env();e.api.markUnsaved();
 e.api.el('merge',()=>e.api.download('x','merge.pdf','application/pdf'));
 await e.node('merge').click();
 assert.equal(e.api.ended,false);assert.equal(e.file.value,'dummy.pdf');
 assert.match(e.node('status').textContent,/Workspace kept open for unsaved PDF edits or marks\./);
 e.api.el('export',()=>e.api.download('saved','edited.pdf','application/pdf',true));
 await e.node('export').click();
 assert.equal(e.api.ended,true);assert.equal(e.file.value,'');
});
