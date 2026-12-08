// Synthetic, source-level workbook benchmark; no browser or ExcelJS performance claim.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.argv[2]||'.');
const {version}=JSON.parse(readFileSync(resolve(root,'public/release.json'),'utf8'));
assert.equal(version,141,'Run on the verified V141 source');
const {spreadsheetFormula}=await import(pathToFileURL(resolve(root,'public/studio/formula.mjs')));
const {extractWorksheetRows}=await import(pathToFileURL(resolve(root,'public/studio/workload-core.mjs')));
const N=50000,W=10,report={version,scope:'Synthetic source calculation and simulated worksheet extraction; not actual XLSX import, browser scrolling or hardware performance',node:process.version,checks:[],productionApproved:false};
async function check(name,fn){const start=performance.now();try{const detail=await fn();report.checks.push({name,status:'PASS',ms:Math.round((performance.now()-start)*100)/100,...detail});}catch(e){report.checks.push({name,status:'FAIL',reason:String(e.message)});}}
const data=Array.from({length:N},(_,i)=>[i+1,i%2===0?'Active':'Other',...Array(8).fill('')]);
await check('50,000-row SUM',()=>{assert.equal(spreadsheetFormula(data,'=SUM(A1:A50000)'),1250025000);return {expected:1250025000};});
await check('50,000-row COUNTIF',()=>{assert.equal(spreadsheetFormula(data,'=COUNTIF(B1:B50000,"Active")'),25000);return {expected:25000};});
await check('50,000-row SUMIFS',()=>{assert.equal(spreadsheetFormula(data,'=SUMIFS(A1:A50000,B1:B50000,"Active")'),625000000);return {expected:625000000};});
await check('50,000-row XLOOKUP',()=>{assert.equal(spreadsheetFormula(data,'=XLOOKUP(50000,A1:A50000,B1:B50000)'), 'Other');});
const mock={rowCount:N,columnCount:W,findRow(r){return {findCell(c){return c<=2?{value:data[r-1][c-1]}:undefined;}};}};
await check('500,000-cell extraction with cooperative yielding',async()=>{let yields=0;const result=await extractWorksheetRows(mock,c=>c.value,{sparse:true,yieldTask:async()=>{yields++;}});assert.equal(result.length,N);assert.deepEqual(result[0],data[0]);assert.deepEqual(result.at(-1),data.at(-1));assert.ok(yields>=30);return {rows:N,cells:N*W,yields};});
await check('Cancellation at first extraction yield',async()=>{let active=true,yields=0;await assert.rejects(extractWorksheetRows(mock,c=>c.value,{sparse:true,active:()=>active,yieldTask:async()=>{yields++;active=false;}}),/File or session changed/);assert.equal(yields,1);return {yields};});
await check('Oversized sheet guard',async()=>{await assert.rejects(extractWorksheetRows(mock,c=>c.value,{dimensions:{height:N,width:W+1},sparse:true}),/too large/);});
await check('Text memory budget guard',async()=>{await assert.rejects(extractWorksheetRows(mock,c=>c.value,{sparse:true,textBudget:{remaining:10}}),/memory safety limit/);});
report.passed=report.checks.filter(c=>c.status==='PASS').length;report.total=report.checks.length;console.log(JSON.stringify(report,null,2));if(report.passed!==report.total)process.exitCode=1;
