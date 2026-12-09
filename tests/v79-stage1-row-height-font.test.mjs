import test from 'node:test';
import assert from 'node:assert/strict';
import {planWorkingRowHeights,importWorkingRowHeights,workingBookWorkbook,workingRangeWorkbook,createWorkingHistory,duplicateWorkingSheet,normalizeWorkingFormat,applyWorkingFormats,importWorkingStyles} from '../public/studio/report-workbook.mjs';
const rows=[['Heading','B'],['00123','5'],['second','6']];
test('row height is bounded, resettable and retained in undo/redo and worksheet copies',()=>{
 const old=new Map([[0,20]]);const next=planWorkingRowHeights(rows,old,2,3,45);assert.deepEqual([...next],[[0,20],[1,45],[2,45]]);assert.equal(old.size,1);assert.throws(()=>planWorkingRowHeights(rows,old,2,4,45));assert.throws(()=>planWorkingRowHeights(rows,old,1,3,301));assert.throws(()=>planWorkingRowHeights(rows,old,1,3,NaN));assert.deepEqual([...planWorkingRowHeights(rows,next,2,3,null)],[[0,20]]);
 const h=createWorkingHistory(),fs=new Map(),fmt=new Map(),widths=new Map();h.push(rows,fs,fmt,widths,[],old);assert.deepEqual(h.undo(rows,fs,fmt,widths,[],next).rowHeights,old);assert.deepEqual(h.redo(rows,fs,fmt,widths,[],old).rowHeights,next);
 const state={rows,formulas:fs,formats:fmt,widths,rowHeights:next};const copy=duplicateWorkingSheet(new Map([['A',state]]),'A').state;copy.rowHeights.set(1,12);assert.equal(next.get(1),45);
});
test('native height metadata is retained and remapped for range export',async()=>{
 class Book{constructor(){this.sheets=[];this.calcProperties={};this.xlsx={writeBuffer:async()=>this.sheets};}addWorksheet(name){const sheet={name,rows:[],addRow(v){this.rows.push({value:v})},getColumn(){return{};},getRow(i){return this.rows[i-1]}};this.sheets.push(sheet);return sheet;}}
 const rh=importWorkingRowHeights({getRow:i=>({height:[20,48,999][i-1]})},rows).rowHeights;assert.deepEqual([...rh],[[0,20],[1,48],[2,300]]);
 const state={rows,formulas:new Map(),formats:new Map(),widths:new Map(),rowHeights:rh};const [sheet]=await workingBookWorkbook(new Map([['A',state]]),Book);assert.equal(sheet.rows[1].height,48);const [range]=await workingRangeWorkbook(rows,new Map(),'A2:B3',Book,new Map(),new Map(),[],rh);assert.equal(range.rows[0].height,48);assert.equal(range.rows[0].value[0],'00123');
});
test('allowlisted font family and strikethrough import/export without arbitrary font names',()=>{
 const format=normalizeWorkingFormat({fontFamily:'Calibri',strike:true});assert.deepEqual(format,{strike:true,fontFamily:'Calibri'});assert.deepEqual(normalizeWorkingFormat({fontFamily:'unknown',strike:'yes'}),{});const cell={};applyWorkingFormats({getCell:()=>cell},new Map([['0:0',format]]));assert.equal(cell.font.name,'Calibri');assert.equal(cell.font.strike,true);const result=importWorkingStyles({getColumn:()=>({}),eachRow:(_,fn)=>fn({eachCell:(_,cb)=>cb(cell,1)},1)},[['a']]);assert.deepEqual(result.formats.get('0:0'),format);
});
