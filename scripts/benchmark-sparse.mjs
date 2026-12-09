// Fictional workload; no real ExcelJS object graph or device-browser claims.
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {extractWorksheetRows} from '../public/studio/workload-core.mjs';
const height=10000,width=40;
function sheetFixture(){let allocated=0;const rows=new Map();for(let i=1;i<=height;i+=10)rows.set(i,new Map([[1,{text:String(i).padStart(6,'0')}],[40,{text:'Fictional'}]]));const wrap=r=>({findCell:j=>r.get(j),getCell(j){if(!r.has(j)){allocated++;r.set(j,{text:''})}return r.get(j)}});return {sheet:{rowCount:height,columnCount:width,findRow:i=>rows.has(i)?wrap(rows.get(i)):undefined,getRow(i){if(!rows.has(i))rows.set(i,new Map());return wrap(rows.get(i))}},allocated:()=>allocated};}
async function measure(sparse){const f=sheetFixture(),start=performance.now();const rows=await extractWorksheetRows(f.sheet,c=>c.text,{sparse,yieldTask:async()=>{}});return {rows,ms:Math.round((performance.now()-start)*100)/100,allocatedEmptyCells:f.allocated()};}
const dense=await measure(false),sparse=await measure(true);assert.deepEqual(sparse.rows,dense.rows);const report={workload:{rows:height,columns:width,cells:height*width},dense:{ms:dense.ms,allocatedEmptyCells:dense.allocatedEmptyCells},sparse:{ms:sparse.ms,allocatedEmptyCells:sparse.allocatedEmptyCells},identical:true,limitations:'Synthetic worksheet adapter; elapsed times are single runs, not real XLSX or device benchmarks.'};console.log(JSON.stringify(report,null,2));await writeFile('benchmark-sparse.json',JSON.stringify(report,null,2)+'\n');
