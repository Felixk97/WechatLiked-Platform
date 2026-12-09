import test from 'node:test';
import assert from 'node:assert/strict';
import {transposeWorkingClipboard,copyWorkingRange,planWorkingRangePaste} from '../public/studio/report-workbook.mjs';
test('private clipboard transpose preserves values and styles without mutating source',()=>{
 const rows=[['00123','00234','00345'],['10','20','30'],['','',''],['','',''],['','','']];const f=new Map(),s=new Map([['0:1',{bold:true}]]);const clip=copyWorkingRange(rows,f,s,'A1:C2');const t=transposeWorkingClipboard(clip);assert.deepEqual(t.values,[['00123','10'],['00234','20'],['00345','30']]);assert.equal(t.styles[1][0].bold,true);assert.equal(clip.values[0].length,3);const plan=planWorkingRangePaste(rows,f,s,'A3',t);assert.equal(plan.formats.get('3:0').bold,true);assert.equal(plan.changes[4].value,'00345');assert.throws(()=>planWorkingRangePaste(rows,f,s,'A2',t),/empty destination/);assert.throws(()=>transposeWorkingClipboard(null),/Copy a range/);
});
