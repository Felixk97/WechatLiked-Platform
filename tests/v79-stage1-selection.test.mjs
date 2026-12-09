import test from 'node:test';
import assert from 'node:assert/strict';
import {planWorkingNumberSeries} from '../public/studio/report-workbook.mjs';
test('number sequences support positive, negative and constant steps without changing the source',()=>{
 const rows=[['No.'],['2'],['4'],[''],['']];assert.deepEqual(planWorkingNumberSeries(rows,new Map(),'A2:A5','down').changes,[{r:3,c:0,value:'6'},{r:4,c:0,value:'8'}]);assert.equal(rows[3][0],'');
 assert.deepEqual(planWorkingNumberSeries([['a','b','c','d'],['3','0','','']],new Map(),'D2:A2','right').changes,[{r:1,c:2,value:'-3'},{r:1,c:3,value:'-6'}]);
 assert.equal(planWorkingNumberSeries([['x'],['-1'],['-1'],['']],new Map(),'A2:A4','down').changes[0].value,'-1');
});
test('number sequences reject identifiers, formulas, nonblank destinations and overflow',()=>{
 assert.throws(()=>planWorkingNumberSeries([['x'],['001'],['002'],['']],new Map(),'A2:A4','down'),/leading zeroes/);
 assert.throws(()=>planWorkingNumberSeries([['x'],['1'],['2'],['X']],new Map(),'A2:A4','down'),/blank/);
 assert.throws(()=>planWorkingNumberSeries([['x'],['1'],['2'],['']],new Map([['1:0','=1']]),'A2:A4','down'),/formulas/);
 assert.throws(()=>planWorkingNumberSeries([['x'],['9007199254740990'],['9007199254740991'],['']],new Map(),'A2:A4','down'),/safe integer range/);
 assert.throws(()=>planWorkingNumberSeries([['x','y'],['1','2'],['3','4'],['','']],new Map(),'A2:B4','down'),/one data column/);
});
