// Local workload utilities. No network, persistent storage or document telemetry.
export function startPDFMerge(files,{factory=()=>new Worker(new URL('./pdf-merge-worker.js',import.meta.url)),progress=()=>{},timeout=600000,kind='merge',options={}}={}){
 const label=kind==='watermark'?'Batch watermark':kind==='optimize'?'PDF optimization':'Merge';
 let worker,settled=false,timer,rejectJob;const requested=new Set();let reading=false;
 const cleanup=()=>{clearTimeout(timer);try{worker?.terminate();}catch{}};
 const promise=new Promise((resolve,reject)=>{
  rejectJob=reject;
  const finish=(error,bytes)=>{if(settled)return;settled=true;cleanup();if(error)reject(error);else resolve(bytes);};
  try{
   worker=factory();timer=setTimeout(()=>finish(Error(label+' exceeded its safety time limit. Try a smaller batch.')),timeout);
   worker.onmessage=({data})=>{if(settled)return;if(data?.type==='read-input'){
    const i=data.index,f=files?.[i];if(reading||!Number.isSafeInteger(i)||i<0||i>=files.length||requested.has(i)||!Number.isSafeInteger(f?.size)||f.size<1||f.size>100e6||typeof f.arrayBuffer!=='function'){finish(Error('Invalid PDF input read request.'));return;}
    reading=true;requested.add(i);Promise.resolve().then(()=>f.arrayBuffer()).then(buffer=>{reading=false;if(settled){new Uint8Array(buffer).fill(0);return;}if(!(buffer instanceof ArrayBuffer)||buffer.byteLength!==f.size)throw Error('PDF input size changed.');const bytes=new Uint8Array(buffer);worker.postMessage({type:'input-bytes',index:i,bytes},[buffer]);}).catch(e=>finish(Error('PDF input could not be read: '+String(e.message||e).slice(0,150))));return;
   }if(data?.type==='progress'){try{progress(String(data.message));}catch{/* A status update must not interrupt the job. */}return;}if(data?.type==='result'&&data.bytes instanceof Uint8Array&&data.bytes.length)finish(null,data.bytes);else finish(Error(data?.message||'Invalid PDF worker result.'));};
   worker.onerror=()=>finish(Error('PDF worker could not complete. Prepare the local PDF software and retry with a smaller batch.'));
   worker.onmessageerror=()=>finish(Error('PDF worker output could not be read.'));
   worker.postMessage({type:kind,files,...(kind==='watermark'?{options}: {})});
  }catch(e){finish(e);}
 });
 return {promise,cancel(message=label+' cancelled. No file was exported.'){if(settled)return;settled=true;cleanup();rejectJob(Error(message));}};
}
// Cache the expensive worksheet column count once. Yield between chunks to let the UI repaint.
export async function extractWorksheetRows(sheet,readCell,{active=()=>true,yieldTask=()=>new Promise(r=>setTimeout(r,0)),chunkCells=16000,progress=()=>{},dimensions=null,sparse=false,textBudget={remaining:16e6}}={}){
 const height=dimensions?.height??sheet.rowCount,width=dimensions?.width??Math.max(1,sheet.columnCount);
 if(!Number.isSafeInteger(height)||!Number.isSafeInteger(width)||height<0||width<1||height>50000||width>500||Math.max(1,height)*width>500000)throw Error('Spreadsheet too large or empty.');
 if(!active())throw Error('File or session changed.');
 if(!height)return [['']];
 const rows=new Array(height);let cells=0;
 if(!Number.isSafeInteger(textBudget.remaining)||textBudget.remaining<0)throw Error("Invalid workbook text budget.");
 for(let i=0;i<height;i++){
  // ExcelJS findRow/findCell do not materialize missing rows or cells. Only opt in
  // when missing cells have the ordinary empty-string representation.
  const row=sparse&&typeof sheet.findRow==='function'?sheet.findRow(i+1):sheet.getRow(i+1);
  rows[i]=!row?Array(width).fill(''):Array.from({length:width},(_,j)=>{const cell=sparse&&typeof row.findCell==='function'?row.findCell(j+1):row.getCell(j+1);const value=cell?readCell(cell):'';textBudget.remaining-=String(value??'').length;if(textBudget.remaining<0)throw Error('Workbook text exceeds memory safety limit. Split the workbook into smaller files.');return value;});cells+=width;
  if(cells>=chunkCells&&i+1<height){cells=0;progress(i+1,height);await yieldTask();if(!active())throw Error('File or session changed.');}
 }
 if(!active())throw Error('File or session changed.');
 return rows;
}

