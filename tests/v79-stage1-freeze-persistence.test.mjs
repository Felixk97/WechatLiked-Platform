import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWorkingFreeze,importWorkingFreeze,duplicateWorkingSheet,workingBookWorkbook,createWorkingHistory} from '../public/studio/report-workbook.mjs';
const rows=Array.from({length:6},()=>Array(5).fill(''));
const state=freeze=>({rows:rows.map(r=>r.slice()),freeze,formulas:new Map(),formats:new Map(),widths:new Map(),merges:[],history:createWorkingHistory()});
test('freeze import preserves supported splits and limits oversized settings',()=>{
 assert.deepEqual(importWorkingFreeze({views:[{state:'frozen',xSplit:2,ySplit:3}]},rows),{freeze:{rows:3,cols:2},limitedFreeze:false});
 assert.deepEqual(importWorkingFreeze({views:[{state:'frozen',xSplit:8,ySplit:5}]},rows),{freeze:{rows:3,cols:3},limitedFreeze:true});
 assert.deepEqual(normalizeWorkingFreeze({rows:3,cols:3},[['']]),{rows:0,cols:0});
});
test('duplicate copies pane settings independently; export emits per-sheet view metadata',async()=>{
 const a=state({rows:2,cols:1}),b=state({rows:0,cols:0});const book=new Map([['A',a],['B',b]]);const copy=duplicateWorkingSheet(book,'A');assert.deepEqual(copy.state.freeze,a.freeze);copy.state.freeze.rows=1;assert.equal(a.freeze.rows,2);
 class Book{constructor(){this.sheets=[];this.calcProperties={};this.xlsx={writeBuffer:async()=>this.sheets};}addWorksheet(name){const sheet={name,addRow(){},getColumn(){return{};}};this.sheets.push(sheet);return sheet;}}
 const sheets=await workingBookWorkbook(book,Book);assert.deepEqual(sheets[0].views,[{state:'frozen',xSplit:1,ySplit:2}]);assert.deepEqual(sheets[1].views,[{state:'normal'}]);
});
