import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../public/sample-tally/app.js',import.meta.url),'utf8');
test('Sample Tally plays success and duplicate tones only; errors stay visually visible',()=>{
 const start=source.indexOf('function flash(');
 assert.ok(start>=0);
 const block=source.slice(start,source.indexOf('\n}',start)+2);
 assert.match(block,/if \(cls === 'ok'\) beep\(/);
 assert.match(block,/else if \(cls === 'dup'\) beep\(/);
 assert.equal((block.match(/\bbeep\(/g)||[]).length,2);
 assert.doesNotMatch(block,/sawtooth/);
});
