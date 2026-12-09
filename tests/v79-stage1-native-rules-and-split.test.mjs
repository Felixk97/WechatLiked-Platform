import test from 'node:test';import assert from 'node:assert/strict';
import {workingNativeConditionalRule,workingBookWorkbook} from '../public/studio/report-workbook.mjs';
const rows=[['Label','Amount'],['00123',20],['test',10]],formats=new Map();
const rule=(kind,target,address='B3:A2')=>({address,rule:kind,target,fill:'#ffaa00'});
test('native relative expression anchors and literal text',()=>{
 const a=workingNativeConditionalRule(rows,formats,rule('gt','15'));
 assert.equal(a.ref,'A2:B3');assert.deepEqual(a.rules[0].formulae,['IFERROR(AND(ISNUMBER(A2),A2>15),FALSE)']);assert.equal(a.rules[0].style.fill.fgColor.argb,'FFFFAA00');
 const b=workingNativeConditionalRule(rows,formats,rule('contains','a"),HYPERLINK("evil','A2'));
 assert.equal(b.rules[0].formulae[0],'IFERROR(ISNUMBER(FIND(LOWER("a""),HYPERLINK(""evil"),LOWER(A2&""))),FALSE)');
 assert.equal(workingNativeConditionalRule(rows,formats,rule('blank','')).rules[0].formulae[0],'IFERROR(LEN(TRIM(A2&""))=0,FALSE)');
 assert.throws(()=>workingNativeConditionalRule(rows,new Map([['1:1',{numFmt:'yyyy-mm-dd'}]]),rule('gt','15')),/date-formatted/);
 assert.throws(()=>workingNativeConditionalRule(rows,formats,rule('contains','a\nb')),/control/);
});
test('working book emits one native rule per configured sheet; no rule on others',async()=>{const results=[];class Book{constructor(){this.calcProperties={};this.xlsx={writeBuffer:async()=>results};}addWorksheet(name){return{addRow(){},addConditionalFormatting(r){results.push([name,r]);},getColumn(){return{}},getCell(){return{}}};}}const state={rows,formats,formulas:new Map()};const result=await workingBookWorkbook(new Map([['One',{...state,liveMatchRule:rule('number-equals','10')}],['Two',state],['Three',{...state,liveMatchRule:rule('text-equals','test')}]]),Book);assert.equal(result.length,2);assert.equal(result[0][0],'One');assert.equal(result[1][0],'Three');assert.equal(result[1][1].rules[0].formulae[0],'IFERROR(LOWER(A2&"")=LOWER("test"),FALSE)');});
