import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as data from '../public/studio/data.mjs';
const a=[['ID','Value'],['001','A'],['002','B']],b=[['ID','Value'],['001','X'],['003','Y']];
test('removed specialized action is rejected instead of silently deduplicating',()=>{assert.throws(()=>data.planWorkbookResult(a,b,{op:'corporate',col:0}),/Unsupported spreadsheet action/);assert.equal(data.corporateExpiryJoin,undefined);});
test('legacy specialized preset is rejected',()=>{assert.throws(()=>data.studioPreset('excel',{op:'corporate',col:1,left:'1',right:'1',matching:'exact'}),/Invalid spreadsheet settings/);});
test('general comparison, append, duplicate removal, cleaning, and reconciliation remain available',()=>{assert.deepEqual(data.planWorkbookResult(a,b,{op:'compare',col:0}).rows.slice(1).map(r=>r.at(-1)),['Matched','Missing']);assert.equal(data.planWorkbookResult(a,b,{op:'merge',col:0}).rows.length,5);assert.equal(data.planWorkbookResult([...a,['001','D']],[],{op:'dedup',col:0}).rows.length,3);assert.deepEqual(data.planWorkbookResult(a,[],{op:'clean',col:0}).rows,a);assert.match(data.planWorkbookResult(a,b,{op:'reconcile',leftKeys:[0],rightKeys:[0]}).message,/Matched: 1 pairs/);});
test('general preset remains valid and specialized option absent from Studio',()=>{assert.equal(data.studioPreset('excel',{op:'reconcile',col:1,left:'1',right:'1',matching:'exact'}).settings.op,'reconcile');const src=readFileSync(new URL('../public/studio/more.mjs',import.meta.url),'utf8');assert.doesNotMatch(src,/corpOption|corpHelp|Company & subsidiary expiry|['"]corporate['"]/);});
