import test from 'node:test';
import assert from 'node:assert/strict';
import {transformCheckedLayers} from '../public/studio/design-core.mjs';
import {wordImageDrawingXml} from '../public/studio/data.mjs';
const layers=[{id:1,x:10,y:20,w:20,h:20,rotation:0},{id:2,x:50,y:20,w:20,h:20,rotation:0},{id:3,x:5,y:5,w:2,h:2,rotation:0,locked:true}];
test('independent transforms preserve grouping and unrelated layers',()=>{
 const moved=transformCheckedLayers(layers,[1,2],'move',10,-5);assert.equal(moved[0].x,20);assert.equal(moved[1].y,15);assert.equal(moved[1].x-moved[0].x,40);assert.equal(moved[2],layers[2]);assert.equal(layers[0].x,10);assert.equal(moved[0].group,undefined);
 const scaled=transformCheckedLayers(layers,[1,2],'scale',200);assert.equal(scaled[0].w,40);assert.equal(scaled[1].x-scaled[0].x,80);assert.equal(scaled[0].group,undefined);
 const rotated=transformCheckedLayers(layers,[1,2],'rotate',90);assert.equal(rotated[0].rotation,90);assert.ok(Math.abs(rotated[0].x-rotated[1].x)<1e-9);assert.equal(rotated[2],layers[2]);
 assert.throws(()=>transformCheckedLayers(layers,[1,3],'move',1));assert.throws(()=>transformCheckedLayers(layers,[1,1],'scale',200));assert.throws(()=>transformCheckedLayers(layers,[1,2],'scale',400));assert.throws(()=>transformCheckedLayers(layers,[1,2],'bogus',1));
});
test('inline picture alignment is validated and serialized',()=>{for(const a of ['left','center','right'])assert.ok(wordImageDrawingXml(30,20,a).includes(`w:jc w:val="${a}"`));assert.throws(()=>wordImageDrawingXml(30,20,'bad'));});
