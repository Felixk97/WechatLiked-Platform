import test from 'node:test';
import assert from 'node:assert/strict';
import {translateWorkingFormula,planWorkingFormulaFill} from '../public/studio/report-workbook.mjs';
import {snapGroupWithGuides} from '../public/studio/design-core.mjs';
import {reconstructionPages} from '../public/studio/advanced-core.mjs';
test('relative formula fill respects anchors, quoted worksheet names, ranges, strings and exponents',()=>{
 assert.equal(translateWorkingFormula('=SUM(A2:B2)+$A2+B$2+$A$2+\'Sales 2026\'!C2+1E3+IF(A2="A2",1,0)',1,2),'=SUM(C3:D3)+$A3+D$2+$A$2+\'Sales 2026\'!E3+1E3+IF(C3="A2",1,0)');
 assert.throws(()=>translateWorkingFormula('=SF1',0,9),/bounds/);
 assert.throws(()=>translateWorkingFormula('=[External.xlsx]Sheet1!A1',1,0),/syntax/);
 assert.equal(translateWorkingFormula('=LOG10(A2)+1.2e-3',1,0),'=LOG10(A3)+1.2e-3');
});
test('formula fill plans blank destinations without modifying original data, rejects overwrite and limits',()=>{
 const rows=[['Qty','Rate','Total'],['2','10','20'],['3','10',''],['4','10','']];const f=new Map([['1:2','=A2*$B$2']]);
 assert.deepEqual(planWorkingFormulaFill(rows,f,'C2:C4','down').changes,[{r:2,c:2,formula:'=A3*$B$2'},{r:3,c:2,formula:'=A4*$B$2'}]);assert.equal(rows[2][2],'');assert.equal(f.size,1);
 assert.throws(()=>planWorkingFormulaFill(rows,f,'C2:C4','down',1),/300/);rows[3][2]='00123';assert.throws(()=>planWorkingFormulaFill(rows,f,'C2:C4','down'),/blank/);
 assert.deepEqual(planWorkingFormulaFill([['x','y','z'],['1','','']],new Map([['1:0','=A$1']]),'A2:C2','right').changes.map(c=>c.formula),['=B$1','=C$1']);
});
test('group snapping excludes own members and moves the group as a single rectangle',()=>{
 const a={id:1,x:12,y:20,w:20,h:20},b={id:2,x:42,y:20,w:20,h:20},c={id:3,x:64,y:100,w:30,h:20};
 const s=snapGroupWithGuides([a,b],200,200,[a,b,c],3);assert.equal(s.dx,2);assert.equal(s.guideX,64);assert.equal(s.dy,0);assert.equal(b.x-a.x,30);
 assert.deepEqual(snapGroupWithGuides([a,{...b,locked:true}],200,200,[a,b,c],3),{dx:0,dy:0,guideX:null,guideY:null});
});
test('PDF range selection preserves extraction order and rejects duplicates or out-of-range pages',()=>{assert.deepEqual(reconstructionPages('5,1-3',6),[5,1,2,3]);assert.throws(()=>reconstructionPages('1-3,2',6),/Duplicate/);assert.throws(()=>reconstructionPages('1,7',6),/outside/);});
