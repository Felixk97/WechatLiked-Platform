import test from 'node:test';
import assert from 'node:assert/strict';
import {readWorkingCellText,importWorkingMerges,importWorkingFormulas,workingRangeMerges,workingRangeWorkbook} from '../public/studio/report-workbook.mjs';
const anchor={address:'A2',isMerged:true,text:'00123',value:'00123'};anchor.master=anchor;
const alias={address:'B2',isMerged:true,master:anchor,text:'00123',value:'00123'};
test('merged aliases are not duplicated and valid native ranges survive import',()=>{
 assert.equal(readWorkingCellText(anchor),'00123');assert.equal(readWorkingCellText(alias),'');assert.equal(readWorkingCellText({text:'normal',value:'normal'}),'normal');
 const rows=[['Heading','',''],['00123','',''],['','','']];const result=importWorkingMerges({model:{merges:['A2:B2','B2:C2','C3:C9','A1:C1']}},rows);
 assert.deepEqual(result,{merges:[{r0:1,c0:0,r1:1,c1:1},{r0:0,c0:0,r1:0,c1:2}],omittedMerges:2});
 assert.equal(importWorkingMerges({model:{merges:['A2:B2']}},[['',''],['x','keep']]).omittedMerges,1);
});
test('imported merged formula is activated only at the anchor',()=>{
 const master={address:'A2',isMerged:true,value:{formula:'1+2'}};master.master=master;const covered={address:'B2',isMerged:true,master,value:master.value};const sheet={eachRow(_o,cb){cb({eachCell(_o,cb2){cb2(master,1);cb2(covered,2);}},2)}};
 const budget={remaining:300};assert.deepEqual([...importWorkingFormulas(sheet,[['',''],['3','']],['Sheet1'],budget).formulas],[['1:0','=1+2']]);assert.equal(budget.remaining,299);
});
test('range XLSX export retains whole merges at translated coordinates and warns about partials',async()=>{
 const rows=[['','','',''],['','title','',''],['','','',''],['','other','','']];const f=new Map();const merges=[{r0:1,c0:1,r1:1,c1:2},{r0:3,c0:1,r1:3,c1:3}];
 assert.deepEqual(workingRangeMerges(rows,f,'B2:C4',merges),{merges:[{r0:0,c0:0,r1:0,c1:1}],partial:1});
 const calls=[];class Workbook{constructor(){this.xlsx={writeBuffer:async()=>calls};}addWorksheet(){return {addRow(){},getColumn(){return {}},getCell(){return {}},mergeCells(...a){calls.push(a);}};}}
 assert.deepEqual(await workingRangeWorkbook(rows,f,'B2:C4',Workbook,new Map(),new Map(),merges),[[1,1,1,2]]);
 rows[1][2]='do not discard';assert.throws(()=>workingRangeMerges(rows,f,'B2:C4',merges),/empty/);
});
