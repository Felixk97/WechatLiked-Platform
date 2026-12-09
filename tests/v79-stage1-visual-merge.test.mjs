import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visibleWorkingMergeMap} from '../public/studio/report-workbook.mjs';
const rows=[['Title','',''],['','',''],['x','','']];
const merges=[{r0:0,c0:0,r1:1,c1:1}];
test('visible merges map all cells to a shared anchor only when entirely visible',()=>{
 const m=visibleWorkingMergeMap(rows,new Map(),merges,[0,1,2],[0,1,2]);assert.equal(m.size,4);assert.deepEqual(m.get('1:1'),merges[0]);
 assert.equal(visibleWorkingMergeMap(rows,new Map(),merges,[0,2],[0,1,2]).size,0);
 assert.equal(visibleWorkingMergeMap(rows,new Map(),merges,[0,1,2],[0,2]).size,0);
});
test('visual merges fail open to the regular grid on data or formula conflicts',()=>{
 const conflict=rows.map(r=>r.slice());conflict[1][1]='Do not hide';
 assert.equal(visibleWorkingMergeMap(conflict,new Map(),merges,[0,1,2],[0,1,2]).size,0);
 assert.equal(visibleWorkingMergeMap(rows,new Map([['1:1','=1+1']]),merges,[0,1,2],[0,1,2]).size,0);
});
test('freeze panes allow complete merges inside a quadrant, but not across a boundary',()=>{
 assert.equal(visibleWorkingMergeMap(rows,new Map(),merges,[0,1,2],[0,1,2],2,2).size,4);
 assert.equal(visibleWorkingMergeMap(rows,new Map(),merges,[0,1,2],[0,1,2],1,2).size,0);
 assert.equal(visibleWorkingMergeMap(rows,new Map(),merges,[0,1,2],[0,1,2],2,1).size,0);
 const lower=[{r0:1,c0:1,r1:2,c1:2}];
 assert.equal(visibleWorkingMergeMap(rows,new Map(),lower,[0,1,2],[0,1,2],1,1).size,4);
});
