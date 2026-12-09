import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {RELEASE} from '../public/release-notice.mjs';
test('homepage version matches package release',async()=>{
 const home=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(home,new RegExp('V'+RELEASE+' · Development preview'));
 assert.doesNotMatch(home,/V52 · Security & recovery preview/);
});
