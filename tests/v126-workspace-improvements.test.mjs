import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceRecoverySession,openWorkspaceRecovery,scanQuality} from '../public/studio/data.mjs';
import {excelRecoverySnapshot,readExcelRecovery,createWorkingHistory,planWorkingMatchingFormat} from '../public/studio/report-workbook.mjs';
import {spreadsheetFormula} from '../public/studio/formula.mjs';
const password='Synthetic recovery password';
const sheet=()=>({rows:[['ID','Value','Total'],['000137',5,10],['000138',7,'']],formulas:new Map([['1:2','=B2*2']]),formats:new Map([['1:0',{bold:true,color:'#112233'}]]),widths:new Map([[0,120]]),rowHeights:new Map([[1,24]]),merges:[],freeze:{rows:1,cols:1},liveMatchRules:[{address:'B2:B3',rule:'gt',target:'6',fill:'#ff0000'}],history:createWorkingHistory()});
const source=()=>new Map([['First',sheet()],['Second',sheet()]]);
const snapshot=()=>excelRecoverySnapshot(source(),'Second',[{name:'Report',rows:[['ID'],['000137']]}]);
test('Excel encrypted snapshot retains multiple worksheets, leading zeros, live formulas, styles, and result sheets',async()=>{const text=snapshot(),seal=await createWorkspaceRecoverySession('excel',password),file=await seal(text);assert.equal(await file.slice(0,8).text(),'LCEXCEL1');assert.ok(!(await file.text()).includes('000137'));const restored=readExcelRecovery(await openWorkspaceRecovery('excel',file,password));assert.deepEqual([...restored.sheets.keys()],['First','Second']);assert.equal(restored.current,'Second');assert.deepEqual(restored.saved,[{name:'Report',rows:[['ID'],['000137']]}]);const x=restored.sheets.get('First');assert.deepEqual(x.rows,sheet().rows);assert.deepEqual(x.formulas,sheet().formulas);assert.deepEqual(x.formats,sheet().formats);assert.deepEqual(x.widths,sheet().widths);assert.deepEqual(x.rowHeights,sheet().rowHeights);assert.deepEqual(x.freeze,sheet().freeze);assert.deepEqual(x.liveMatchRules,sheet().liveMatchRules);assert.equal(x.history.undo(x.rows,x.formulas),null);});
test('Design encrypted checkpoint authenticates data, rotates IV, and rejects wrong type and password',async()=>{const seal=await createWorkspaceRecoverySession('design',password),text=JSON.stringify({version:2,pages:[{W:1080,H:1080,layers:[{kind:'text',content:'Synthetic'}]}]});const a=await seal(text),b=await seal(text);const x=new Uint8Array(await a.arrayBuffer()),y=new Uint8Array(await b.arrayBuffer());assert.deepEqual(x.slice(8,24),y.slice(8,24));assert.notDeepEqual(x.slice(24,36),y.slice(24,36));assert.equal(await openWorkspaceRecovery('design',a,password),text);await assert.rejects(openWorkspaceRecovery('excel',a,password),/Wrong recovery type/);await assert.rejects(openWorkspaceRecovery('design',a,'incorrect password 123'),/Wrong password/);x[x.length-1]^=1;await assert.rejects(openWorkspaceRecovery('design',new Blob([x]),password),/damaged/);});
test('checkpoint rejects empty, oversized, short-password and unsupported kind',async()=>{await assert.rejects(createWorkspaceRecoverySession('excel','short'));await assert.rejects(createWorkspaceRecoverySession('other',password));const seal=await createWorkspaceRecoverySession('excel',password);await assert.rejects(seal(''),/limit/);await assert.rejects(seal('x'.repeat(24000001)),/limit/);});
test('Excel recovery rejects ragged data, duplicate names, invalid references, formulas disabled and invalid styles/layout',()=>{for(const change of [d=>d.sheets[0].rows[1].pop(),d=>d.sheets[1].name='FIRST',d=>d.current='Missing',d=>d.sheets[0].formulas[0][0]='99:0',d=>d.sheets[0].widths[0][1]=481,d=>d.sheets[0].merges=[{r0:1,r1:1,c0:0,c1:1}],d=>d.sheets[0].liveMatchRules[0].fill='red']){const d=JSON.parse(snapshot());change(d);assert.throws(()=>readExcelRecovery(JSON.stringify(d)));}assert.throws(()=>readExcelRecovery(snapshot(),{allowFormulas:false}),/disabled formulas/);});
test('CEILING.MATH and FLOOR.MATH support positive and negative values and mode',()=>{const f=x=>spreadsheetFormula([['']],x);for(const [expr,result] of [['=CEILING.MATH(4.3)',5],['=CEILING.MATH(-4.3)',-4],['=CEILING.MATH(-4.3,2,1)',-6],['=FLOOR.MATH(4.3,2)',4],['=FLOOR.MATH(-4.3,2)',-6],['=FLOOR.MATH(-4.3,2,1)',-4],['=CEILING.MATH(4,0)',0]])assert.equal(f(expr),result);});
test('soft gradient has advisory blur warning while sharp text-like stripes do not',()=>{const make=f=>{const a=new Uint8ClampedArray(64*64*4);for(let y=0;y<64;y++)for(let x=0;x<64;x++){const p=(y*64+x)*4;const v=f(x,y);a[p]=a[p+1]=a[p+2]=v;a[p+3]=255;}return scanQuality(a,64,64,1200,1200);};const blurred=make(x=>x*4),sharp=make(x=>x%8<2?15:240);assert.ok(blurred.warnings.includes('Possible blur / soft edges'));assert.ok(!sharp.warnings.includes('Possible blur / soft edges'));assert.ok(sharp.sharpness>blurred.sharpness);});
test('matching formatting retains case-insensitive text and numeric matching',()=>{const rows=[['Value'],['007'],['8'],['HELLO'],['Hello world']];const t=planWorkingMatchingFormat(rows,new Map(),'A2:A5','contains','hello','#ff0000',true);assert.deepEqual([...t.matched],['3:0','4:0']);const n=planWorkingMatchingFormat(rows,new Map(),'A2:A5','gt','6','#ff0000',true);assert.deepEqual([...n.matched],['2:0']);});

test('Excel recovery writer rejects combined sheet and saved-result limits before serialization',()=>{
 const check=(rows,savedRows)=>{
  const impossible={toJSON(){throw Error('Snapshot was serialized before checking its dimensions.');}};
  const working=new Map([['Working',{...sheet(),rows,merges:[impossible]}]]);
  assert.throws(()=>excelRecoverySnapshot(working,'Working',[{name:'Result',rows:savedRows}]),/Combined Excel recovery exceeds/);
 };
 const cellRows=Array(26000).fill(Array(10).fill('fictional'));
 check(cellRows,cellRows);
 const charRows=Array(251).fill(['😀'.repeat(10000)]);
 check(charRows,charRows);
});

test('formula references preserve padded string identifiers without changing explicit arithmetic',()=>{
 const rows=[['Code','Amount'],['000137',5],['001245',7]];
 const evaluate=value=>spreadsheetFormula(rows,value,null,name=>name==='Code List'?{rows}:null);
 assert.equal(evaluate('=LEN(A2)'),6);
 assert.equal(evaluate('="Code "&A2'),'Code 000137');
 assert.equal(evaluate('=IF(A2="000137","match","no")'),'match');
 assert.equal(evaluate('=SUM(A2:A3)'),0);
 assert.equal(evaluate('=A2+1'),138);
 assert.equal(evaluate('=SUM(B2:B3)'),12);
 assert.equal(evaluate("=LEN('Code List'!A2)"),6);
});
