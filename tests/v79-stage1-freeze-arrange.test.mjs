import test from 'node:test';
import assert from 'node:assert/strict';
import {arrangeCheckedLayers} from '../public/studio/design-core.mjs';
const layer=(id,x,y,extra={})=>({id,x,y,w:20,h:10,rotation:0,group:'',...extra});
test('checked alignment uses the first checked layer without creating a group',()=>{
 const input=[layer(1,10,30),layer(2,40,50),layer(3,90,100),layer(4,25,70,{group:'existing'})];
 const result=arrangeCheckedLayers(input,[2,1],'left');
 assert.equal(result[0].x,40);assert.equal(result[1].x,40);assert.equal(result[0].y,30);assert.equal(result[0].group,'');assert.equal(result[2],input[2]);assert.equal(result[3],input[3]);assert.equal(input[0].x,10);
});
test('checked spacing uses visual gaps; protected and grouped layers rejected',()=>{
 const input=[layer(1,0,0),layer(2,30,0),layer(3,100,0)];
 const result=arrangeCheckedLayers(input,[1,2,3],'gap-x');assert.deepEqual(result.map(l=>l.x),[0,50,100]);assert.ok(result.every(l=>!l.group));
 assert.throws(()=>arrangeCheckedLayers(input,[1,2],'gap-x'),/three/);
 assert.throws(()=>arrangeCheckedLayers([input[0],{...input[1],locked:true}],[1,2],'left'),/unlocked/);
 assert.throws(()=>arrangeCheckedLayers([input[0],{...input[1],group:'g'}],[1,2],'left'),/ungrouped/);
 assert.throws(()=>arrangeCheckedLayers(input,[1,99],'left'),/ungrouped/);
});
