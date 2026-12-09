import test from 'node:test';import assert from 'node:assert/strict';
import {suggestFieldRegion,wordsFromBlocks} from '../public/sample-tally/field-region.mjs';
import {suggestCalculationFormula,spreadsheetFormula} from '../public/studio/formula.mjs';
import {paddleNamelistDraft} from '../public/sample-tally/paddle-draft.mjs';
const word=(text,x,y=60,confidence=95)=>({text,confidence,bbox:{x0:x,y0:y,x1:x+text.length*8,y1:y+16}});
test('region recognises aligned labels, retains all rows and right-side corrections',()=>{const words=[word('Urine',40),word('Full',460),word('Name',495),word('LCE',650),word('Barcode',800),word('No',865)];assert.deepEqual(suggestFieldRegion(words,1000,600),{top:0,bottom:0,right:0,left:31});assert.equal(suggestFieldRegion(words.filter(w=>w.text!=='Barcode'),1000,600),null);assert.equal(suggestFieldRegion(words.map(w=>({...w,confidence:20})),1000,600),null);assert.equal(wordsFromBlocks([{paragraphs:[{lines:[{words}]}]}]).length,words.length);});
test('instructions create only explicit single-column formulas and preserve identifier safety',()=>{const rows=[['Name','Amount','Barcode'],['A','12','0001'],['B','23','0002']];const p=suggestCalculationFormula(rows,'Calculate total Amount');assert.equal(p.formula,'=SUM(B2:B3)');assert.equal(spreadsheetFormula(rows,p.formula),35);assert.equal(suggestCalculationFormula(rows,'average of column B').formula,'=AVERAGE(B2:B3)');for(const q of ['sum barcode','run arbitrary code','sum missing','sum column Z'])assert.throws(()=>suggestCalculationFormula(rows,q));assert.throws(()=>suggestCalculationFormula([['Amount','Amount'],['1','2']],'sum Amount'));assert.throws(()=>suggestCalculationFormula([['Amount'],['0002']],'sum Amount'));});
test('Paddle structured tables read only fields and flag crossed-out barcode as blank',()=>{const json=JSON.stringify({parsing_res_list:[{block_label:'table',block_content:'<table><tr><th>Full Name</th><th>Age</th><th>Barcode No</th></tr><tr><td>Sample A</td><td>30</td><td>0001</td></tr><tr><td>Sample B</td><td>40</td><td><del>0002</del>0003</td></tr></table>'}]});assert.deepEqual(paddleNamelistDraft(json).rows,[{n:'Sample A',b:'0001'},{n:'Sample B',b:''}]);assert.equal(paddleNamelistDraft(JSON.stringify({parsing_res_list:[{block_label:'table',block_content:'<table><tr><td><img src="https://example.com"></td></tr></table>'}]})).rows.length,0);assert.throws(()=>paddleNamelistDraft('{}'));});

