import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../public/sample-tally/app.js',import.meta.url),'utf8');
test('protected preview API requests retain same-origin Netlify session cookies without cross-origin forwarding',()=>{
 const requests=source.match(/fetch\('\/api\/(?:sample-tally\/|apps)[^\n]*\n?[^\n]*/g)||[];
 assert.equal(requests.length,4);
 for(const request of requests)assert.match(request,/credentials:'same-origin'/);
 assert.doesNotMatch(source,/credentials:'omit'/);
 assert.doesNotMatch(source,/credentials:'include'/);
});
