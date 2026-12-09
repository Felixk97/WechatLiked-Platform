import test from 'node:test';
import assert from 'node:assert/strict';
import {planWorkingMerge,validateWorkingMerges,workingMergeAddress,applyWorkingMerges,createWorkingHistory,duplicateWorkingSheet,workingBookWorkbook} from '../public/studio/report-workbook.mjs';
const rows=()=>[['Heading','',''],['00123','',''],['','','']];
test('merge layout is non-destructive and refuses overlapping or nonempty covered cells',()=>{
 const r=rows(),f=new Map(),m=planWorkingMerge(r,f,[],'C1:A1');assert.equal(workingMergeAddress(m[0]),'A1:C1');assert.deepEqual(r,rows());assert.throws(()=>planWorkingMerge(r,f,m,'B1:B2'),/overlap/);assert.throws(()=>planWorkingMerge(r,f,[],'B2:B2'),/2–5,000/);assert.throws(()=>planWorkingMerge(r,f,[],'A1:A2'),/empty/);f.set('0:2','=A2');assert.throws(()=>validateWorkingMerges(r,f,m),/no formula/);f.clear();r[0][1]='0';assert.throws(()=>validateWorkingMerges(r,f,m),/Clear the conflict/);
});
test('merge layouts survive independent worksheet duplication and undo/redo',()=>{
 const r=rows(),f=new Map(),h=createWorkingHistory(),m=planWorkingMerge(r,f,[],'A1:C1');h.push(r,f,new Map(),new Map(),[]);const undo=h.undo(r,f,new Map(),new Map(),m);assert.deepEqual(undo.merges,[]);assert.deepEqual(h.redo(r,f,new Map(),new Map(),[]).merges,m);
 const state={rows:r,formulas:f,formats:new Map(),widths:new Map(),merges:m};const copy=duplicateWorkingSheet(new Map([['Sheet1',state]]),'Sheet1');copy.state.merges[0].c1=1;assert.equal(m[0].c1,2);
});
test('native merge export uses one-based coordinates and rejects conflicts before writing',async()=>{
 let calls=[];class Workbook{constructor(){this.calcProperties={};this.xlsx={writeBuffer:async()=>calls};}addWorksheet(name){return {addRow(){},getCell(){return {}},getColumn(){return {}},mergeCells(...args){calls.push([name,...args]);}};}}
 const r=rows(),f=new Map(),m=planWorkingMerge(r,f,[],'A1:C1');const book=new Map([['Sales',{rows:r,formulas:f,merges:m}]]);assert.deepEqual(await workingBookWorkbook(book,Workbook),[['Sales',1,1,1,3]]);calls=[];r[0][2]='do not discard';await assert.rejects(()=>workingBookWorkbook(book,Workbook),/empty/);assert.deepEqual(calls,[]);
});
