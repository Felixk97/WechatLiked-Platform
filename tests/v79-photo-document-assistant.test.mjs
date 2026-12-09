import {test} from 'node:test';
import assert from 'node:assert/strict';
import {photoTableDraft,photoWorkbookPlan} from '../public/studio/advanced-core.mjs';
test('photo table suggestion keeps identifiers and untrusted formulas as literal text',()=>{const draft=photoTableDraft('ID  Amount\n00123  10.5\n=HYPERLINK("x")  20');const p=photoWorkbookPlan(draft,'2','sum');assert.deepEqual(p.rows,[['ID','Amount'],['00123',10.5],['=HYPERLINK("x")',20]]);assert.deepEqual(p.summary,{column:1,row:5,label:'SUM',formula:'SUM(B2:B3)',result:30.5});});
test('reject ragged tables and ambiguous numeric identifiers',()=>{assert.throws(()=>photoWorkbookPlan('A\tB\nOne'));assert.throws(()=>photoWorkbookPlan('ID\tA\n00123\t5','1','sum'),/Leading-zero/);assert.throws(()=>photoWorkbookPlan('ID\tA\nfoo\t1,000','2','sum'));assert.throws(()=>photoWorkbookPlan('A\tB\nx\t2','3','sum'));});
test('preserves text by default, supports explicit average and count',()=>{const t='Name\tQty\nx\t10\ny\t20\nz\t';assert.equal(photoWorkbookPlan(t).rows[1][1],'10');assert.equal(photoWorkbookPlan(t,'2','average').summary.result,15);assert.equal(photoWorkbookPlan(t,'2','count').summary.result,2);});
