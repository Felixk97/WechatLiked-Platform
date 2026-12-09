import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planDeletedWorkingRowLayout} from '../public/studio/report-workbook.mjs';
test('delete row remaps only lower heights and merges and safely clears intersections',()=>{
 const heights=new Map([[0,32],[2,25],[3,48],[7,90]]);
 const merges=[{r0:0,r1:1,c0:0,c1:1},{r0:1,r1:4,c0:2,c1:3},{r0:4,r1:6,c0:0,c1:2}];
 const original=structuredClone(merges);
 const styles=new Map([['0:1',{bold:true}],['2:1',{fill:'#ffee77'}],['3:1',{numFmt:'dd/mm/yyyy'}],['6:2',{italic:true}]]);
 const untouchedStyles=structuredClone(styles);
 const result=planDeletedWorkingRowLayout(2,heights,merges,styles);
 assert.deepEqual([...result.formats],[['0:1',{bold:true}],['2:1',{numFmt:'dd/mm/yyyy'}],['5:2',{italic:true}]]);
 assert.deepEqual(styles,untouchedStyles);
 assert.deepEqual([...result.rowHeights],[[0,32],[2,48],[6,90]]);
 assert.deepEqual(result.merges,[merges[0],{...merges[2],r0:3,r1:5}]);
 assert.equal(result.removed,1);
 assert.deepEqual(merges,original);
 assert.equal(heights.get(2),25);
});
