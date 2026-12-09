import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('privacy warning and cleanup remain available with optional offline links',()=>{
 const html=read('public/studio/index.html');
 assert.match(html,/<p id="privacy-text">[^<]*Online use is not a zero-trace guarantee/);
 assert.match(html,/<details class="lc-privacy-details">[\s\S]*?id="offline-links"[\s\S]*?<\/details>/);
 assert.ok(html.indexOf('id="cleanup-options"')>html.indexOf('</details>'));
 assert.match(html,/id="clear-session"/);
 assert.ok(html.indexOf('id="status"')<html.indexOf('id="work"'));
});
test('optional Studio groups preserve original inputs and actions',()=>{
 const more=read('public/studio/more.mjs');
 assert.match(more,/<summary>Compare or merge a second spreadsheet<\/summary>\$\{choose\('b'/);
 assert.match(more,/<summary>Appearance &amp; logo<\/summary>\$\{field\('QR pattern'/);
 assert.match(more,/<summary>Page layout &amp; spacing<\/summary>\$\{field\('Paper size'/);
});
test('action wrapper reports work and errors without changing cleanup or download gates',()=>{
 const s=read('public/studio/studio.mjs');
 assert.match(s,/const pending='Working…';say\(pending\)/);
 assert.match(s,/await fn\(\);if\(!ended&&\$\('status'\).textContent===pending\)say\('Finished. Review your results.'\)/);
 assert.match(s,/catch\(e\)\{say\(e.message\|\|String\(e\)\);if\(!ended\)\$\('status'\).setAttribute\('data-state','error'\)/);
 assert.match(s,/if\(ended\)scrubWorkspace\(\);else if\(finishAfterAction\)endSession/);
});
