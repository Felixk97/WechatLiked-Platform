import test from 'node:test';import assert from 'node:assert/strict';
import {createWorkingHistory} from '../public/studio/report-workbook.mjs';
import {dragRotation} from '../public/studio/design-core.mjs';
test('Excel history restores column widths and snapshots do not alias',()=>{const h=createWorkingHistory(),rows=[['A'],['B']],f=new Map(),s=new Map(),w=new Map([[0,120]]);h.push(rows,f,s,w);w.set(0,200);const prior=h.undo(rows,f,s,w);assert.equal(prior.widths.get(0),120);prior.widths.set(0,140);assert.equal(h.redo(rows,f,s,prior.widths).widths.get(0),200);});
test('Rotation drag normalizes angles and supports 15-degree snapping',()=>{assert.equal(dragRotation(0,-Math.PI/2,0),90);assert.equal(dragRotation(170,0,Math.PI/6),-160);assert.equal(dragRotation(0,0,22*Math.PI/180,true),15);assert.throws(()=>dragRotation(NaN,0,0),/geometry/);});
