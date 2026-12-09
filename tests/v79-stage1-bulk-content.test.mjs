import test from 'node:test';
import assert from 'node:assert/strict';
import {replaceAllWordText} from '../public/studio/data.mjs';
import {workingRangeWorkbook} from '../public/studio/report-workbook.mjs';
test('bulk Word literal replacement preserves unaffected styles and inherits each match start',()=>{
 const marks=new Map([[0,{bold:true}],[4,{italic:true}],[8,{underline:true}]]);const r=replaceAllWordText('A.b A.b !',marks,'a.b','long');assert.equal(r.text,'long long !');assert.equal(r.count,2);assert.deepEqual(r.marks.get(0),{bold:true});assert.deepEqual(r.marks.get(3),{bold:true});assert.deepEqual(r.marks.get(5),{italic:true});assert.deepEqual(r.marks.get(10),{underline:true});assert.equal(marks.size,3);
 assert.equal(replaceAllWordText('aaaa',new Map(),'aa','a').text,'aa');assert.equal(replaceAllWordText('Aa',new Map(),'a','x',true).text,'Ax');assert.equal(replaceAllWordText('Aa',new Map(),'missing','x').count,0);assert.throws(()=>replaceAllWordText('a'.repeat(100000),new Map(),'a','aa'));assert.throws(()=>replaceAllWordText('abc',new Map(),'','x'));
});
test('selected XLSX export rebases styles, dates and widths and never exports formula objects',async()=>{
 class Book{constructor(){this.xlsx={writeBuffer:async()=>this.sheet};}addWorksheet(name){const cells=new Map(),columns=new Map(),s={name,cells,columns,row:0,addRow:r=>{s.row++;r.forEach((value,i)=>cells.set(s.row+':'+(i+1),{value}));},getCell:(r,c)=>cells.get(r+':'+c),getColumn:c=>{if(!columns.has(c))columns.set(c,{});return columns.get(c);}};return this.sheet=s;}}
 const rows=[['Title','A','B'],['Ignored','00123','2026-12-04'],['Ignored','=literal','5']],formats=new Map([['1:1',{bold:true}],['1:2',{numFmt:'dd/mm/yyyy'}],['2:2',{numFmt:'0.00'}]]),widths=new Map([[1,145],[2,215]]);
 const s=await workingRangeWorkbook(rows,new Map([['2:2','=2+3']]),'C3:B2',Book,widths,formats);assert.equal(s.name,'Selected range');assert.equal(s.getCell(1,1).value,'00123');assert.equal(s.getCell(1,1).font.bold,true);assert.equal(s.getCell(1,2).value.toISOString(),'2026-12-04T00:00:00.000Z');assert.equal(s.getCell(1,2).numFmt,'dd/mm/yyyy');assert.equal(s.getCell(2,1).value,'=literal');assert.equal(s.getCell(2,2).value,5);assert.equal(s.getCell(2,2).numFmt,'0.00');assert.equal(s.columns.get(1).width,20);assert.equal(s.columns.get(2).width,30);assert.equal(s.cells.size,4);
});
