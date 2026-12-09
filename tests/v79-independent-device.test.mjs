import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {paddleNamelistDraft} from '../public/sample-tally/paddle-draft.mjs';
import {recognitionRecommendation} from '../public/sample-tally/photo-namelist.mjs';
test('actual fictional Paddle 1.8 table shape preserves three exact pairs',()=>{
 const result=paddleNamelistDraft(JSON.stringify({parsing_res_list:[{block_label:'paragraph_title',block_content:'Fictional screening namelist'},{block_label:'table',block_content:'<table><tr><td>Name</td><td>Barcode</td></tr><tr><td>Alex Tan</td><td>000137</td></tr><tr><td>Maya Lim</td><td>000284</td></tr><tr><td>Daniel Lee</td><td>000519</td></tr></table>'}]}));
 assert.deepEqual(result,{rows:[{n:'Alex Tan',b:'000137'},{n:'Maya Lim',b:'000284'},{n:'Daniel Lee',b:'000519'}],issues:0,issueDetails:[]});
});
test('manual Paddle import is independent of experimental vision panel',()=>{
 const html=readFileSync(new URL('../public/sample-tally/index.html',import.meta.url),'utf8');
 assert.ok(html.indexOf('id="photoPaddleResult"')<html.indexOf('id="photoVisionPanel"'));
 assert.match(html,/without depending on another computer/);
 assert.match(recognitionRecommendation('handwriting',true),/manually/);
});
