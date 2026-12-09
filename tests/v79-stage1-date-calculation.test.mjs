import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateWorkingBook,workingDateSerial} from '../public/studio/formula.mjs';
import {workingSerialDateText,displayWorkingValue,validateWorkingFormulaExpression,workingFormulaWorkbook} from '../public/studio/report-workbook.mjs';
const dateFormat={numFmt:'dd/mm/yyyy'};
test('date-formatted ISO cells calculate as Excel serials across sheets; unformatted text does not',()=>{
 const rows=[['Start','End','Days','New'],['2026-12-04','2026-12-09','','']];
 const formats=new Map([['1:0',dateFormat],['1:1',dateFormat],['1:3',dateFormat]]);
 const forms=new Map([['1:2','=DAYS(B2,A2)'],['1:3','=A2+7']]);
 const sheets=new Map([['Dates',{rows,formats,formulas:forms}],['Report',{rows:[['Year'],['']],formulas:new Map([['1:0','=YEAR(Dates!A2)']])}]]);
 const result=calculateWorkingBook(sheets);assert.equal(result.get('Dates').get('1:2'),5);assert.equal(displayWorkingValue(result.get('Dates').get('1:3'),dateFormat),'11/12/2026');assert.equal(result.get('Report').get('1:0'),2026);assert.equal(rows[1][0],'2026-12-04');
 formats.delete('1:0');assert.match(calculateWorkingBook(sheets).get('Dates').get('1:2'),/^#ERROR:/);
 for(const invalid of ['1900-02-29','2026-02-29','00123','2026-12-04T00:00:00Z'])assert.equal(workingDateSerial(invalid,dateFormat),null);
 assert.equal(workingDateSerial('2026-12-04',{}),null);assert.equal(workingDateSerial('1900-03-01',dateFormat),61);assert.equal(workingSerialDateText(2958465),'9999-12-31');assert.equal(workingSerialDateText(60),null);assert.equal(displayWorkingValue('00123',dateFormat),'00123');
 for(const f of ['=DATE(2026,12,4)','=DAYS(A2,B2)','=YEAR(A2)','=EDATE(A2,1)','=EOMONTH(A2,0)'])assert.equal(validateWorkingFormulaExpression(f),true);
 assert.throws(()=>validateWorkingFormulaExpression('=WEBSERVICE("https://example.invalid")'));
});
test('date formula export keeps live formula and date formatting, not raw identifiers',async()=>{
 class Book{constructor(){this.calcProperties={};this.xlsx={writeBuffer:async()=>this.sheet};}addWorksheet(){const cells=new Map(),s={row:0,addRow:r=>{s.row++;r.forEach((v,c)=>cells.set(s.row+':'+(c+1),{value:v}));},getCell:(r,c)=>cells.get(r+':'+c),getColumn:()=>({})};return this.sheet=s;}}
 const serial=workingDateSerial('2026-12-04',dateFormat),s=await workingFormulaWorkbook([['Input','Next','ID'],['2026-12-04',serial+1,'00123']],new Map([['1:1','=A2+1']]),Book,new Map(),new Map([['1:0',dateFormat],['1:1',dateFormat],['1:2',dateFormat]]));
 assert.equal(s.getCell(2,1).value.toISOString(),'2026-12-04T00:00:00.000Z');assert.deepEqual(s.getCell(2,2).value,{formula:'A2+1',result:serial+1});assert.equal(s.getCell(2,2).numFmt,'dd/mm/yyyy');assert.equal(s.getCell(2,3).value,'00123');assert.equal(s.getCell(2,3).numFmt,undefined);
});
