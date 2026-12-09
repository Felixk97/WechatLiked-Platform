import test from 'node:test';
import assert from 'node:assert/strict';
import {formatWordPreviewParagraph,editWordPreviewParagraph,planFolderArchiveEntries} from '../public/studio/data.mjs';
import {importWorkingConditionalRules} from '../public/studio/report-workbook.mjs';
import {centreCheckedOnCanvas,connectedPaperCorners,rectifyDocument} from '../public/studio/design-core.mjs';
import {replaceNativeTextBatch} from '../public/studio/advanced-pdf.mjs';
import {smoothTransitionMask} from '../public/image-local/refine-core.mjs';

test('numeric cellIs rules import within bounds and reject formulas, invalid operators, date formats',()=>{
 const rows=[['Amount'],['50'],['100']],style={fill:{type:'pattern',pattern:'solid',fgColor:{argb:'FF12ABCD'}}};
 const rule=(operator,formula)=>({type:'cellIs',operator,formulae:[formula],style});
 const sheet={conditionalFormattings:[{ref:'A2:A3',rules:[rule('greaterThan',20),rule('lessThan','90'),rule('equal','50'),rule('equal','A1+2'),rule('between',1)]}]};
 const r=importWorkingConditionalRules(sheet,rows,new Map());assert.deepEqual(r.liveMatchRules.map(x=>[x.rule,x.target]),[['gt','20'],['lt','90'],['number-equals','50']]);assert.equal(r.omittedConditionalRules,2);
 const dates=importWorkingConditionalRules(sheet,rows,new Map([['1:0',{numFmt:'yyyy-mm-dd'}]]));assert.equal(dates.liveMatchRules.length,0);
});
test('paragraph formatting keeps other text styles and marker offsets unchanged',()=>{
 const before='First\nSecond\nLast',marks=new Map([[0,{bold:true}],[6,{color:'#123456'}],[13,{italic:true}]]);
 const revised=editWordPreviewParagraph(before,marks,6,'Second','New\nLine',true);
 const r=formatWordPreviewParagraph(revised,6,'New\nLine','underline');assert.equal(r.text,'First\nNew\nLine\nLast');assert.deepEqual(r.marks.get(0),{bold:true});assert.equal(r.marks.get(15).italic,true);assert.equal(r.marks.get(9),undefined);assert.equal(r.marks.get(6).underline,true);assert.equal(r.marks.get(10).underline,true);
 const clear=formatWordPreviewParagraph(r,6,'New\nLine','clear');assert.equal(clear.marks.has(10),false);assert.equal(clear.marks.has(0),true);assert.throws(()=>formatWordPreviewParagraph(r,6,'Bad','bold'));
});
test('dominant connected paper ignores separate glare and rejects blank or ambiguous photos',()=>{
 const w=160,h=120,make=(rects)=>{const data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,v=rects.some(([l,t,r,b])=>x>=l&&x<=r&&y>=t&&y<=b)?240:40;data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;}return {width:w,height:h,data};};
 const im=make([[35,20,125,100],[4,4,14,14]]),p=connectedPaperCorners(im);assert.deepEqual(p,[[35,20],[125,20],[125,100],[35,100]]);const out=rectifyDocument(im,p);assert.equal(out.width,91);assert.equal(out.height,81);assert.equal(connectedPaperCorners(make([])),null);assert.equal(connectedPaperCorners(make([[0,0,90,100]])),null);assert.equal(connectedPaperCorners(make([[8,15,68,100],[85,15,145,100]])),null);
});
test('centre checked selection without scaling, grouping or moving unselected objects',()=>{
 const a={id:1,x:10,y:10,w:20,h:20,rotation:0},b={id:2,x:50,y:30,w:20,h:20,rotation:0},c={id:3,x:0,y:0,w:5,h:5,rotation:0,locked:true};
 const r=centreCheckedOnCanvas([a,b,c],[1,2],200,100);assert.equal(r[0].x,70);assert.equal(r[0].y,30);assert.equal(r[1].x,110);assert.equal(r[1].y,50);assert.equal(r[1].w,b.w);assert.equal(r[2],c);assert.throws(()=>centreCheckedOnCanvas([a,b,c],[1,3],200,100));assert.equal(a.x,10);
});
test('native text batch validates selection, preserves order, wipes intermediates on failure',async()=>{
 const lib={PDFDocument:{load:async()=>({getPageCount:()=>4})}},bytes=new Uint8Array([1,2,3,4]),log=[],temps=[];const editor=async(l,p,current,page)=>{log.push(page);const out=current.slice();out[page-1]=99;temps.push(out);return out;};
 const r=await replaceNativeTextBatch(lib,{},bytes,'3,1-2','abc','def',()=>true,()=>{},editor);assert.deepEqual(log,[3,1,2]);assert.deepEqual([...r],[99,99,99,4]);assert.deepEqual([...temps[0]],[0,0,0,0]);assert.deepEqual([...bytes],[1,2,3,4]);
 await assert.rejects(replaceNativeTextBatch(lib,{},bytes,'1,1','abc','def',()=>true,()=>{},editor),/Duplicate/);
 let partial;await assert.rejects(replaceNativeTextBatch(lib,{},bytes,'1,2','abc','def',()=>true,()=>{},async(l,p,current,page)=>{if(page===2)throw Error('No matching fragment');partial=current.slice();return partial;}),/No matching/);assert.deepEqual([...partial],[0,0,0,0]);
});
test('mask smoothing preserves hard foreground/background and never mutates input',()=>{
 const mask=Uint8ClampedArray.from([0,0,0,0,0,0,100,140,160,255,0,100,100,140,255,0,100,140,160,255,255,255,255,255,255]);const copy=mask.slice(),r=smoothTransitionMask(mask,5,5);assert.ok(r.count>0);assert.deepEqual(mask,copy);for(let i=0;i<mask.length;i++)if(mask[i]===0||mask[i]===255)assert.equal(r.mask[i],mask[i]);assert.throws(()=>smoothTransitionMask(mask,4,4));
});
test('folder import paths preserve nesting and reject traversal',()=>{assert.deepEqual(planFolderArchiveEntries(['Folder/A/report.pdf','Folder/B/report.pdf']).map(x=>x.name),['Folder/A/report.pdf','Folder/B/report.pdf']);assert.throws(()=>planFolderArchiveEntries(['Folder/../evil.pdf']));});
