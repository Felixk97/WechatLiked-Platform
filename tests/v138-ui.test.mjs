import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('secondary Excel formatting keeps four quick controls and moves existing fields into a collapsible group',()=>{const s=read('public/studio/more.mjs');assert.match(s,/\[\.\.\.formatBar.children\]\.slice\(4\)/);assert.match(s,/secondaryFormat\.append\(secondaryFields\);formatBar\.append\(secondaryFormat\)/);});
test('mobile preview links use existing workspaces and do not replace preview content',()=>{const s=read('public/studio/more.mjs'),d=read('public/studio/design.mjs');assert.match(s,/wordJump.href='#word-preview-start'/);assert.match(s,/wordBack.href='#word-edit-controls'/);assert.match(s,/href="#scan-page-view"/);assert.match(s,/id="scan-page-view"/);assert.match(d,/href="#design-canvas-view"/);assert.match(d,/id="design-canvas-view"/);assert.match(read('public/studio/studio.css'),/@media print\{\.studio-preview-jump\{display:none!important\}\}/);});
test('offline actions remain outside collapsed software removal and above tool list',()=>{const s=read('public/offline-tools/index.html');assert.ok(s.indexOf('id="prepare"')<s.indexOf('id="tools"'));assert.ok(s.indexOf('id="check"')<s.indexOf('id="tools"'));assert.match(s,/<details class="storage-options">/);});
