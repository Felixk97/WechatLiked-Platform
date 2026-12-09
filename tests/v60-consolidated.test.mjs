import {test} from 'node:test';
import assert from 'node:assert/strict';
import {settleQueuedScan,scanAcknowledgement} from '../public/sample-tally/export-core.mjs';
import {AIWorkerClient} from '../public/image-local/worker-client.mjs';
import {spreadsheetFormula,shiftFormulaRows} from '../public/studio/formula.mjs';
import {pivotMatrix} from '../public/studio/data.mjs';
import {twoColumnLines} from '../public/studio/advanced-core.mjs';
import {readFile} from 'node:fs/promises';
const record={b:'0000123',op:'synthetic-op',l:'event',g:'generation',t:1000,d:'device'};
test('queue keeps original record and op after storage failure following acknowledgement',async()=>{
 const queue=[record],blocked=[];await assert.rejects(settleQueuedScan({queue,blocked,record,persist:async()=>{throw Error('quota')}}),{code:'QUEUE_PERSIST_FAILED'});assert.deepEqual(queue,[record]);assert.equal(queue[0].op,'synthetic-op');assert.deepEqual(blocked,[]);
});
test('queue moves rejected record into review only after durable write',async()=>{
 let written;const queue=[record],blocked=[];const next=await settleQueuedScan({queue,blocked,record,reason:'Event replaced',persist:async data=>{written=structuredClone(data);assert.equal(queue.length,1)}});assert.deepEqual(next,written);assert.equal(next.blocked[0].op,record.op);assert.equal(next.blocked[0].b,'0000123');assert.equal(next.queue.length,0);
});
test('malformed HTTP acknowledgement never confirms or drops a queued scan',()=>{
 for(const invalid of [null,{}, {status:'ok'}, {status:'dup',received_at:0,name:'Synthetic',device:'D'}])assert.throws(()=>scanAcknowledgement(invalid),{status:503});assert.equal(scanAcknowledgement({status:'unknown'}).status,'unknown');assert.equal(scanAcknowledgement({status:'ok',received_at:1000,name:'Synthetic',device:'D'}).status,'ok');
});
test('AI transfer optimization is explicit and preserves retained original data by default',async()=>{
 const sent=[];const client=new AIWorkerClient(()=>({terminate(){},postMessage(m,transfer){sent.push(transfer);queueMicrotask(()=>this.onmessage({data:{id:m.id,kind:'result',value:true}}));}}));const img={data:new Uint8ClampedArray(16),width:2,height:2};await client.request('infer',{img});assert.deepEqual(sent[0],[]);await client.request('infer',{img},undefined,{transferImage:true});assert.deepEqual(sent[1],[img.data.buffer]);await client.request('infer',{img:{data:img.data.subarray(4)}},undefined,{transferImage:true});assert.deepEqual(sent[2],[]);client.stop();
});
const rows=[['Group','Value','Flag'],['A',2,true],['A',5,false],['B',9,true],['B','',false]];
test('additional formula functions evaluate correctly with numeric, blank and boolean cells',()=>{
 for(const [expr,expected] of [['=COUNTBLANK(B2:B5)',1],['=ISNUMBER(B2)',true],['=ISBLANK(B5)',true],['=ISTEXT(A2)',true],['=SQRT(9)',3],['=POWER(2,4)',16],['=SIGN(-8)',-1],['=EXACT("a","A")',false],['=HLOOKUP("Value",A1:C2,2,FALSE())',2],['=MINIFS(B2:B5,A2:A5,"A")',2],['=MAXIFS(B2:B5,A2:A5,"A")',5],['=MAXIFS(B2:B5,A2:A5,"C")',0]])assert.equal(spreadsheetFormula(rows,expr),expected,expr);
 assert.equal(shiftFormulaRows('=a2+$b$2+"c2"',2),'=a4+$b$2+"c2"');
});
test('formula range budget rejects excessive aggregate work',()=>{
 const big=Array.from({length:1000},()=>Array(100).fill(1));assert.throws(()=>spreadsheetFormula(big,'=SUM(A1:CV1000,A1:CV1000,A1:CV1000)'),/Combined formula range/);
});
test('pivot additional aggregations use real numeric values and grand totals',()=>{
 const data=[['Company','Site','Amount'],['A','KL',2],['A','KL',5],['A','PJ',''],['B','PJ',-1]];
 assert.deepEqual(pivotMatrix(data,0,1,2,'min'),[['Company','KL','PJ','Grand total'],['A',2,'',2],['B','',-1,-1],['Grand total',2,-1,-1]]);
 assert.deepEqual(pivotMatrix(data,0,1,2,'max').at(-1),['Grand total',5,-1,5]);assert.deepEqual(pivotMatrix(data,0,1,2,'countNumeric').at(-1),['Grand total',2,1,3]);
});
test('opt-in two-column conversion keeps spanning heading and column text in reading order',()=>{
 const p=(text,x,width)=>({text,x,width,size:10});const lines=[{y:100,parts:[p('Heading',20,560)]},{y:90,parts:[p('L1',20,100),p('R1',330,100)]},{y:80,parts:[p('L2',20,100),p('R2',330,100)]}];assert.deepEqual(twoColumnLines(lines,600).flatMap(l=>l.parts.map(p=>p.text)),['Heading','L1','L2','R1','R2']);assert.equal(lines[1].parts.length,2);
});
test('V60 wires source changes and keeps legacy security/config defaults',async()=>{
 const read=async p=>readFile(new URL('../'+p,import.meta.url),'utf8');assert.match(await read('public/sample-tally/app.js'),/await settleScan\(q\)/);assert.match(await read('public/image-local/local.mjs'),/transferImage:true/);assert.match(await read('public/studio/studio.mjs'),/columns:\$\('word-columns'\).checked/);assert.match(await read('public/studio/more.mjs'),/Count numeric values/);assert.ok(JSON.parse(await read('public/release.json')).version>=60);
});
