import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('compact Studio shell keeps warning and session controls visible outside optional links',()=>{
 const h=read('public/studio/index.html');assert.match(h,/id="privacy-text"[^>]*>[^<]*Disconnect Wi-Fi, Ethernet and mobile data/);assert.match(h,/<\/details><div class="session-controls"><div id="cleanup-options">/);assert.match(h,/id="auto-clean" type="checkbox" checked/);assert.match(h,/id="clear-session"/);assert.match(h,/id="offline-gate" hidden/);assert.match(h,/id="privacy-shield" hidden/);
});
test('offline storage management collapses removal actions but not prepare and readiness controls',()=>{
 const h=read('public/offline-tools/index.html');assert.match(h,/id="prepare"[\s\S]*?id="check"[\s\S]*?<details class="storage-options"><summary>Manage downloaded software<\/summary>[\s\S]*?id="remove-selected"[\s\S]*?id="remove"[\s\S]*?<\/details>/);assert.ok(!h.includes('<details class="storage-options" open'));assert.match(read('public/offline-tools/hub.js'),/\$\('#remove'\)\.onclick=\(\)=>\{if\(confirm/);
});
test('compact shell styling is screen-only and empty status consumes no space',()=>{
 const css=read('public/studio/studio.css');assert.match(css,/@media screen \{[\s\S]*?\.session-controls\{display:flex/);assert.match(css,/#status:empty\{display:none\}/);assert.match(css,/\.session-controls>#clear-session\{width:100%\}/);assert.match(css,/:focus-visible/);
});
test('changed Studio assets match shell integrity hashes',()=>{
 const sw=read('public/sw.js');const hashes=JSON.parse(sw.match(/\/\* integrity-start \*\/(.*?)\/\* integrity-end \*\//s)[1]);for(const n of ['index.html','studio.css'])assert.equal(hashes['/studio/'+n],createHash('sha256').update(read('public/studio/'+n)).digest('hex'));
});
