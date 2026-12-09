import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAccessHandler} from '../netlify/lib/tally-access.mjs';
import {overviewRows,filterParticipants} from '../public/sample-tally/export-core.mjs';
import {profileColumns,chooseWorksheet,pivotMatrix} from '../public/studio/data.mjs';
const admin='synthetic-v71-administrator';
const state={users:[],events:[],operations:[]};
const handler=createAccessHandler({adminCode:admin,state});
const call=async(code,route,body,event='')=>{const r=await handler(new Request('https://test.invalid/api/sample-tally/'+route,{method:body?'POST':'GET',headers:{'x-code':code,'x-list':event,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));return {http:r.status,...await r.json()}};
test('manager overview uses authoritative counts and owner scoping, with no participant names or barcode details',async()=>{
 const a=await call(admin,'issue-pic',{name:'A'}),b=await call(admin,'issue-pic',{name:'B'});
 const e=await call(a.token,'create',{label:'North',people:[{name:'Private test name',barcode:'0001'},{name:'B',barcode:'0002'},{name:'C',barcode:''}]});
 const f=await call(b.token,'create',{label:'South',people:[{name:'D',barcode:'0003'}]});
 const s=await call(a.token,'list',null,e.event),staff=await call(a.token,'invite',{name:'Staff'},e.event);
 await call(staff.token,'scan',{barcode:'0001',generation:s.generation,op:'scan1'},e.event);
 await call(a.token,'remove',{barcodes:['0002']},e.event);
 await call(b.token,'archive',{},f.event);
 const r=await call(a.token,'event-overview',null,'not-an-event');assert.equal(r.http,200);assert.equal(r.items.length,1);assert.deepEqual(overviewRows(r).totals,{total:3,received:1,missing:1,absent:1,unregistered:1});assert.equal(overviewRows(r).completion,'50.0%');assert(!JSON.stringify(r).includes('Private test name'));assert(!JSON.stringify(r).includes('0001'));
 assert.equal((await call(staff.token,'event-overview',null,e.event)).http,403);assert.equal((await call('invalid','event-overview')).http,401);
 const all=await call(admin,'event-overview');assert.equal(all.items.length,2);assert.equal(overviewRows(all,{status:'archived'}).items[0].id,f.event);assert.equal(overviewRows(all,{query:'NORTH',status:'active'}).items.length,1);assert.equal(overviewRows(all,{query:'other'}).completion,'N/A');
});
test('overview rejects invalid totals and duplicate event identifiers',()=>{const e={id:'e',label:'E',version:'v',archived:false,total:2,received:1,missing:1,absent:0,unregistered:0};assert.throws(()=>overviewRows({asOf:1,items:[{...e,total:3}]}));assert.throws(()=>overviewRows({asOf:1,items:[e,e]}));assert.throws(()=>overviewRows({asOf:1,items:[{...e,unregistered:2}]}));});
test('participant search includes original barcode and scanner, respects filter and sort without changing source',()=>{const rows=[{name:'Zed',barcode:'0010',was:'0001',device:'Staff A',received_at:3},{name:'Amy',barcode:'0002',received_at:1},{name:'Bob',barcode:''}];assert.deepEqual(filterParticipants(rows,{query:'0001 staff',kind:'changed'}),[rows[0]]);assert.deepEqual(filterParticipants(rows,{kind:'unregistered'}),[rows[2]]);assert.deepEqual(filterParticipants(rows,{kind:'waiting',details:{'0002':{pending:true}}}),[rows[1]]);assert.deepEqual(filterParticipants(rows,{sort:'name'}).map(r=>r.name),['Amy','Bob','Zed']);assert.equal(rows[0].name,'Zed');});
test('quality profile distinguishes padded identifiers, blank values and case',()=>{const rows=[['ID','Name'],['0001','A'],['1','a'],['0001','A'],[' ','']];const p=profileColumns(rows);assert.deepEqual(p[1],[1,'ID',4,1,3,2,1,3,2]);assert.deepEqual(p[2],[2,'Name',4,1,3,2,1,0,0]);assert.throws(()=>profileColumns([]));assert.throws(()=>profileColumns(Array.from({length:2001},()=>Array(500).fill('x'))));});
test('worksheet chooser respects exact names and explicit position, errors rather than falling back',()=>{const sheets=[{name:'First'},{name:'March'},{name:'2'}];const w={worksheets:sheets};assert.equal(chooseWorksheet(w),sheets[0]);assert.equal(chooseWorksheet(w,'#2'),sheets[1]);assert.equal(chooseWorksheet(w,'2'),sheets[2]);assert.throws(()=>chooseWorksheet(w,'march'));assert.throws(()=>chooseWorksheet(w,'#99'));});

test('cross-tab distinct counts do not double-count values across groups; percentage totals use signed numeric sum',()=>{const rows=[['Site','Month','ID'],['A','Jan','001'],['A','Feb','001'],['B','Jan','1'],['B','Feb','']];assert.deepEqual(pivotMatrix(rows,0,1,2,'distinct'),[['Site','Jan','Feb','Grand total'],['A',1,1,1],['B',1,0,1],['Grand total',2,1,2]]);const r=[['Site','Month','Amount'],['A','Jan',10],['B','Jan',30]];assert.deepEqual(pivotMatrix(r,0,1,2,'percentGrand'),[['Site','Jan','Grand total'],['A','25.00%','25.00%'],['B','75.00%','75.00%'],['Grand total','100.00%','100.00%']]);assert.equal(pivotMatrix([r[0],['A','Jan',0]],0,1,2,'percentGrand')[1][1],'');});
