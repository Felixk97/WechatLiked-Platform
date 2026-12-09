import test from 'node:test';
import assert from 'node:assert/strict';
import {renameWorkingSheet,moveWorkingSheet,createWorkingHistory} from '../public/studio/report-workbook.mjs';
import {calculateWorkingBook} from '../public/studio/formula.mjs';
const state=(v,formulas=[])=>({rows:[['A','B','C'],[v,'','']],formulas:new Map(formulas),formats:new Map(),widths:new Map(),history:createWorkingHistory()});
test('rename rewrites explicit references across workbook and keeps text literals, local and other references intact',()=>{
 const first=state(5,[['1:1','=Sheet1!A2*2']]),other=state('00123',[['1:1',"='sHeEt1'!$A$2+Sheet1!B2"],['1:2','=IF(TRUE,"Sheet1!A2",Sheet1!A2)']]);first.history.push(first.rows,first.formulas);
 const book=new Map([['Sheet1',first],['Other',other]]),next=renameWorkingSheet(book,'Sheet1',"Dec O'Brien");
 assert.deepEqual([...next.keys()],["Dec O'Brien",'Other']);assert.equal(next.get('Other').formulas.get('1:1'),"='Dec O''Brien'!$A$2+'Dec O''Brien'!B2");assert.equal(next.get('Other').formulas.get('1:2'),`=IF(TRUE,"Sheet1!A2",'Dec O''Brien'!A2)`);assert.equal(calculateWorkingBook(next).get('Other').get('1:1'),15);assert.equal(calculateWorkingBook(next).get('Other').get('1:2'),'Sheet1!A2');assert.equal(next.get('Other').rows[1][0],'00123');assert.equal(book.get('Sheet1').formulas.get('1:1'),'=Sheet1!A2*2');assert.equal(next.get("Dec O'Brien").history.undo([],new Map()),null);
 assert.throws(()=>renameWorkingSheet(book,'Sheet1','other'),/exists/);assert.throws(()=>renameWorkingSheet(book,'Sheet1','Bad!Name'),/valid/);assert.throws(()=>renameWorkingSheet(book,'Sheet1','[Bad]'),/valid/);
});
test('renaming is atomic if formula length grows too much; case-only changes work',()=>{
 const source=state(2,[['1:1','='+Array(22).fill('Sheet1!A2').join('+')]]),book=new Map([['Sheet1',source]]);assert.throws(()=>renameWorkingSheet(book,'Sheet1','A very long worksheet name'),/length/);assert.equal(book.get('Sheet1'),source);assert.ok(renameWorkingSheet(book,'Sheet1','sheet1').has('sheet1'));
});
test('worksheet ordering preserves state and does not affect named references',()=>{
 const a=state(4),b=state(5,[['1:1','=A!A2+1']]),book=new Map([['A',a],['B',b]]);const moved=moveWorkingSheet(book,'B',-1);assert.deepEqual([...moved.keys()],['B','A']);assert.equal(moved.get('A'),a);assert.equal(calculateWorkingBook(moved).get('B').get('1:1'),5);assert.equal(moveWorkingSheet(moved,'B',-1),moved);assert.throws(()=>moveWorkingSheet(book,'X',1));
});
