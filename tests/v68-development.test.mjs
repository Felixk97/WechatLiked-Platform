import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconcileLists} from '../public/studio/data.mjs';
import {spreadsheetFormula as f} from '../public/studio/formula.mjs';
import {detectAlignedRows} from '../public/studio/advanced-core.mjs';
import {wordFromPDF} from '../public/studio/advanced-pdf.mjs';
test('composite reconciliation keeps leading zeros, flags every duplicate and includes unmatched rows',()=>{
 const a=[['ID','Site'],['0001','KL'],['1','KL'],['0002','PJ'],['0002','PJ'],['','KL']];
 const b=[['Location','Code'],['kl','0001'],['PJ','0002'],['JB','0003'],['','0004']];
 const r=reconcileLists(a,b,[0,1],[1,0]);
 assert.deepEqual(r.counts,{matched:1,primaryOnly:1,secondaryOnly:1,ambiguous:3,incomplete:2});
 assert.deepEqual(r.rows[1].slice(0,5),['Matched',2,2,1,1]);
 assert.equal(r.rows[1][5],'0001');assert.equal(r.rows[2][0],'Primary only');
 assert.equal(reconcileLists(a,b,[0,1],[1,0],{caseSensitive:true}).counts.matched,0);
 assert.throws(()=>reconcileLists(a,b,[0,0],[1,0]),/distinct/);
});
test('wildcard criteria and explicit forward/reverse and approximate numeric lookup',()=>{
 const r=[['Name','Amount'],['Alpha',10],['Alpine',20],['A*',30],['Beta',20]];
 for(const [formula,result] of [['COUNTIF(A2:A5,"Al*")',2],['SUMIF(A2:A5,"Al*",B2:B5)',30],['COUNTIF(A2:A5,"A~*")',1],['COUNTIF(A2:A5,"<>Al*")',2],['XMATCH(20,B2:B5,0,-1)',4],['XMATCH(25,B2:B5,-1)',2],['XMATCH(25,B2:B5,1)',3],['XLOOKUP("Al*",A2:A5,B2:B5,"none",2,-1)',20]])assert.equal(f(r,'='+formula),result,formula);
 assert.throws(()=>f(r,'=XMATCH(20,B2:B5,0,2)'),/forward\/reverse/);
});
test('workday, holiday and delimiter helpers',()=>{
 const r=[['Holiday'],[46026]]; // actual date supplied by formula in tests below
 for(const [formula,result] of [['WEEKDAY(DATE(2026,12,2),2)',3],['NETWORKDAYS(DATE(2026,12,4),DATE(2026,12,7))',2],['NETWORKDAYS(DATE(2026,12,4),DATE(2026,12,7),DATE(2026,12,7))',1],['DAY(WORKDAY(DATE(2026,12,4),1))',7],['DAY(WORKDAY(DATE(2026,12,4),1,DATE(2026,12,7)))',8],['TEXTBEFORE("A-B-C","-",-1)','A-B'],['TEXTAFTER("A-B-C","-",2)','C'],['ISODD(-3)',true],['ISEVEN(4)',true]])assert.equal(f(r,'='+formula),result,formula);
});
test('table reconstruction retains differently formatted adjacent runs and avoids changing non-tables',async()=>{
 const items=[],lines=[];for(let n=0;n<3;n++){const y=100-n*15;const parts=[{text:'Life',x:20,size:10,width:20},{text:'Care',x:40,size:10,width:20,bold:true},{text:String(n),x:150,size:10,width:10}];lines.push({y,parts});for(const p of parts)items.push({str:p.text,transform:[10,0,0,10,p.x,y],width:p.width,fontName:p.bold?'bold':'regular'});}
 const groups=detectAlignedRows(lines);assert.equal(groups.length,1);assert.equal(groups[0].kind,'table');assert.equal(groups[0].lines[0].parts[0].text,'LifeCare');assert.equal(groups[0].lines[0].parts[0].runs.length,2);assert.equal(groups[0].lines[0].parts[0].runs[1].bold,true);assert.equal(detectAlignedRows(lines.slice(0,2))[0].lines[0],lines[0]);
 class Zip{file(k,v){this[k]=v;}async generateAsync(){return this;}}
 const pdfjs={getDocument:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>({getViewport:()=>({width:200,height:150}),getTextContent:async()=>({items,styles:{}})})}),destroy:async()=>{}})};
 const out=await wordFromPDF(pdfjs,new Uint8Array(),Zip,()=>true,()=>{},{tables:true});const x=out['word/document.xml'];assert.match(x,/<w:tbl>/);assert.match(x,/Life<\/w:t><\/w:r><w:r><w:rPr><w:b\/>/);assert.equal((x.match(/<w:tc>/g)||[]).length,6);
});
