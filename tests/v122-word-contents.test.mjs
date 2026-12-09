import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordContents, wordNativeContents, wordContentsParts } from '../public/studio/data.mjs';
const render=(text,title=false)=>'<p '+(title?'title':'item')+'>'+text+'</p>';
test('native Word contents uses a dirty linked TOC field plus cached headings without fake pages',()=>{
 const entries=wordContents('# Overview\nbody\n## 费用\n### Details');
 const s=wordNativeContents(entries,render);
 assert.ok(s.includes(String.raw`TOC \o "1-3" \h \z \u`));
 const a=s.indexOf('w:fldCharType="begin" w:dirty="true"'),b=s.indexOf('w:fldCharType="separate"'),c=s.indexOf('w:fldCharType="end"');
 assert.ok(0<a&&a<b&&b<c);
 assert.match(s.slice(b,c),/Overview.*费用.*Details/);assert.equal(wordNativeContents([],render),'');
});
test('contents settings request field update and three styles carry the intended outline level',()=>{
 const {settings,styles}=wordContentsParts();
 assert.match(settings,/<w:updateFields w:val="true"\/>/);
 for(let i=1;i<=3;i++)assert.match(styles,new RegExp('styleId="Heading'+i+'"[^]*?<w:outlineLvl w:val="'+(i-1)+'"/>'));
});
