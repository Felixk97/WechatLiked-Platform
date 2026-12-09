import test from 'node:test';
import assert from 'node:assert/strict';
import {duplicateWorkingSheet,createWorkingHistory} from '../public/studio/report-workbook.mjs';
import {wordImageDrawingXml} from '../public/studio/data.mjs';
test('worksheet duplicate preserves values, explicit references, styles and widths without shared history',()=>{
 const source={rows:[['ID','Value'],['00123',4]],formulas:new Map([['1:1','=Sheet1!A2+1']]),formats:new Map([['1:0',{bold:true}]]),widths:new Map([[0,155]]),history:createWorkingHistory()};
 const book=new Map([['Sheet1',source],['Sheet1 Copy',source]]);const {name,state}=duplicateWorkingSheet(book,'Sheet1');assert.equal(name,'Sheet1 Copy 2');assert.deepEqual(state.rows,source.rows);assert.deepEqual(state.formulas,source.formulas);assert.deepEqual(state.formats,source.formats);assert.deepEqual(state.widths,source.widths);assert.notEqual(state.history,source.history);state.rows[1][0]='changed';state.formats.get('1:0').bold=false;state.formulas.clear();assert.equal(source.rows[1][0],'00123');assert.equal(source.formats.get('1:0').bold,true);assert.equal(source.formulas.size,1);assert.throws(()=>duplicateWorkingSheet(new Map(),'absent'));
});
test('multiple pictures have independent drawing and relationship identifiers',()=>{
 const first=wordImageDrawingXml(80,40,'left'),second=wordImageDrawingXml(20,10,'right',2);assert.match(first,/wp:docPr id="1"/);assert.match(first,/r:embed="rIdPicture"/);assert.match(second,/wp:docPr id="2"/);assert.match(second,/r:embed="rIdPicture2"/);assert.match(second,/name="picture2.png"/);assert.throws(()=>wordImageDrawingXml(20,10,'left',0));
});
