import test from 'node:test';
import assert from 'node:assert/strict';
import {editWordPreviewParagraph} from '../public/studio/data.mjs';
test('page paragraph edit retains unchanged styles, identical neighbours and placement markers',()=>{
 const text='Same\nSame\n[[TABLE 1]]\n[[PAGE BREAK]]\nEnd', marks=new Map([[0,{bold:true}],[5,{italic:true}],[8,{underline:true}],[text.length-1,{bold:true}]]);
 const result=editWordPreviewParagraph(text,marks,5,'Same','Some more');
 assert.equal(result.text,'Same\nSome more\n[[TABLE 1]]\n[[PAGE BREAK]]\nEnd');assert.deepEqual(result.marks.get(0),{bold:true});assert.deepEqual(result.marks.get(5),{italic:true});assert.deepEqual(result.marks.get(result.text.length-1),{bold:true});assert.equal(marks.size,4);
});
test('page editing allows blank paragraphs and rejects stale offsets, structural markers and newlines',()=>{
 assert.equal(editWordPreviewParagraph('a\n\nb',new Map(),2,'','new').text,'a\nnew\nb');
 assert.throws(()=>editWordPreviewParagraph('abc',new Map(),1,'bc','x'));
 assert.throws(()=>editWordPreviewParagraph('abc',new Map(),0,'abc','[[TABLE 1]]'));
 assert.throws(()=>editWordPreviewParagraph('[[PAGE BREAK]]',new Map(),0,'[[PAGE BREAK]]','x'));
 assert.throws(()=>editWordPreviewParagraph('abc',new Map(),0,'abc','a\nb'));
});
