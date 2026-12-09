import test from 'node:test';
import assert from 'node:assert/strict';
import {copyWorkingRange,planWorkingRangePaste} from '../public/studio/report-workbook.mjs';
import {insertWordPageBreak,WORD_PAGE_BREAK} from '../public/studio/data.mjs';
test('internal clipboard preserves identifiers, calculated values, styles; paste is atomic and blank-only',()=>{
 const rows=[['ID','Total'],['00123',42],['',''],['','']],f=new Map([['1:1','=6*7']]),styles=new Map([['1:0',{bold:true}],['1:1',{numFmt:'0.00'}]]);
 const clip=copyWorkingRange(rows,f,styles,'B2:A2');assert.deepEqual(clip.values,[['00123','42']]);
 const plan=planWorkingRangePaste(rows,f,styles,'A3',clip);assert.deepEqual(plan.changes.map(c=>c.value),['00123','42']);assert.equal(plan.formats.get('2:0').bold,true);assert.equal(plan.formats.get('2:1').numFmt,'0.00');assert.equal(planWorkingRangePaste(rows,f,styles,'A3',clip,false).formats.has('2:0'),false);assert.throws(()=>planWorkingRangePaste(rows,f,styles,'A2',clip),/empty destination/);assert.throws(()=>planWorkingRangePaste(rows,f,styles,'B3',clip),/does not fit/);assert.throws(()=>planWorkingRangePaste(rows,new Map([['2:0','=1']]),styles,'A3',clip),/empty destination/);assert.equal(rows[2][0],'');
});
test('explicit page break insertion preserves all existing text and standalone line',()=>{
 const {text,caret}=insertWordPageBreak('Hello world',6,11);assert.equal(text,'Hello \n'+WORD_PAGE_BREAK+'\nworld');assert.equal(text.slice(caret),'world');assert.equal(insertWordPageBreak('First\nSecond',6).text,'First\n'+WORD_PAGE_BREAK+'\nSecond');assert.equal(insertWordPageBreak('First\nSecond',5).text,'First\n'+WORD_PAGE_BREAK+'\nSecond');assert.throws(()=>insertWordPageBreak('x',2),/Invalid/);
});
