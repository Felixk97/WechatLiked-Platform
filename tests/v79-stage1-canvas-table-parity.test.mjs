import test from 'node:test';
import assert from 'node:assert/strict';
import {marqueeLayerIds} from '../public/studio/design-core.mjs';
import {replaceWordTableText} from '../public/studio/data.mjs';
test('marquee includes only fully enclosed eligible rotated layers, independent of drag direction',()=>{
 const base={x:10,y:10,w:20,h:10,rotation:0};const layers=[{...base,id:1},{...base,id:2,locked:true},{...base,id:3,hidden:true},{...base,id:4,group:'g'},{...base,id:5,rotation:90},{...base,id:6,x:90}];
 assert.deepEqual(marqueeLayerIds(layers,0,0,40,40),[1,5]);assert.deepEqual(marqueeLayerIds(layers,40,40,0,0),[1,5]);assert.deepEqual(marqueeLayerIds(layers,10,10,30,20),[1]);assert.throws(()=>marqueeLayerIds(layers,NaN,0,1,1));
});
test('table replace is literal, case optional, nonmutating and length limited',()=>{
 const rows=[['A.b a.b','00123'],['a.b','x']];const result=replaceWordTableText(rows,'a.b','x, "y"');assert.deepEqual(result.rows,[['x, "y" x, "y"','00123'],['x, "y"','x']]);assert.equal(result.count,3);assert.equal(result.cells,2);assert.equal(rows[0][0],'A.b a.b');assert.equal(replaceWordTableText(rows,'a.b','',true).count,2);assert.throws(()=>replaceWordTableText([['a'.repeat(100)]],'a','x'.repeat(201)));assert.throws(()=>replaceWordTableText(rows,'','x'));
});

import {workingRangeStatistics} from '../public/studio/report-workbook.mjs';
test('range statistics uses numeric calculated values and excludes blanks, identifiers and errors',()=>{
 const stats=workingRangeStatistics([['5','00123','2026-12-04'],['-2.5','10','#VALUE!'],['','0','1234567890123456']],new Map([['1:1','=5+5']]),'A1:C3');assert.deepEqual(stats,{count:8,numeric:4,sum:12.5,average:3.125,min:-2.5,max:10});
});
