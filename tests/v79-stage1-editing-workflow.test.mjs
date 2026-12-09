import test from 'node:test';
import assert from 'node:assert/strict';
import {planWorkingFill} from '../public/studio/report-workbook.mjs';
import {snapPositionWithGuides} from '../public/studio/design-core.mjs';
test('fill down/right repeats literal source values, normalizes reversed addresses and preserves identifiers',()=>{
 const rows=[['A','B','C'],['00123','X','old'],['other','Y','Z']];
 assert.deepEqual(planWorkingFill(rows,new Map(),'B3:A2','down').changes,[{r:2,c:0,value:'00123'},{r:2,c:1,value:'X'}]);
 assert.deepEqual(planWorkingFill(rows,new Map(),'A2:C2','right').changes,[{r:1,c:1,value:'00123'},{r:1,c:2,value:'00123'}]);
 assert.deepEqual(rows[2],['other','Y','Z']);
 assert.throws(()=>planWorkingFill(rows,new Map([['1:0','=B2']]),'A2:A3','down'),/live formulas/);
 assert.throws(()=>planWorkingFill(rows,new Map([['2:0','=B2']]),'A2:A3','down'),/live formulas/);
 assert.throws(()=>planWorkingFill(rows,new Map(),'A2:B2','down'),/two rows/);
 assert.throws(()=>planWorkingFill(rows,new Map(),'A2:D3','right'),/outside/);
 assert.deepEqual(planWorkingFill([['=literal'],['old']],new Map(),'A1:A2','down').changes,[{r:1,c:0,value:'=literal'}]);
});
test('rotated object visual bounds snap to neighbours, report guides and ignore hidden objects',()=>{
 const l={id:1,x:39,y:19,w:20,h:10,rotation:90},other={id:2,x:50,y:70,w:30,h:20,rotation:90};
 const a=snapPositionWithGuides(l,200,200,[l,other],2);assert.equal(a.x,40);assert.equal(a.guideX,55);assert.equal(a.guideY,null);
 const b=snapPositionWithGuides(l,200,200,[l,{...other,hidden:true}],2);assert.equal(b.x,39);assert.equal(b.guideX,null);
});
