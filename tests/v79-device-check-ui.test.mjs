import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/sample-tally/ocr-check.mjs',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
test('OCR device check retains separate namelist and table test outcomes',async()=>{
 const nodes=Object.fromEntries(['status','result','prepare','check','run','run-table','cancel','labels-summary','table-summary'].map(id=>[id,{dataset:{},textContent:'Not tested'}]));
 let score={passed:true,matched:3,expected:3,recognised:3,warnings:0};
 class Channel{constructor(){this.port1={close(){}};this.port2={owner:this};}}
 const navigator={onLine:true,serviceWorker:{controller:{scriptURL:'https://example.test/sample-tally/sw.js',postMessage(m,[port]){queueMicrotask(()=>port.owner.port1.onmessage({data:{ready:{eng:true}}}));}},addEventListener(){}}};
 const window={};window.top=window.self=window;
 vm.runInNewContext(source,{document:{getElementById:id=>nodes[id]},window,navigator,URL,MessageChannel:Channel,setTimeout,clearTimeout,AbortController,performance,fictionalOCRPhoto:async()=>({}),recognizeNamelistPhoto:async()=>'',assessOCRCheck:()=>score});
 await new Promise(r=>setImmediate(r));
 assert.equal(nodes.run.disabled,false);
 await nodes.run.onclick();assert.equal(nodes['labels-summary'].dataset.result,'pass');assert.match(nodes['labels-summary'].textContent,/3\/3/);
 score={passed:false,matched:2,expected:3,recognised:3,warnings:1};await nodes['run-table'].onclick();assert.equal(nodes['table-summary'].dataset.result,'fail');assert.equal(nodes['labels-summary'].dataset.result,'pass');assert.equal(nodes.result.dataset.layout,'table');assert.equal(nodes.result.dataset.result,'fail');
});
