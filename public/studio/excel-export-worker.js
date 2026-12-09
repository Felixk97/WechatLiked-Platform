// Single-use local export worker. Inputs are cloned by postMessage, never uploaded.
let busy=false;
self.onmessage=async({data})=>{
 if(busy||data?.type!=='export')return;busy=true;
 try{
  let raw;
  if(['native-pivot','native-matrix','native-multi','native-multi-matrix'].includes(data.kind)){
   importScripts('./vendor/zip.js');
   const {exportNativePivotSnapshot}=await import('./native-pivot.mjs');
   self.postMessage({type:'progress',message:'Building and compressing PivotTable locally…'});
   raw=await exportNativePivotSnapshot(data.kind,data.payload,self.JSZip);
  }else{
   importScripts('./vendor/exceljs.js');
   const {exportExcelSnapshot}=await import('./excel-export-core.mjs');
   self.postMessage({type:'progress',message:'Building and compressing workbook locally…'});
   raw=await exportExcelSnapshot(data.kind,data.payload,self.ExcelJS.Workbook);
  }
  const bytes=raw instanceof ArrayBuffer?new Uint8Array(raw):ArrayBuffer.isView(raw)?new Uint8Array(raw.buffer,raw.byteOffset,raw.byteLength):null;
  if(!bytes?.length)throw Error('Empty workbook output.');
  const exact=bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes:bytes.slice();
  self.postMessage({type:'result',bytes:exact},[exact.buffer]);
 }catch(e){self.postMessage({type:'error',message:String(e.message||e).slice(0,200)});}
};
