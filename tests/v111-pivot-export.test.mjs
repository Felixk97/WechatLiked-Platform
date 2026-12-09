import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exportNativePivotSnapshot,nativePivotParts,nativeMatrixParts,nativeMultiMeasureParts,nativeMultiMatrixParts} from '../public/studio/native-pivot.mjs';
import {visibleMergeMetadata} from '../public/studio/report-workbook.mjs';
import {startExcelExport} from '../public/studio/workload-core.mjs';
const rows=[['Company','Region','Sales','Cost'],['A','North',12,4],['B','South',5,2],['A','South',8,3],['A','North',1,1]];
class CaptureZip{constructor(){this.parts={};}file(n,b){this.parts[n]=b;}async generateAsync(options){assert.deepEqual(options,{type:'uint8array',compression:'DEFLATE'});return this.parts;}}
for(const [kind,payload,expected] of [
 ['native-pivot',{groupCol:0,valueCol:2,aggregation:'sum'},()=>nativePivotParts(rows,0,2,'sum')],
 ['native-matrix',{rowCol:0,columnCol:1,valueCol:2,aggregation:'average'},()=>nativeMatrixParts(rows,0,1,2,'average')],
 ['native-multi',{groupCol:0,valueCols:[2,3],aggregation:['sum','max']},()=>nativeMultiMeasureParts(rows,0,[2,3],['sum','max'])],
 ['native-multi-matrix',{rowCol:0,columnCol:1,valueCols:[2,3],aggregation:['count','min']},()=>nativeMultiMatrixParts(rows,0,1,[2,3],['count','min'])]
])test(`${kind}: worker route retains exact OOXML parts`,async()=>assert.deepEqual(await exportNativePivotSnapshot(kind,{rows,...payload},CaptureZip),expected()));
test('invalid pivot operations and invalid columns reject',async()=>{await assert.rejects(exportNativePivotSnapshot('unknown',{rows},CaptureZip),/Unsupported/);await assert.rejects(exportNativePivotSnapshot('native-pivot',{rows,groupCol:0,valueCol:0},CaptureZip),/distinct/);});
test('native export cancellation rejects and ignores late result',async()=>{let sent,terminated=0;const w={postMessage(x){sent=structuredClone(x);},terminate(){terminated++;}};const job=startExcelExport('native-pivot',{rows,groupCol:0,valueCol:2},{factory:()=>w});assert.equal(sent.kind,'native-pivot');job.cancel();w.onmessage({data:{type:'result',bytes:Uint8Array.of(1)}});await assert.rejects(job.promise,/cancelled/);assert.equal(terminated,1);});
test('visible merge metadata matches former lookup across frozen and partial windows',()=>{const merges=[{r0:0,r1:2,c0:0,c1:2},{r0:10,r1:30,c0:4,c1:7},{r0:30,r1:35,c0:7,c1:12},{r0:100,r1:110,c0:20,c1:25}];const rs=[0,1,20,21,30,31],cs=[0,1,5,7,8,9];const index=visibleMergeMetadata(merges,rs,cs);for(const r of rs)for(const c of cs)assert.equal(index.get(r+':'+c),merges.find(m=>r>=m.r0&&r<=m.r1&&c>=m.c0&&c<=m.c1));assert.equal(visibleMergeMetadata([],rs,cs).size,0);});
test('native export worker uses local ZIP and all modes share existing cancel path',()=>{const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const worker=read('public/studio/excel-export-worker.js'),ui=read('public/studio/more.mjs');assert.match(worker,/importScripts\('\.\/vendor\/zip\.js'\)/);assert.match(worker,/exportNativePivotSnapshot\(data.kind,data.payload,self.JSZip\)/);for(const k of ['native-pivot','native-matrix','native-multi','native-multi-matrix'])assert.ok(ui.includes(`nativeExport('${k}'`));assert.match(ui,/exportSnapshot\(kind,\{rows:out,\.\.\.payload\}\)/);assert.match(ui,/cancelExport.onclick=cancelExports;onCleanup\(cancelExports\)/);assert.match(ui,/mergeMetadata.get\(ri\+': '\+j\)|mergeMetadata.get\(ri\+':'\+j\)/);});
