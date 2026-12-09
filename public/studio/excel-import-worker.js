// Dedicated, single-use local parser. Only static software imports; no user-file requests.
let busy=false;
self.onmessage=async({data})=>{
 if(busy||data?.type!=='read')return;busy=true;
 const progress=message=>self.postMessage({type:'progress',message});
 try{
  const file=data.file;let bytes=data.bytes;if(!(bytes instanceof ArrayBuffer)){if(!file||typeof file.arrayBuffer!=='function'||file.size<1||file.size>10e6)throw Error('Select an XLSX up to 10 MB.');bytes=await file.arrayBuffer();}if(bytes.byteLength<1||bytes.byteLength>10e6)throw Error('Select an XLSX up to 10 MB.');
  importScripts('./vendor/zip.js','./vendor/exceljs.js');
  const {parseWorkbookBytes,workbookSnapshot}=await import('./excel-import-core.mjs');
  progress('Opening workbook locally…');let book;
  try{book=await parseWorkbookBytes(bytes,self.JSZip,self.ExcelJS.Workbook);}catch(e){
   // Legacy prefixed XML normalization requires DOMParser, unavailable in a worker.
   // The main-thread compatibility path repeats the original archive guard.
   if(e.code!=='WORKBOOK_COMPATIBILITY')throw e;
   self.postMessage({type:'compatibility',message:String(e.message||e).slice(0,200)});return;
  }
  const result=await workbookSnapshot(book,{...data.options,progress});self.postMessage({type:'result',result});
 }catch(e){self.postMessage({type:'error',message:String(e.message||e).slice(0,200)});}finally{busy=false;}
};
