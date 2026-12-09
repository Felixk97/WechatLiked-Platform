import {encryptionArgs,layoutLines,detectAlignedRows,twoColumnLines,reconstructionPages,parseVerticalMerges,applyVerticalMerges} from './advanced-core.mjs';
import {xml} from './data.mjs';
import {rgbaImage} from './design-core.mjs';

// Decode only supported PDF image operations. Images are appended after each page's
// editable text, rather than claiming exact original positioning.
export async function extractWordImages(pdfjs,page,active,limit=10){
 const ops=await page.getOperatorList(),out=[],seen=new Set();
 for(let i=0;i<ops.fnArray.length&&out.length<limit;i++){
  if(!active())throw Error('Session ended');
  const op=ops.fnArray[i],args=ops.argsArray[i];let im;
  if(op===pdfjs.OPS.paintInlineImageXObject)im=args[0];
  else if(op===pdfjs.OPS.paintImageXObject){const key=args[0];if(typeof key!=='string'||seen.has(key))continue;seen.add(key);const store=key.startsWith('g_')?page.commonObjs:page.objs;
   im=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Image decode timed out')),10000);try{store.get(key,value=>{clearTimeout(timer);resolve(value)})}catch(e){clearTimeout(timer);reject(e)}});
  }else continue;
  if(!active())throw Error('Session ended');
  if(!im||!Number.isInteger(im.width)||!Number.isInteger(im.height)||im.width<1||im.height<1||im.width*im.height>8000000)continue;
  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;try{const ctx=c.getContext('2d');if(im.bitmap)ctx.drawImage(im.bitmap,0,0);else ctx.putImageData(new ImageData(rgbaImage(im),im.width,im.height),0,0);const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG export failed')),'image/png'));if(!active())throw Error('Session ended');out.push({bytes:new Uint8Array(await blob.arrayBuffer()),width:im.width,height:im.height});}finally{c.width=c.height=1;}
 }return out;
}
export function wordImageMarkup(id,width,height,maxWidth,maxHeight){
 if(!Number.isInteger(id)||id<1||![width,height,maxWidth,maxHeight].every(x=>Number.isFinite(x)&&x>0))throw Error('Invalid image dimensions');
 const scale=Math.min(.75,maxWidth/width,maxHeight/height),cx=Math.max(1,Math.round(width*scale*12700)),cy=Math.max(1,Math.round(height*scale*12700));
 return `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Image ${id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

export async function encryptPDF(bytes,user,owner,create){const args=encryptionArgs(user,owner);const q=await create();try{q.FS.writeFile('/input.pdf',bytes);const status=q.callMain(args);if(typeof status==='number'&&status!==0)throw Error('PDF encryption failed.');const out=new Uint8Array(q.FS.readFile('/output.pdf'));if(out.length<10)throw Error('Empty encryption result');return out;}finally{for(const n of ['/input.pdf','/output.pdf'])try{q.FS.unlink(n)}catch{}}}
// Lossless structural optimization: no rasterization, downsampling or JPEG conversion.
// The caller verifies the output page count; the original wins if no space is saved.
export async function optimizePDF(bytes,create){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<10||bytes.byteLength>30e6)throw Error('Choose a PDF of 30 MB or less.');
 const q=await create();
 try{
  q.FS.writeFile('/input.pdf',bytes);
  const status=q.callMain(['--object-streams=generate','--stream-data=compress','--recompress-flate','--compression-level=9','/input.pdf','/output.pdf']);
  if(typeof status==='number'&&status!==0)throw Error('PDF optimization failed or reported warnings.');
  const out=new Uint8Array(q.FS.readFile('/output.pdf'));
  if(out.length<10||out.length>60e6)throw Error('Invalid or oversized optimization result.');
  return out.length<bytes.length?out:bytes;
 }finally{for(const n of ['/input.pdf','/output.pdf'])try{q.FS.unlink(n)}catch{}}
}
// Bound allocations before creating a canvas; preserve the original resolution limits.
export function boundedRasterViewport(page,{scale=2,width=1800,height=2400}={}){
 const base=page.getViewport({scale:1});
 if(![base.width,base.height,scale,width,height].every(v=>Number.isFinite(v)&&v>0))throw Error('Invalid PDF page dimensions');
 const chosen=Math.min(scale,width/base.width,height/base.height);let viewport=page.getViewport({scale:chosen});
 // Floating-point arithmetic can exceed a pixel boundary by a tiny fraction.
 if((viewport.width>width||viewport.height>height)&&viewport.width<=width+1e-7&&viewport.height<=height+1e-7)viewport=page.getViewport({scale:chosen*(1-1e-12)});
 if(![viewport.width,viewport.height].every(v=>Number.isFinite(v)&&v>0)||Math.ceil(viewport.width)>width||Math.ceil(viewport.height)>height)throw Error('PDF raster dimensions exceed supported limits');
 return {base,viewport};
}
function requireActive(active){if(!active())throw Error('Session ended');}
export async function recognizePDF(pdfjs,bytes,worker,active,report){
 requireActive(active);const task=pdfjs.getDocument({data:bytes,isEvalSupported:false,useWorkerFetch:false});
 try{const doc=await task.promise;requireActive(active);if(doc.numPages>30)throw Error('OCR supports up to 30 pages per operation.');const pages=[];let chars=0;
 for(let n=1;n<=doc.numPages;n++){requireActive(active);report(`Recognizing page ${n} of ${doc.numPages}…`);const p=await doc.getPage(n);let c;
 try{requireActive(active);const {viewport}=boundedRasterViewport(p,{scale:2.2,width:2200,height:3000});c=document.createElement('canvas');c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);await p.render({canvasContext:c.getContext('2d'),viewport}).promise;requireActive(active);const r=await worker.recognize(c);requireActive(active);const text=r.data.text||'';if(typeof text!=='string'||(chars+=text.length)>2e6)throw Error('OCR text exceeds 2 million characters. Split the source PDF.');pages.push(text);}finally{if(c)c.width=c.height=1;p.cleanup?.();}}
 return pages;}finally{await task.destroy();}}
// Best-effort reconstruction: text, optional simple tables and appended supported raster images. Word may reflow.
export async function wordFromPDF(pdfjs,bytes,Zip,active,report,options={}){
 const task=pdfjs.getDocument({data:bytes,isEvalSupported:false,useWorkerFetch:false,isOffscreenCanvasSupported:false,isImageDecoderSupported:false,maxImageSize:8000000});
 try{const doc=await task.promise;const selected=reconstructionPages(options.pages,doc.numPages);let body='',count=0,lastSection='',media=[],mediaBytes=0,tableIndex=0;const merges=parseVerticalMerges(options.verticalMerges);if(merges.length&&(!options.tables||!options.sparse||options.columns))throw Error('Enable tables and blank cells, and disable two-column reading order for vertical merges.');
 for(const [index,n] of selected.entries()){if(!active())throw Error('Session ended');report(`Reconstructing source page ${n} (${index+1} of ${selected.length})…`);const page=await doc.getPage(n);try{const v=page.getViewport({scale:1}),content=await page.getTextContent(),rawLines=layoutLines(content.items,content.styles,v),width=Number.isFinite(v.width)?Math.max(72,Math.min(1584,v.width)):595.3,height=Number.isFinite(v.height)?Math.max(72,Math.min(1584,v.height)):841.9,margin=Math.min(36,width/8,height/8),tw=x=>Math.round(x*20),usable=width-2*margin,lines=options.columns?twoColumnLines(rawLines,v.width,options.columnSplit??50):rawLines;
 const section=`<w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="${tw(width)}" w:h="${tw(height)}"${width>height?' w:orient="landscape"':''}/><w:pgMar w:top="${tw(margin)}" w:bottom="${tw(margin)}" w:left="${tw(margin)}" w:right="${tw(margin)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
 let previous=height-margin,previousColumn=null;
 for(const group of (options.tables&&!options.columns?detectAlignedRows(lines,{sparse:!!options.sparse,spans:!!options.spans,vertical:merges.length>0}):lines.map(l=>({kind:'line',lines:[l]})))){if(group.kind==='table'){tableIndex++;group.lines=applyVerticalMerges(group.lines,merges.filter(m=>m.table===tableIndex));
 const first=group.lines[0],left=Math.max(0,Math.min(usable-1,first.parts[0].x-margin));const start=first.parts[0].x;const widths=first.parts.map((p,i)=>Math.max(20,i+1<first.parts.length?first.parts[i+1].x-p.x:Math.min(usable-left-(p.x-start),Math.max(50,p.width+12))));const total=widths.reduce((a,b)=>a+b,0),scale=Math.min(1,(usable-left)/total);const grid=widths.map(w=>`<w:gridCol w:w="${Math.max(1,tw(w*scale))}"/>`).join('');
 body+=`<w:tbl><w:tblPr><w:tblW w:w="${Math.max(1,tw(total*scale))}" w:type="dxa"/><w:tblInd w:w="${tw(left)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${group.lines.map(l=>'<w:tr>'+l.parts.map((p,i)=>p.covered?'':`<w:tc><w:tcPr><w:tcW w:w="${Math.max(1,tw(widths.slice(i,i+(p.span||1)).reduce((a,b)=>a+b,0)*scale))}" w:type="dxa"/>${p.span>1?`<w:gridSpan w:val="${p.span}"/>`:''}${p.vMerge?`<w:vMerge w:val="${p.vMerge}"/>`:''}</w:tcPr><w:p>${(p.runs||[p]).map(r=>`<w:r><w:rPr>${r.font?`<w:rFonts w:ascii="${r.font}" w:hAnsi="${r.font}"/>`:''}${r.bold?'<w:b/>':''}${r.italic?'<w:i/>':''}<w:sz w:val="${Math.round(r.size*2)}"/></w:rPr><w:t xml:space="preserve">${xml((r.prefix||'')+r.text)}</w:t></w:r>`).join('')}</w:p></w:tc>`).join('')+'</w:tr>').join('')}</w:tbl>`;previous=group.lines.at(-1).y;count+=group.lines.length;continue;
 }const l=group.lines[0];const first=l.parts[0],column=l.column??null,changed=column!==previousColumn&&previousColumn!==null,origin=column===1?v.width*(options.columnSplit??50)/100:0,gap=changed?8:Math.max(0,Math.min(120,previous-l.y-first.size)),left=Math.max(0,Math.min(usable-1,first.x-origin-margin)),tabs=[],runs=[];previousColumn=column;let prev=null;
 for(const x of l.parts){let prefix='';if(prev){const distance=x.x-(prev.x+Math.max(0,prev.width));if(distance>Math.max(10,prev.size*1.1)&&x.x-origin-margin>left&&x.x-origin-margin<usable){tabs.push(tw(x.x-origin-margin-left));prefix='<w:tab/>';}else if(!/\s$/.test(prev.text)&&!/^\s/.test(x.text)&&(prev.width<=0||distance>Math.max(0.8,Math.min(prev.size,x.size)*.15)))prefix='<w:t xml:space="preserve"> </w:t>';}
 runs.push(`<w:r><w:rPr>${x.font?`<w:rFonts w:ascii="${x.font}" w:hAnsi="${x.font}"/>`:''}${x.bold?'<w:b/>':''}${x.italic?'<w:i/>':''}<w:sz w:val="${Math.round(x.size*2)}"/></w:rPr>${prefix}<w:t xml:space="preserve">${xml(x.text)}</w:t></w:r>`);prev=x;}
 const stops=[...new Set(tabs)].sort((a,b)=>a-b).map(t=>`<w:tab w:val="left" w:pos="${t}"/>`).join('');body+=`<w:p><w:pPr>${stops?'<w:tabs>'+stops+'</w:tabs>':''}<w:spacing w:before="${tw(gap)}" w:after="0"/><w:ind w:left="${tw(left)}"/></w:pPr>${runs.join('')}</w:p>`;previous=l.y;count++;}
 if(!lines.length)body+='<w:p><w:r><w:t>[No selectable text on this page. Use OCR on the original PDF.]</w:t></w:r></w:p>';
 if(options.images&&media.length<40){const images=await extractWordImages(pdfjs,page,active,Math.min(10,40-media.length));for(const im of images){mediaBytes+=im.bytes.length;if(mediaBytes>40e6)throw Error('Extracted images exceed 40 MB; split the source PDF.');media.push(im);body+=wordImageMarkup(media.length,im.width,im.height,usable,height/2);}}
 if(index<selected.length-1)body+='<w:p><w:pPr>'+section+'</w:pPr></w:p>';else lastSection=section;
 }finally{page.cleanup?.();}}
 if(merges.some(m=>m.table>tableIndex))throw Error('Vertical merge refers to a table that was not reconstructed.');if(!active())throw Error('Session ended');if(!count&&!media.length)throw Error('No selectable text or supported images. Use OCR for scanned pages.');const z=new Zip();z.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');z.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');if(media.length){for(const [i,im] of media.entries())z.file(`word/media/image${i+1}.png`,im.bytes);z.file('word/_rels/document.xml.rels',`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${media.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i+1}.png"/>`).join('')}</Relationships>`);}z.file('word/document.xml',`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}${lastSection}</w:body></w:document>`);return await z.generateAsync({type:'uint8array'});
 }finally{await task.destroy();}}

// Fresh raster pages plus invisible English OCR text. No original PDF objects are copied.
// Not a redaction tool: OCR makes visible text searchable and can make mistakes.
export async function searchablePDF(pdfjs,lib,bytes,worker,active,report){
 requireActive(active);const {ocrWords}=await import('./advanced-core.mjs');requireActive(active);const task=pdfjs.getDocument({data:bytes,isEvalSupported:false,useWorkerFetch:false});
 try{const doc=await task.promise;requireActive(active);if(doc.numPages>20)throw Error('Searchable PDF supports up to 20 pages per operation.');const out=await lib.PDFDocument.create(),font=await out.embedFont(lib.StandardFonts.Helvetica);let words=0,total=0;
 for(let n=1;n<=doc.numPages;n++){requireActive(active);report(`Creating searchable page ${n} of ${doc.numPages}…`);const p=await doc.getPage(n);let c;
 try{requireActive(active);const {base:v,viewport:vp}=boundedRasterViewport(p);c=document.createElement('canvas');c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);await p.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;requireActive(active);const r=await worker.recognize(c,{}, {text:true,tsv:true});requireActive(active);const box=ocrWords(r.data.tsv,c.width,c.height);if(words+box.length>100000)throw Error('OCR word limit exceeded. Split the source PDF.');const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Page image export failed')),'image/png'));requireActive(active);total+=blob.size;if(total>80e6)throw Error('Rasterized pages exceed 80 MB; split the source PDF first.');const raster=await blob.arrayBuffer();requireActive(active);const image=await out.embedPng(raster);requireActive(active);const page=out.addPage([v.width,v.height]),sx=v.width/c.width,sy=v.height/c.height;page.drawImage(image,{x:0,y:0,width:v.width,height:v.height});for(const b of box){const size=Math.max(.5,Math.min(b.h*sy*.8,b.w*sx/Math.max(.01,font.widthOfTextAtSize(b.text,1))));page.drawText(b.text,{x:b.x*sx,y:v.height-(b.y+b.h)*sy,size,font,opacity:0});words++;}}finally{if(c)c.width=c.height=1;p.cleanup?.();}}
 requireActive(active);if(!words)throw Error('No English OCR text recognized; no searchable PDF was exported.');const result=await out.save();requireActive(active);if(result.byteLength>80e6)throw Error('Searchable PDF exceeds 80 MB. Split the source PDF.');return result;}finally{await task.destroy();}
}

// OCR plain-text reconstruction, with a page break for each scanned page.
export async function wordFromOCR(pages,Zip){
 if(!Array.isArray(pages)||!pages.length||pages.length>30||pages.some(p=>typeof p!=='string')||pages.reduce((n,p)=>n+p.length,0)>2e6)throw Error('Invalid or oversized OCR text');
 if(!pages.some(p=>p.trim()))throw Error('No text recognized');
 const z=new Zip();
 z.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 z.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
 const content=pages.map(p=>p.split(/\r?\n/).map(line=>`<w:p><w:r><w:t xml:space="preserve">${xml(line)}</w:t></w:r></w:p>`).join('')).join('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
 z.file('word/document.xml',`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${content}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`);
 return z.generateAsync({type:'uint8array'});
}

// Conservative native edit. Verify extracted text before releasing the resulting file.
// Old unreferenced objects may remain: this is NOT a confidential-data removal tool.
export async function replaceNativeText(lib,pdfjs,bytes,pageNumber,find,replacement,active){
 const {replaceLiteralText}=await import('./advanced-core.mjs');
 if(!Number.isInteger(pageNumber)||pageNumber<1)throw Error('Choose a valid page number');
 const inspect=async data=>{const task=pdfjs.getDocument({data:data.slice(),isEvalSupported:false,useWorkerFetch:false});try{const d=await task.promise;if(pageNumber>d.numPages)throw Error('Page does not exist');return (await (await d.getPage(pageNumber)).getTextContent()).items.filter(x=>typeof x.str==='string').map(x=>x.str);}finally{await task.destroy();}};
 const before=await inspect(bytes);if(!active())throw Error('Session ended');if(before.filter(x=>x===find).length!==1)throw Error('Find text must match exactly one complete selectable text fragment on this page.');
 const doc=await lib.PDFDocument.load(bytes,{updateMetadata:false});const page=doc.getPage(pageNumber-1),name=lib.PDFName.of('Contents');const contents=page.node.lookup(name);let stream=contents;if(contents instanceof lib.PDFArray){if(contents.size()!==1)throw Error('Multiple page content streams are unsupported');stream=contents.lookup(0);}
 if(!(stream instanceof lib.PDFRawStream))throw Error('Unsupported PDF content stream');
 const decoded=lib.decodePDFRawStream(stream).decode(),edited=replaceLiteralText(decoded,find,replacement);if(!active())throw Error('Session ended');
 // New page-local stream prevents modifying another page sharing the original stream.
 page.node.set(name,doc.context.register(doc.context.flateStream(edited)));
 const result=await doc.save();if(!active())throw Error('Session ended');const after=await inspect(result);const expected=before.map(x=>x===find?replacement:x);
 if(after.length!==expected.length||after.some((x,i)=>x!==expected[i]))throw Error('Output text verification failed. No edited PDF was exported.');if(!active())throw Error('Session ended');return result;
}

// Visual fidelity option. One rendered page per Word section; page contents are images,
// not editable text. Local-only; bounded pixel and aggregate media budgets.
export async function visualWordFromPDF(pdfjs,bytes,Zip,active,report,makeCanvas=()=>document.createElement('canvas')){
 const task=pdfjs.getDocument({data:bytes,isEvalSupported:false,useWorkerFetch:false,isOffscreenCanvasSupported:false,isImageDecoderSupported:false,maxImageSize:8000000});
 try{const doc=await task.promise;if(!Number.isInteger(doc.numPages)||doc.numPages<1||doc.numPages>30)throw Error('Visual Word supports 1–30 pages');const z=new Zip();let body='',last='',total=0;const relationships=[];
 for(let n=1;n<=doc.numPages;n++){
  if(!active())throw Error('Session ended');report(`Rendering page ${n} of ${doc.numPages}…`);const page=await doc.getPage(n),c=makeCanvas();
  try{const v=page.getViewport({scale:1});if(![v.width,v.height].every(q=>Number.isFinite(q)&&q>=72&&q<=1584))throw Error('Page dimensions outside supported Word range');const vp=page.getViewport({scale:Math.min(2,2400/v.width,3000/v.height)});c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);await page.render({canvasContext:c.getContext('2d'),viewport:vp,background:'white'}).promise;if(!active())throw Error('Session ended');const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Could not encode page')),'image/png'));total+=blob.size;if(!blob.size||total>45e6)throw Error('Rendered pages exceed 45 MB; split the PDF');z.file(`word/media/image${n}.png`,new Uint8Array(await blob.arrayBuffer()));relationships.push(`<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${n}.png"/>`);
  const tw=x=>Math.round(x*20),section=`<w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="${tw(v.width)}" w:h="${tw(v.height)}"${v.width>v.height?' w:orient="landscape"':''}/><w:pgMar w:top="0" w:bottom="0" w:left="0" w:right="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
  // Reserve a few points for Word's paragraph/section markers to avoid blank overflow pages.
  const image=wordImageMarkup(n,c.width,c.height,v.width-4,v.height-6).replace('<w:p>','<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>');body+=image;if(n<doc.numPages)body+='<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>'+section+'</w:pPr></w:p>';else last=section;
  }finally{c.width=c.height=1;page.cleanup?.();}
 }
 if(!active())throw Error('Session ended');z.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');z.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');z.file('word/_rels/document.xml.rels',`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships.join('')}</Relationships>`);z.file('word/document.xml',`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}${last}</w:body></w:document>`);return await z.generateAsync({type:'uint8array',compression:'DEFLATE'});
 }finally{await task.destroy();}
}

// All-or-nothing output for a bounded list of pages. Each step verifies extracted text
// using the existing conservative single-page native replacement path.
export async function replaceNativeTextBatch(lib,pdfjs,bytes,selection,find,replacement,active,report=()=>{},edit=replaceNativeText){
 const {reconstructionPages}=await import('./advanced-core.mjs');if(!String(selection).trim())throw Error('Choose pages to edit.');
 const doc=await lib.PDFDocument.load(bytes,{updateMetadata:false}),pages=reconstructionPages(selection,doc.getPageCount(),10);let current=bytes;
 try{for(const [i,page] of pages.entries()){if(!active())throw Error('Session ended');report(`Verifying text edit ${i+1}/${pages.length} (page ${page})…`);const next=await edit(lib,pdfjs,current,page,find,replacement,active);if(current!==bytes&&current!==next)current.fill(0);current=next;}if(!active())throw Error('Session ended');return current;}catch(e){if(current!==bytes)current.fill(0);throw e;}
}
