import test from 'node:test';import assert from 'node:assert/strict';
import {insetRotatedPDFCropBox} from '../public/studio/advanced-core.mjs';
const box={x:5,y:10,width:200,height:300},edges={left:10,right:20,top:30,bottom:40};
test('visual edge margins map into user space for each quarter-turn, retaining crop origin',()=>{
 assert.deepEqual(insetRotatedPDFCropBox(box,edges,0),{x:15,y:50,width:170,height:230});
 assert.deepEqual(insetRotatedPDFCropBox(box,edges,90),{x:35,y:20,width:130,height:270});
 assert.deepEqual(insetRotatedPDFCropBox(box,edges,180),{x:25,y:40,width:170,height:230});
 assert.deepEqual(insetRotatedPDFCropBox(box,edges,270),{x:45,y:30,width:130,height:270});
 assert.deepEqual(insetRotatedPDFCropBox(box,edges,-90),insetRotatedPDFCropBox(box,edges,270));
 assert.deepEqual(box,{x:5,y:10,width:200,height:300});
});
test('invalid crop and rotation fail before mutation',()=>{
 for(const angle of [45,NaN,Infinity])assert.throws(()=>insetRotatedPDFCropBox(box,edges,angle),/rotation/);
 assert.throws(()=>insetRotatedPDFCropBox(box,{...edges,top:190},90),/Crop margins/);
 assert.throws(()=>insetRotatedPDFCropBox(box,{...edges,left:-1},270),/Crop margins/);
});
import {workingNativeConditionalRule,importWorkingConditionalRules} from '../public/studio/report-workbook.mjs';
test('conditional import accepts only canonical literal expressions, respects priority and reports unsupported rules',()=>{
 const rows=[['Name','Amount'],['A',200],['B',10]],formats=new Map();const rules=['gt','lt','number-equals','contains','text-equals','blank','nonblank'].map((rule,i)=>workingNativeConditionalRule(rows,formats,{address:'A2:B3',rule,target:i<3?'20':i<5?'A "B"':'',fill:'#aabbcc'}));
 for(const rule of rules){const result=importWorkingConditionalRules({conditionalFormattings:[rule]},rows,formats);assert.equal(result.liveMatchRules.length,1,rule.rules[0].formulae[0]);assert.equal(result.omittedConditionalRules,0);}
 rules.forEach((g,i)=>g.rules[0].priority=7-i);const unsupported={ref:'A2:B3',rules:[{...rules[0].rules[0],formulae:['IFERROR(AND(ISNUMBER(A2),B2>20),FALSE)']}]};const res=importWorkingConditionalRules({conditionalFormattings:[...rules,unsupported]},rows,formats);assert.deepEqual(res.liveMatchRules.map(x=>x.rule),['nonblank','blank','text-equals','contains','number-equals']);assert.equal(res.omittedConditionalRules,3);
 assert.equal(importWorkingConditionalRules({conditionalFormattings:[unsupported]},rows,formats).omittedConditionalRules,1);
});
