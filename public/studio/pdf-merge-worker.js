/* Local PDF worker. File contents never leave this worker except as the output PDF. */
let busy=false,pendingRead=null;
async function readPDFInput(file,index){
 try{return new Uint8Array(await file.arrayBuffer());}catch(error){
  if(pendingRead)throw Error('Conflicting PDF input read.');
  return new Promise((resolve,reject)=>{pendingRead={index,size:file.size,resolve,reject};self.postMessage({type:'read-input',index});});
 }
}
self.onmessage=async ({data})=>{
 if(data?.type==='input-bytes'){
  const p=pendingRead;if(!p)return;pendingRead=null;
  if(data.index!==p.index||!(data.bytes instanceof Uint8Array)||data.bytes.byteLength!==p.size)p.reject(Error('Invalid transferred PDF input.'));else p.resolve(data.bytes);return;
 }
 if(!['merge','watermark','optimize'].includes(data?.type)||busy)return;
 busy=true;
 try{
  const files=data.files;
  if(data.type==='optimize'){
   if(!Array.isArray(files)||files.length!==1||typeof files[0]?.arrayBuffer!=='function'||!Number.isSafeInteger(files[0].size)||files[0].size<10||files[0].size>30e6)throw Error('Choose one PDF of 30 MB or less.');
   importScripts('./vendor/pdf-lib.min.js');
   const original=await readPDFInput(files[0],0);
   const lib=self.PDFLib;
   // Do not optimize password-protected input or documents with known signature fields.
   const before=await lib.PDFDocument.load(original,{updateMetadata:false});
   const count=before.getPageCount();if(!count||count>500)throw Error('Optimization supports 1–500 pages.');
   if(before.getForm().getFields().some(f=>f instanceof lib.PDFSignature))throw Error('Signed or signature-enabled PDFs are not supported.');
   self.postMessage({type:'progress',message:'Optimizing PDF streams locally…'});
   const {optimizePDF}=await import('./advanced-pdf.mjs');
   const factory=(await import('./vendor/qpdf-bundle.mjs')).default;
   const bytes=await optimizePDF(original,factory);
   if(bytes!==original){const after=await lib.PDFDocument.load(bytes,{updateMetadata:false});if(after.getPageCount()!==count)throw Error('Optimized page count differs. Original retained.');}
   self.postMessage({type:'result',bytes},[bytes.buffer]);return;
  }
  if(data.type==='watermark'){
   if(!Array.isArray(files)||!files.length||files.length>20||files.some(f=>!f||typeof f.arrayBuffer!=='function'||!Number.isSafeInteger(f.size)||f.size<1)||files.reduce((n,f)=>n+f.size,0)>60e6)throw Error('Choose 1–20 PDFs, 60 MB total.');
   const {text,opacity}=data.options||{};
   if(typeof text!=='string'||!text.trim()||text.length>100||!Number.isFinite(opacity)||opacity<=0||opacity>1)throw Error('Enter watermark text and opacity 1–100%.');
   importScripts('./vendor/pdf-lib.min.js');importScripts('./vendor/zip.js');
   const lib=self.PDFLib,zip=new self.JSZip();let pages=0,total=0;
   for(const [i,f] of files.entries()){
    self.postMessage({type:'progress',message:`Watermarking ${i+1} / ${files.length}`});
    const d=await lib.PDFDocument.load(await readPDFInput(f,i));
    const list=d.getPages();pages+=list.length;
    if(!list.length||pages>500)throw Error('Batch watermark supports 1–500 pages total.');
    if(list.some(p=>p.getRotation().angle%360!==0))throw Error('Batch watermark requires unrotated pages.');
    const font=await d.embedFont(lib.StandardFonts.HelveticaBold),unit=font.widthOfTextAtSize(text,1);
    if(!Number.isFinite(unit)||unit<=0)throw Error('Unsupported watermark text.');
    for(const p of list){const size=Math.min(64,p.getWidth()*.8/unit);p.drawText(text,{x:(p.getWidth()-unit*size)/2,y:p.getHeight()/2,font,size,color:lib.rgb(.4,.4,.4),opacity});}
    const result=await d.save();total+=result.byteLength;if(total>100e6)throw Error('Watermarked output exceeds 100 MB. Use a smaller batch.');zip.file('watermarked-'+(i+1)+'.pdf',result);
   }
   self.postMessage({type:'progress',message:'Preparing watermark ZIP…'});
   const bytes=await zip.generateAsync({type:'uint8array',compression:'STORE'});self.postMessage({type:'result',bytes},[bytes.buffer]);return;
  }
  if(!Array.isArray(files)||files.length<2||files.length>30||files.some(f=>!f||typeof f.arrayBuffer!=='function'||!Number.isSafeInteger(f.size)||f.size<1)||files.reduce((n,f)=>n+f.size,0)>100e6)throw Error('Select 2–30 PDFs with a combined size of 100 MB or less.');
  importScripts('./vendor/pdf-lib.min.js');
  const out=await self.PDFLib.PDFDocument.create();
  for(const [i,file] of files.entries()){
   self.postMessage({type:'progress',message:`Merging ${i+1} / ${files.length}`});
   const bytes=await readPDFInput(file,i);
   const src=await self.PDFLib.PDFDocument.load(bytes);
   // Copy a source in one call to preserve shared-resource deduplication.
   const indices=src.getPageIndices();
   if(out.getPageCount()+indices.length>2000)throw Error('Combined PDF exceeds the 2,000-page safety limit. Merge smaller batches.');
   self.postMessage({type:'progress',message:`Copying PDF ${i+1} / ${files.length} · ${indices.length} pages`});
   for(const page of await out.copyPages(src,indices))out.addPage(page);
  }
  if(!out.getPageCount())throw Error('No pages to merge.');
  self.postMessage({type:'progress',message:`Saving merged PDF · ${out.getPageCount()} pages…`});
  const bytes=await out.save();self.postMessage({type:'result',bytes},[bytes.buffer]);
 }catch(e){self.postMessage({type:'error',message:(data.type==='watermark'?'Batch watermark failed: ':data.type==='optimize'?'PDF optimization failed: ':'PDF merge failed: ')+String(e.message||e).slice(0,200)});}finally{pendingRead=null;busy=false;}
};
