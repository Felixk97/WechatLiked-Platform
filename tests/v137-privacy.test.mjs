import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Excel keeps primary privacy warning outside collapsed settings',()=>{
 const s=read('public/studio/more.mjs');assert.match(s,/for\(const child of \[\.\.\.privacy.children\]\)if\(!child.matches\('strong,#privacy-text'\)\)privacyDetails.append\(child\)/);assert.ok(!s.includes('while(privacy.firstChild)privacyDetails.append(privacy.firstChild)'));
});
