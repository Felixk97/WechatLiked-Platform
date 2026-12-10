import {mkdir,copyFile} from 'node:fs/promises';
const dir='public/studio/vendor';await mkdir(dir,{recursive:true});
for(const [source,target] of Object.entries({'qrcode-generator/qrcode.js':'qrcode.js','jsbarcode/dist/JsBarcode.all.min.js':'barcode.js','jszip/dist/jszip.min.js':'zip.js','jsqr/dist/jsQR.js':'jsqr.js','@pdf-lib/fontkit/dist/fontkit.umd.min.js':'fontkit.js','pdf-lib/dist/pdf-lib.min.js':'pdf-lib.min.js','pdfjs-dist/build/pdf.mjs':'pdf.mjs','pdfjs-dist/build/pdf.worker.mjs':'pdf.worker.mjs'}))await copyFile('node_modules/'+source,dir+'/'+target);

await import('./exceljs-browser.mjs');
await mkdir('public/sample-tally/vendor',{recursive:true});
for(const name of ['exceljs.js','jsqr.js','qrcode.js','zip.js'])await copyFile(dir+'/'+name,'public/sample-tally/vendor/'+name);