import {compareFocusedReading} from '../public/sample-tally/photo-namelist.mjs';
test('focused second pass compares exact names only and never mutates reviewed data',()=>{
 const draft=[{n:'Sample A',b:'0001'},{n:'Sample B',b:'0002'},{n:'Sample C',b:'0003'},{n:'Same',b:'0004'},{n:'Same',b:'0005'}],original=JSON.stringify(draft);
 const read=[{n:'Sample A',b:'0009'},{n:'Sample B',b:'0003'},{n:'Sample C',b:''},{n:'Same',b:'0004'},{n:'sample A',b:'0010'}];
 const result=compareFocusedReading(draft,read);assert.deepEqual(result.map(r=>r.status),['Different barcode — verify correction','Barcode conflict — manual review','Recheck barcode missing — inspect original','Ambiguous name — manual review','No exact name match — manual review']);assert.equal(result[0].previous,'0001');assert.equal(JSON.stringify(draft),original);
 assert.equal(compareFocusedReading(draft,[{n:'Sample A',b:'0001'}])[0].status,'Same barcode — still verify');
 assert.equal(compareFocusedReading(draft,[{n:'Sample A',b:'0099'},{n:'Sample B',b:'0099'}])[0].status,'Barcode conflict — manual review');
});
test('conditional instructions support exact category total, average, and count with no cell changes',()=>{
 const rows=[['Amount','Status'],['12','Paid'],['23','Pending'],['3','paid'],['','']];const before=JSON.stringify(rows);
 for(const [q,f,v] of [['Total Amount where Status = "Paid"','SUMIF',15],['Average Amount where Status = "Paid"','AVERAGEIF',7.5],['Count rows where Status = "Paid"','COUNTIF',2]]){const plan=suggestCalculationFormula(rows,q);assert.equal(plan.operation,f);assert.equal(spreadsheetFormula(rows,plan.formula),v);}
 assert.equal(JSON.stringify(rows),before);for(const q of ['Total Amount where Status = "P*"','Total Amount where Status = "Paid" or true','Count rows where Status = "0001"','Count rows Amount where Status = "Paid"'])assert.throws(()=>suggestCalculationFormula(rows,q));assert.throws(()=>suggestCalculationFormula([['Barcode','Status'],['0001','Paid']],'Total Barcode where Status = "Paid"'));
});
test('region refuses competing aligned barcode headings and accepts additional unrelated labels',()=>{
 const words=[word('Vitamin',40),word('D',104),word('Name',430),word('Barcode',700)];assert.ok(suggestFieldRegion(words,1000,600));assert.equal(suggestFieldRegion([...words,word('Barcode',900)],1000,600),null);
});
test('Paddle local multi-page JSON import retains zeros and rejects invalid strike markup',()=>{
 const page=(name,code)=>({parsing_res_list:[{block_label:'table',block_content:`<table><tr><th>Name</th><th>Barcode</th></tr><tr><td>${name}</td><td>${code}</td></tr></table>`}]});const result=paddleNamelistDraft(JSON.stringify([page('Sample A','0001'),page('Sample B','0002')]));assert.deepEqual(result.rows,[{n:'Sample A',b:'0001'},{n:'Sample B',b:'0002'}]);assert.equal(paddleNamelistDraft(JSON.stringify(page('Sample C','<del>0003'))).rows.length,0);assert.throws(()=>paddleNamelistDraft(JSON.stringify([page('Sample A','0001'),{}])));
});
test('advanced instruction supports AND, numeric comparison, min/max and blank numeric exclusion',()=>{
 const rows=[['Amount','Status','Qty'],['12','Paid','2'],['23','Pending','5'],['3','paid','1'],['8','Paid','4'],['','','']];const before=JSON.stringify(rows);
 for(const [q,f,v] of [['Total Amount where Status = "Paid" and Qty >= 2','SUMIFS',20],['Average Amount where Status = "Paid" and Qty >= 2','AVERAGEIFS',10],['Count rows where Qty < 3','COUNTIFS',2],['Count rows where Qty <> 2','COUNTIFS',3],['Minimum Amount where Status = "Paid"','MINIFS',3],['Maximum Amount where Status = "Paid"','MAXIFS',12],['Count rows where Qty >= 1 and Qty <= 4 and Status = "Paid"','COUNTIFS',3]]){const plan=suggestCalculationFormula(rows,q);assert.equal(plan.operation,f);assert.equal(spreadsheetFormula(rows,plan.formula),v,q);}
 assert.equal(JSON.stringify(rows),before);
 for(const q of ['Count rows where Qty >= 1 or Qty <= 2','Count rows where Status = "Paid" and Qty > 1 and Qty < 4 and Amount > 0','Count rows where Qty >= 0001','Count rows where Qty = 1234567890123456','Count rows where Status <> "Paid"','Count rows where Status = "Paid" and Qty = 2 and nope'])assert.throws(()=>suggestCalculationFormula(rows,q),q);
 assert.throws(()=>suggestCalculationFormula([['Barcode'],['1234']],'Count rows where Barcode >= 1'));
 assert.equal(spreadsheetFormula([['Status'],['Research and Development'],['Paid']],suggestCalculationFormula([['Status'],['Research and Development'],['Paid']],'Count rows where Status = "Research and Development"').formula),1);
});
