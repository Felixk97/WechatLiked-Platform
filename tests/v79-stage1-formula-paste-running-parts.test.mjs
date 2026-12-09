import test from 'node:test';
import assert from 'node:assert/strict';
import {copyWorkingFormulaRange,planWorkingFormulaPaste} from '../public/studio/report-workbook.mjs';
import {wordRunningPart} from '../public/studio/data.mjs';
test('opt-in clipboard shifts relative references both ways and preserves literal identifiers',()=>{
 const rows=Array.from({length:8},()=>Array(5).fill(''));rows[3][2]='00123';rows[3][3]='10';const formulas=new Map([['3:3','=B4+$A$2']]);const styles=new Map([['3:3',{bold:true}]]);const clip=copyWorkingFormulaRange(rows,formulas,styles,'C4:D4');const plan=planWorkingFormulaPaste(rows,formulas,styles,'B2',clip,['Sheet1'],299);assert.equal(plan.changes[0].value,'00123');assert.deepEqual(plan.expressions,[{r:1,c:2,formula:'=A2+$A$2'}]);assert.equal(plan.formats.get('1:2').bold,true);assert.equal(rows[1][2],'');assert.equal(formulas.size,1);assert.throws(()=>planWorkingFormulaPaste(rows,formulas,styles,'C4',clip,['Sheet1'],299),/empty destination/);assert.throws(()=>planWorkingFormulaPaste(rows,formulas,styles,'B2',clip,['Sheet1'],0),/300/);assert.throws(()=>planWorkingFormulaPaste(rows,formulas,styles,'B1',clip,['Sheet1'],299),/heading row/);assert.throws(()=>planWorkingFormulaPaste(rows,formulas,styles,'A2',clip,['Sheet1'],299),/bounds/);
});
test('header/footer parts escape user text and contain native PAGE field only in footer',()=>{
 const header=wordRunningPart('header','A & B <test>','left');assert.match(header,/<w:hdr /);assert.match(header,/A &amp; B &lt;test&gt;/);assert.match(header,/w:val="left"/);assert.doesNotMatch(header,/fldSimple/);const footer=wordRunningPart('footer','Private','right',true);assert.match(footer,/<w:ftr /);assert.match(footer,/w:instr=" PAGE "/);assert.match(footer,/Private/);assert.throws(()=>wordRunningPart('footer','x','bad'),/Invalid/);
});
