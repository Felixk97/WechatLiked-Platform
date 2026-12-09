import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sealWordDraft,sealWordWorkspace,openWordWorkspace,richWordControlIds} from '../public/studio/data.mjs';
const password='synthetic password test';
function fixture(){
 const controls={font:'Georgia',align:'both',style:'normal','paper-size':'letter','paper-orientation':'landscape','word-line':'1.15','word-running-align':'left','word-table-style':'blue',size:'12','paper-margin':'25','word-spacing':'6','word-underline':true,'word-page-number':true,'word-repeat-table-header':true,'word-keep-table-rows':false,color:'#112233','word-header-text':'Fictional header','word-footer-text':'Fictional footer'};
 const edit={style:'minimal',repeat:'yes',keep:'inherit'};
 return {title:'Fictional title',body:'第一段\n[[PAGE BREAK]]\nTable follows',toc:true,controls,
  marks:[[0,{bold:true,color:'#aaaaaa'}],[2,{fontSize:18,italic:false}]],tables:['Name,Code\nExample,000123','','','',''],
  tableOverrides:Array.from({length:5},()=>({...edit})),pageBreaks:true,inlineTables:false,customMargins:true,
  margins:{top:'7.5',right:'10',bottom:'25',left:'13'}};
}
test('encrypted formatted draft preserves Unicode, marks, tables, layout, and running text',async()=>{
 const draft=fixture();assert.deepEqual([...richWordControlIds].sort(),Object.keys(draft.controls).sort());
 const sealed=await sealWordWorkspace(draft,password);const buf=new Uint8Array(await sealed.arrayBuffer());assert.equal(new TextDecoder().decode(buf.slice(0,8)),'LCWORD02');
 assert.equal((await sealed.text()).includes('Fictional header'),false);
 assert.deepEqual(await openWordWorkspace(sealed,password),{version:2,draft});
 const second=await sealWordWorkspace(draft,password);assert.notDeepEqual(buf,new Uint8Array(await second.arrayBuffer()));
});
test('incorrect password, altered payload, and invalid header do not restore',async()=>{
 const sealed=await sealWordWorkspace(fixture(),password);
 await assert.rejects(openWordWorkspace(sealed,'incorrect password'),/Wrong password/);
 const bytes=new Uint8Array(await sealed.arrayBuffer());bytes[bytes.length-1]^=1;
 await assert.rejects(openWordWorkspace(new Blob([bytes]),password),/damaged draft/);
 bytes[0]^=1;await assert.rejects(openWordWorkspace(new Blob([bytes]),password),/file format/);
});
test('opens the V118 text-only format without inventing formatting',async()=>{
 const draft={title:'Earlier',body:'Only text',toc:false};
 assert.deepEqual(await openWordWorkspace(await sealWordDraft(draft,password),password),{version:1,draft});
});
test('rejects out-of-range controls, oversized table, unsafe marks, and duplicate positions',async()=>{
 for(const change of [
  d=>d.controls.size='100',d=>d.controls['word-page-number']='false',d=>d.margins.top='0',
  d=>d.tables[0]='x'.repeat(20001),d=>d.marks[0][1].color='url(https://example.test)',d=>d.marks[0][1].size=12,
  d=>d.marks[1][0]=d.marks[0][0],d=>d.marks[1][0]=d.body.length,d=>d.pictures=[]
 ]){const d=fixture();change(d);await assert.rejects(sealWordWorkspace(d,password),/Invalid Word workspace/);}
});
const pngFixture=()=>Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=','base64'));
const picture=(options={})=>({width:75,align:'left',place:'before-table',alt:'Fictional diagram',wrap:false,bytes:pngFixture(),...options});
test('V3 draft preserves ordered PNGs and picture placement without exposing alt text',async()=>{
 const draft=fixture(),pictures=[picture(),picture({width:40,align:'right',place:'before-text',wrap:true})];
 const encrypted=await sealWordWorkspace(draft,password,pictures);
 assert.equal(await encrypted.slice(0,8).text(),'LCWORD03');
 assert.equal((await encrypted.text()).includes('Fictional diagram'),false);
 assert.deepEqual(await openWordWorkspace(encrypted,password),{version:3,draft,pictures});
});
test('V3 rejects non-PNG, oversized dimensions, repeated wrapping and unsupported settings',async()=>{
 const tooWide=pngFixture();new DataView(tooWide.buffer).setUint32(16,1601);
 const wrap=picture({width:35,place:'before-text',wrap:true});
 for(const p of [[picture({bytes:Uint8Array.of(1,2,3)})],[picture({bytes:tooWide})],[wrap,wrap],[picture({place:'other'})],Array.from({length:7},()=>picture())]){
  await assert.rejects(sealWordWorkspace(fixture(),password,p),/picture/i);
 }
});

test('automatic backup session retains salt for the session and rotates IV per save',async()=>{
 const {createWordRecoverySession}=await import('../public/studio/data.mjs'),save=await createWordRecoverySession(password),d=fixture();
 const a=await save(d),b=await save({...d,title:'Next save'});
 const x=new Uint8Array(await a.arrayBuffer()),y=new Uint8Array(await b.arrayBuffer());
 assert.deepEqual(x.slice(8,24),y.slice(8,24));assert.notDeepEqual(x.slice(24,36),y.slice(24,36));
 assert.equal((await openWordWorkspace(b,password)).draft.title,'Next save');
});

test('V133 recovery retains two opposite wrapped pictures',async()=>{const draft=fixture(),pictures=[picture({width:35,align:'left',place:'before-text',wrap:true}),picture({width:35,align:'right',place:'before-text',wrap:true})];assert.deepEqual(await openWordWorkspace(await sealWordWorkspace(draft,password,pictures),password),{version:3,draft,pictures});});
