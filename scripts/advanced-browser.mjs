// Package all advanced PDF runtime bytes at build time. No CDN fallback at runtime.
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {build} from 'esbuild';
const dir='public/studio/vendor';
const binary=await readFile('node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm');
await build({stdin:{contents:`import factory from '@neslinesli93/qpdf-wasm';\nexport default ()=>factory({noInitialRun:true,wasmBinary:Uint8Array.from(atob(${JSON.stringify(binary.toString('base64'))}),c=>c.charCodeAt(0)),locateFile(){return 'data:application/octet-stream;base64,'+${JSON.stringify(binary.toString('base64'))};},print(){},printErr(){}});`,resolveDir:process.cwd()},bundle:true,platform:'browser',format:'esm',outfile:dir+'/qpdf-bundle.mjs',external:['fs','path','crypto','node:fs','node:path','node:crypto']});
for(const [src,dst] of [['tesseract.js/dist/tesseract.min.js','tesseract.js'],['tesseract.js/dist/worker.min.js','ocr-worker.js'],['tesseract.js-core/tesseract-core-lstm.wasm.js','ocr-core.js']])await copyFile('node_modules/'+src,dir+'/'+dst);
for(const code of ['eng','msa','chi_sim','chi_tra']){
 const lang=await readFile(`node_modules/@tesseract.js-data/${code}/4.0.0_best_int/${code}.traineddata.gz`);
 await writeFile(dir+`/ocr-${code}.mjs`,`export default ()=>Uint8Array.from(atob(${JSON.stringify(lang.toString('base64'))}),c=>c.charCodeAt(0));\n`);
}
console.log('Packaged QPDF and English, Malay and Chinese OCR software. No runtime CDN required.');
