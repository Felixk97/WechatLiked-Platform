import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateWorkingFormulas,spreadsheetFormula} from '../public/studio/formula.mjs';
const rows=()=>[['Name','Sales','Tax','Total'],['A','100','',''],['B','200','',''],['Total','','','']];
test('working formula dependency and recalculation preserve source rows',()=>{const a=rows(),f=new Map([['1:2','=B2*0.1'],['1:3','=B2+C2'],['3:1','=SUM(B2:B3)']]);let v=calculateWorkingFormulas(a,f);assert.equal(v.get('1:2'),10);assert.equal(v.get('1:3'),110);assert.equal(v.get('3:1'),300);assert.equal(a[1][2],'');a[1][1]='150';v=calculateWorkingFormulas(a,f);assert.equal(v.get('1:2'),15);assert.equal(v.get('1:3'),165);assert.equal(v.get('3:1'),350);});
test('working formulas visibly reject unsupported functions and circular references',()=>{const f=new Map([['1:2','=D2'],['1:3','=C2'],['2:3','=BAD()'],['3:1','=SUM(B2:B3)']]);const v=calculateWorkingFormulas(rows(),f);assert.match(v.get('1:2'),/^#ERROR: .*Circular/);assert.match(v.get('1:3'),/^#ERROR: .*Circular/);assert.match(v.get('2:3'),/^#ERROR: Unsupported function/);assert.equal(v.get('3:1'),300);});
test('imported formula text is not executed as a live working formula',()=>{const a=rows();a[1][2]='=2+3';assert.equal(calculateWorkingFormulas(a,new Map()).size,0);assert.equal(spreadsheetFormula(a,'=C2'),'=2+3');});
test('working formula count is bounded',()=>{const f=new Map(Array.from({length:301},(_,i)=>[i+':1','=1']));assert.throws(()=>calculateWorkingFormulas(rows(),f),/Maximum 300/);});
