import test from 'node:test';
import assert from 'node:assert/strict';
import {workingNativeDate,workingDateText,workingFormulaWorkbook,displayWorkingValue} from '../public/studio/report-workbook.mjs';
import {wordImageDrawingXml} from '../public/studio/data.mjs';
test('native dates are explicit and calendar-validated; timestamps and identifiers are not converted',()=>{
 assert.equal(workingNativeDate('2028-02-29').toISOString(),'2028-02-29T00:00:00.000Z');
 for(const v of ['2026-02-29','1900-02-29','1900-01-01','2026-13-01','00123','2026-12-04T12:00:00Z',1])assert.equal(workingNativeDate(v),null);
 assert.equal(workingDateText(new Date('2026-12-04T00:00:00Z')),'2026-12-04');assert.equal(workingDateText(new Date('2026-12-04T00:00:01Z')),null);
 assert.equal(displayWorkingValue('2026-12-04',{numFmt:'dd/mm/yyyy'}),'04/12/2026');assert.equal(displayWorkingValue('00123',{numFmt:'dd/mm/yyyy'}),'00123');
});
test('explicit native date export preserves unformatted text, identifiers and formula objects',async()=>{
 class MockBook{constructor(){this.calcProperties={};this.xlsx={writeBuffer:async()=>this.sheet};}addWorksheet(){const cells=new Map();return this.sheet={addRow:(r)=>r.forEach((value,c)=>cells.set(this.sheet.row+':'+(c+1),{value}))&&0,getCell:(r,c)=>cells.get(r+':'+c),getColumn:()=>({}),row:1,cells};}}
 class Book extends MockBook{addWorksheet(){const s=super.addWorksheet();s.addRow=(r)=>{r.forEach((value,c)=>s.cells.set(s.row+':'+(c+1),{value}));s.row++;};return s;}}
 const rows=[['Date','Text','ID','Number','Formula'],['2026-12-04','2026-12-04','00123','123',3]],formats=new Map([['1:0',{numFmt:'dd/mm/yyyy'}],['1:2',{numFmt:'dd/mm/yyyy'}],['1:3',{numFmt:'dd/mm/yyyy'}],['1:4',{numFmt:'dd/mm/yyyy'}]]);
 const s=await workingFormulaWorkbook(rows,new Map([['1:4','=1+2']]),Book,new Map(),formats);
 assert.equal(s.getCell(2,1).value.toISOString(),'2026-12-04T00:00:00.000Z');assert.equal(s.getCell(2,1).numFmt,'dd/mm/yyyy');assert.equal(s.getCell(2,2).value,'2026-12-04');assert.equal(s.getCell(2,3).value,'00123');assert.equal(s.getCell(2,4).value,123);assert.equal(s.getCell(2,4).numFmt,undefined);assert.deepEqual(s.getCell(2,5).value,{formula:'1+2',result:3});assert.equal(s.getCell(2,5).numFmt,undefined);
});
test('Word picture XML has fixed embedded relationship and valid bounded dimensions',()=>{
 const xml=wordImageDrawingXml(100,50);assert.match(xml,/wp:extent cx="3600000" cy="1800000"/);assert.match(xml,/r:embed="rIdPicture"/);assert.doesNotMatch(xml,/r:link/);assert.throws(()=>wordImageDrawingXml(0,100));assert.throws(()=>wordImageDrawingXml(500,100));
});
