import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function tally(){const s=read('public/sample-tally/app.js'),status=[];let calls=0,locks=0;const ctx={navigator:{onLine:true},code:'a',cryptoKey:{},batch:'b',scanBusy:false,busy:false,pend:false,flushQueue:async()=>{},api:async()=>{calls++;return {role:'staff',v:'1',generation:'g',archived:false,people:[],got:[],details:{}}},v:'1',eventVersions:{},generation:'g',archived:false,role:'staff',base:[],gotSet:new Set(),det:{},ev:[],labels:{},notes:{},audit:[],caches:{},structuredClone,saveQ:async()=>{},applyQueue(){},merge(){},render(){},lastSync:0,setSync:(...a)=>status.push(a),isNet:()=>false,lockAccess:()=>locks++};vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf('let offlineCacheDirty=false;'),s.indexOf('const pk = p =>')),ctx);return {ctx,status,load:()=>vm.runInContext('load()',ctx),calls:()=>calls,locks:()=>locks};}
test('Tally does not fetch old event after access changes during queue flush',async()=>{const f=tally();f.ctx.flushQueue=async()=>{f.ctx.cryptoKey=null};await f.load();assert.equal(f.calls(),0);assert.equal(f.ctx.busy,false);});
test('Tally ignores late response from replaced encryption session',async()=>{const f=tally();f.ctx.api=async()=>{f.ctx.cryptoKey=null;return {role:'admin',v:'2',generation:'other',people:[{name:'old'}]}};await f.load();assert.equal(f.ctx.role,'staff');assert.equal(f.ctx.generation,'g');assert.equal(f.ctx.base.length,0);});
test('Tally ignores late authorization error after session changes',async()=>{const f=tally();f.ctx.api=async()=>{f.ctx.cryptoKey=null;throw Object.assign(Error('expired'),{status:403})};await f.load();assert.equal(f.locks(),0);assert.equal(f.ctx.busy,false);});
test('QR print reads current width, rejects invalid widths and blocks a changed payload',()=>{
 const s=read('public/studio/more.mjs'),a=s.indexOf("el('bulkprint',()=>{"),b=s.indexOf(');return}',a);
 const producers=s.slice(s.indexOf('function currentBatchBasis()'),s.indexOf('function clearBatch()'));
 let handler,width=60,prints=0;
 const changes=[],cl={add(){},remove(){},toggle(){}};
 const fields={bulktext:{value:'Fictional-A'},type:{value:'qr'},color:{value:'#000000'},
  'label-paper':{value:'a4'},logo:{files:[]},'label-caption':{checked:true},
  'label-sheet':{style:{setProperty:(...a)=>changes.push(a),removeProperty(){}},classList:cl}};
 const linearConfig=s.match(/const linearBarHeight=\d+,linearMargin=\d+;/)?.[0];
 assert.ok(linearConfig);
 vm.runInNewContext(linearConfig+'let batchBasisRecord=null;'+producers+'batchBasisRecord=currentBatchBasis();'+s.slice(a,b+1),
  {el:(_,f)=>handler=f,onsiteMode:false,batchGenerating:false,batch:[{qr:true}],val:id=>fields[id]?.value,
   number:id=>id==='labelw'?width:2,$:id=>fields[id],document:{body:{classList:cl}},window:{print(){prints++}}});
 handler();assert.deepEqual(changes[0],['--label-width','60mm']);
 width=100;assert.throws(()=>handler(),/valid print/);
 width=60;fields.bulktext.value='Fictional-B';assert.throws(()=>handler(),/Generate the batch again/);
 assert.equal(prints,1);
});
test('offline preparation reports downloaded and reused counts without skipping integrity checks',async()=>{const s=read('public/sw.js'),a=s.indexOf('async function prepare('),b=s.indexOf('// Remove selected',a),progress=[],writes=[];const ctx={PACK:'test',caches:{open:async()=>({match:async p=>p==='a'?{}:null,put:async p=>writes.push(p)})},paths:()=>['a','b'],verified:async(p,r)=>!!r,fetch:async()=>({ok:true,type:'basic',headers:{get:()=> 'text/javascript'}}),status:async()=>({excel:true})};vm.createContext(ctx);vm.runInContext(s.slice(a,b),ctx);const result=await ctx.prepare(['excel'],{postMessage:m=>progress.push(m)});assert.equal(result.excel,true);assert.deepEqual(writes,['b']);assert.equal(progress[0].reused,1);assert.equal(progress[1].downloaded,1);assert.equal(progress[1].reused,1);});