// Inspect ZIP directory sizes before ExcelJS expands worksheets. This is a
// declared-size guard, not a guarantee against every malformed compressed file.
export function checkWorkbookArchive(zip,{maxEntries=2048,maxExpanded=100e6,maxPart=20e6}={}){
 const entries=Object.values(zip?.files||{}).filter(e=>!e.dir);let total=0;
 if(!entries.length||entries.length>maxEntries)throw Error('Workbook archive entry limit exceeded.');
 for(const e of entries){
  if(e.unsafeOriginalName&&e.unsafeOriginalName!==e.name)throw Error('Invalid workbook path.');
  // JSZip 3.10.1 normalizes declared zero-length loaded entries to an empty STORE promise.
  const empty=e.unsafeOriginalName===e.name&&e.options?.compression==='STORE'&&e._dataBinary===true&&typeof e._data?.then==='function';
  const size=empty?0:e._data?.uncompressedSize;
  if(!Number.isSafeInteger(size)||size<0||size>maxPart)throw Error('Workbook archive part exceeds safety limit or has invalid size.');
  total+=size;if(total>maxExpanded)throw Error('Workbook expanded size exceeds safety limit.');
 }
 return {entries:entries.length,expandedBytes:total};
}
export async function inspectWorkbookNames(zip,{parser=()=>new DOMParser()}={}){
 checkWorkbookArchive(zip);
 const entry=zip.files['xl/workbook.xml'];if(!entry||entry._data.uncompressedSize>2e6)throw Error('Workbook metadata unavailable or too large.');
 const xml=await entry.async('string');if(xml.length>2e6||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Unsupported workbook metadata.');
 const doc=parser().parseFromString(xml,'application/xml');
 if(doc.getElementsByTagName('parsererror').length)throw Error('Invalid workbook metadata.');
 const root=doc.documentElement,ns=root?.namespaceURI;
 if(root?.localName!=='workbook'||!['http://schemas.openxmlformats.org/spreadsheetml/2006/main','http://purl.oclc.org/ooxml/spreadsheetml/main'].includes(ns))throw Error('Unsupported workbook metadata.');
 const children=node=>Array.from(node?.children??node?.childNodes??[]).filter(e=>e.nodeType===undefined||e.nodeType===1);
 const group=children(root).find(e=>e.localName==='sheets'&&e.namespaceURI===ns);
 const names=children(group).filter(e=>e.localName==='sheet'&&e.namespaceURI===ns).map(e=>e.getAttribute('name'));
 if(!names.length||names.some(n=>typeof n!=='string'||!n.trim()||n.length>31))throw Error('Invalid worksheet names.');
 return names;
}

export function startExcelImport(file,options,{factory=()=>new Worker(new URL('./excel-import-worker.js',import.meta.url)),progress=()=>{},timeout=180000}={}){
 let worker,timer,settled=false,rejectJob;
 const cleanup=()=>{clearTimeout(timer);worker?.terminate();};
 const promise=new Promise((resolve,reject)=>{
  rejectJob=reject;const finish=(error,result)=>{if(settled)return;settled=true;cleanup();error?reject(error):resolve(result);};
  try{worker=factory();timer=setTimeout(()=>finish(Error('Workbook processing timed out. Try a smaller workbook.')),timeout);
   worker.onmessage=({data})=>{if(settled)return;if(data?.type==='progress'){try{progress(String(data.message));}catch{}return;}
    if(data?.type==='compatibility')return finish(null,{compatibility:true});
    if(data?.type==='result'&&Array.isArray(data.result?.rows))return finish(null,data.result);
    finish(Error(data?.message||'Invalid workbook worker result.'));};
   worker.onerror=()=>finish(Error('Workbook worker failed. Prepare local Excel software and try again.'));
   worker.onmessageerror=()=>finish(Error('Workbook output could not be read.'));
   if(file instanceof ArrayBuffer){if(file.byteLength<1||file.byteLength>10e6)throw Error('Select an XLSX up to 10 MB.');worker.postMessage({type:'read',bytes:file,options},[file]);}else worker.postMessage({type:'read',file,options});
  }catch(e){finish(e);}
 });
 return {promise,cancel(){if(settled)return;settled=true;cleanup();rejectJob(Error('Workbook import cancelled.'));}};
}

// Preview renders are scoped to the caller's current page/session. The caller
// owns successful canvases; stale or failed ones are released here.
export async function renderPreviewPage(document,pageNumber,{active=()=>true,createCanvas,onTask=()=>{},maxWidth=1000,maxHeight=1500,maxScale=1.5}={}){
 if(!active())return null;
 let page,canvas,task,retained=false;
 try{
  page=await document.getPage(pageNumber);
  if(!active())return null;
  const original=page.getViewport({scale:1});
  if(!Number.isFinite(original.width)||!Number.isFinite(original.height)||original.width<=0||original.height<=0)throw Error('Invalid PDF preview dimensions.');
  const viewport=page.getViewport({scale:Math.min(maxScale,maxWidth/original.width,maxHeight/original.height)});
  // A mathematically exact bound may exceed the integer by a floating-point ULP.
  if(!Number.isFinite(viewport.width)||!Number.isFinite(viewport.height)||viewport.width<=0||viewport.height<=0||viewport.width>maxWidth+1e-7||viewport.height>maxHeight+1e-7)throw Error('PDF preview exceeds safe dimensions.');
  const w=Math.min(maxWidth,Math.ceil(viewport.width)),h=Math.min(maxHeight,Math.ceil(viewport.height));
  if(!active())return null;
  canvas=createCanvas(w,h);task=page.render({canvasContext:canvas.getContext('2d'),viewport});
  try{onTask(task);}catch(error){try{task.cancel?.();}catch{}await Promise.resolve(task.promise).catch(()=>{});throw error;}
  if(!active()){try{task.cancel?.();}catch{}await Promise.resolve(task.promise).catch(()=>{});return null;}
  await task.promise;
  if(!active())return null;
  retained=true;return {canvas,original};
 }catch(e){if(active())throw e;return null;}
 finally{if(canvas&&!retained){canvas.width=1;canvas.height=1;}page?.cleanup?.();}
}

// Export is isolated from the editor; terminating the worker also interrupts compression.
export function startExcelExport(kind,payload,{factory=()=>new Worker(new URL('./excel-export-worker.js',import.meta.url)),progress=()=>{},timeout=180000}={}){
 let worker,timer,settled=false,finish;
 const promise=new Promise((resolve,reject)=>{
  finish=(error,bytes)=>{if(settled)return;settled=true;clearTimeout(timer);try{worker?.terminate();}catch{}error?reject(error):resolve(bytes);};
  try{worker=factory();timer=setTimeout(()=>finish(Error('Workbook export timed out. Try a smaller workbook.')),timeout);
   worker.onmessage=({data})=>{if(settled)return;if(data?.type==='progress'){try{progress(String(data.message));}catch{}return;}
    if(data?.type==='result'&&data.bytes instanceof Uint8Array&&data.bytes.length)return finish(null,data.bytes);
    finish(Error(data?.message||'Invalid workbook export result.'));};
   worker.onerror=()=>finish(Error('Workbook export worker failed. Prepare local Excel software and retry.'));
   worker.onmessageerror=()=>finish(Error('Workbook export output could not be read.'));
   worker.postMessage({type:'export',kind,payload});
  }catch(e){finish(e);}
 });
 return {promise,cancel(){finish(Error('Workbook export cancelled. No file was exported.'));}};
}
