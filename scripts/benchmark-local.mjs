// Synthetic local workload only: no personal files, no server calls.
import {performance} from 'node:perf_hooks';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {parseWorkbookBytes,workbookSnapshot} from '../public/studio/excel-import-core.mjs';
import {filterParticipants} from '../public/sample-tally/export-core.mjs';
const dir=resolve('benchmark-fixtures');await mkdir(dir,{recursive:true});
const metrics=[];async function measure(label,fn){const start=performance.now();const result=await fn();const ms=Math.round(performance.now()-start);metrics.push({label,ms});console.log(`${label}: ${ms} ms`);return result;}
const pdfInputs=await measure('Generate three synthetic 40-page PDFs',async()=>{const inputs=[];for(let n=1;n<=3;n++){const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);for(let p=1;p<=40;p++){const page=doc.addPage([595,842]);page.drawText(`Synthetic document ${n} - page ${p}`,{x:40,y:780,font,size:16});}const bytes=await doc.save();await writeFile(`${dir}/sample-${n}.pdf`,bytes);inputs.push(bytes);}return inputs;});
await measure('PDF merge (Node library, not browser worker)',async()=>{const out=await PDFDocument.create();for(const bytes of pdfInputs){const src=await PDFDocument.load(bytes);for(const p of await out.copyPages(src,src.getPageIndices()))out.addPage(p);}if(out.getPageCount()!==120)throw Error('Incorrect merged page count');const bytes=await out.save();await writeFile(`${dir}/merged-reference.pdf`,bytes);});
const workbook=await measure('Generate 10,000-row synthetic workbook',async()=>{const wb=new ExcelJS.Workbook(),sheet=wb.addWorksheet('Synthetic');sheet.addRow(['ID','Name','Value','Status']);for(let i=1;i<=10000;i++)sheet.addRow([String(i).padStart(6,'0'),`Test ${i}`,i%100,'Sample']);sheet.getColumn(1).width=18;const bytes=await wb.xlsx.writeBuffer();await writeFile(`${dir}/synthetic-10000.xlsx`,bytes);return bytes;});
const book=await measure('Parse XLSX using archive guard and ExcelJS',()=>parseWorkbookBytes(workbook,JSZip,ExcelJS.Workbook));
await measure('Extract workbook snapshot',async()=>{const r=await workbookSnapshot(book,{primary:true});if(r.rows.length!==10001||r.rows[1][0]!=='000001')throw Error('Unexpected workbook rows or leading zeros');});
await measure('Filter and sort 10,000 synthetic participants',()=>{const people=Array.from({length:10000},(_,i)=>({name:`Person ${i}`,barcode:String(i).padStart(6,'0')}));const result=filterParticipants(people,{query:'person 99'});if(result.length!==111)throw Error('Unexpected filter count');});
const report={node:process.version,platform:process.platform,architecture:process.arch,metrics,limitations:'Node library timings only; not physical-device browser responsiveness or AI inference speed.'};await writeFile(`${dir}/benchmark.json`,JSON.stringify(report,null,2)+'\n');console.log(`Synthetic fixtures and report saved in ${dir}`);
