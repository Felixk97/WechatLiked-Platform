import test from 'node:test';
import assert from 'node:assert/strict';
import {workingRangeContents} from '../public/studio/report-workbook.mjs';
import {findWordText,replaceWordText,csv} from '../public/studio/data.mjs';
test('range snapshot retains values and counts live formulas without modifying input',()=>{
 const rows=[['ID','Value'],['00123','5'],['=bad','']],f=new Map([['1:1','=2+3'],['2:1','=IF(1,"",0)']]);
 const result=workingRangeContents(rows,f,'B3:A2');assert.deepEqual(result.values,[['00123','5'],['=bad','']]);assert.equal(result.formulaCount,2);assert.equal(result.changes.length,4);assert.equal(f.size,2);assert.match(csv(result.values),/"'=bad"/);assert.throws(()=>workingRangeContents(rows,f,'Z9'));assert.throws(()=>workingRangeContents(rows,f,'A1:B1:C1'));assert.throws(()=>workingRangeContents([['x'.repeat(250001)]],new Map(),'A1'));
});
test('Word literal search supports special characters, case sensitivity, wraparound and UTF-16 offsets',()=>{
 const text='😊 A.b a.b A.b';assert.deepEqual(findWordText(text,'A.b'),{start:3,end:6});assert.deepEqual(findWordText(text,'A.b',{from:6,exactCase:true}),{start:11,end:14});assert.deepEqual(findWordText(text,'A.b',{from:3,reverse:true}),{start:11,end:14});assert.equal(findWordText(text,'Axb'),null);assert.throws(()=>findWordText(text,''));
});
test('Word replacement preserves marks outside the selected text and inherits first style',()=>{
 const marks=new Map([[0,{bold:true}],[2,{italic:true}],[4,{underline:true}]]);const r=replaceWordText('abcde',marks,2,4,'XYZ');assert.equal(r.text,'abXYZe');assert.deepEqual([...r.marks],[[0,{bold:true}],[5,{underline:true}],[2,{italic:true}],[3,{italic:true}],[4,{italic:true}]]);assert.throws(()=>replaceWordText('abc',marks,2,1,'x'));
});
