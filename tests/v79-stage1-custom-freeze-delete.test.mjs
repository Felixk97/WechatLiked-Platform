import test from 'node:test';
import assert from 'node:assert/strict';
import {deleteWorkingSheet,frozenWindowIndices,rangeCrossesWindow,createWorkingHistory} from '../public/studio/report-workbook.mjs';
import {wordImageDrawingXml} from '../public/studio/data.mjs';
const state=(formulas=[])=>({rows:[['A','B'],[5,'']],formulas:new Map(formulas),formats:new Map(),widths:new Map(),history:createWorkingHistory()});
test('frozen rows and columns appear once in the visible window, clipped to actual dimensions',()=>{
 assert.deepEqual(frozenWindowIndices(10,0,5,3),[0,1,2,3,4]);assert.deepEqual(frozenWindowIndices(10,5,5,3),[0,1,2,5,6,7,8,9]);assert.deepEqual(frozenWindowIndices(2,1,30,3),[0,1]);
 assert.equal(rangeCrossesWindow(2,5,3,5),true);assert.equal(rangeCrossesWindow(0,2,3,5),false);assert.equal(rangeCrossesWindow(2,3,3,3),false);
});
test('worksheet removal is blocked by live references and protects the final sheet',()=>{
 const a=state(),b=state([['1:1',"='Dec O''Brien'!$A$2+1"]]);const book=new Map([["Dec O'Brien",a],['Summary',b]]);assert.throws(()=>deleteWorkingSheet(book,"Dec O'Brien"),/references/);assert.equal(book.size,2);assert.throws(()=>deleteWorkingSheet(new Map([['A',a]]),'A'),/at least one/);
 const safe=state([['1:1','=IF(TRUE,"Dec O\'Brien!A2",1)']]);safe.history.push(safe.rows,safe.formulas);const next=deleteWorkingSheet(new Map([["Dec O'Brien",a],['Summary',safe]]),"Dec O'Brien");assert.deepEqual([...next.keys()],['Summary']);assert.equal(next.get('Summary').history.undo([],new Map()),null);assert.equal(next.get('Summary').formulas.get('1:1'),safe.formulas.get('1:1'));
});
test('picture descriptions are escaped into the DOCX drawing property',()=>{const drawing=wordImageDrawingXml(50,25,'left',2,'A & B < logo "test"');assert.match(drawing,/descr="A &amp; B &lt; logo &quot;test&quot;"/);assert.match(drawing,/rIdPicture2/);assert.doesNotMatch(wordImageDrawingXml(50,25),/ descr=/);});
