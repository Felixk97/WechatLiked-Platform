import {readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tallyCacheRelease} from './tally-cache-release.mjs';
// Bake hashes of the exact deployed Studio assets into the service worker.
// Trust still depends on the build and the worker itself; this is not independent signing.
const assets=['index.html','studio.css','studio.mjs','more.mjs','data.mjs','design.mjs','design-core.mjs','advanced-core.mjs','advanced-pdf.mjs','formula.mjs','native-pivot.mjs','resize-core.mjs','report-workbook.mjs','workload-core.mjs','pdf-merge-worker.js','excel-import-worker.js','excel-import-core.mjs','excel-export-worker.js','excel-export-core.mjs',...(await readdir('public/studio/vendor')).map(n=>'vendor/'+n)];
const hashes={};for(const name of assets)hashes['/studio/'+name]=createHash('sha256').update(await readFile('public/studio/'+name)).digest('hex');
const sw=await readFile('public/sw.js','utf8');if(!/\/\* integrity-start \*\/.*?\/\* integrity-end \*\//s.test(sw))throw Error('Integrity marker missing');
await writeFile('public/sw.js',sw.replace(/\/\* integrity-start \*\/.*?\/\* integrity-end \*\//s,'/* integrity-start */'+JSON.stringify(hashes)+'/* integrity-end */'));
console.log('Embedded '+assets.length+' Studio asset hashes.');

// Bind the Sample Tally software cache to the exact same deployed OCR assets.
const tallyPath='public/sample-tally/sw.js';const tally=await readFile(tallyPath,'utf8');
const marker=/\/\* tally-ocr-integrity-start \*\/.*?\/\* tally-ocr-integrity-end \*\//s;
if(!marker.test(tally))throw Error('Tally OCR integrity marker missing');
const tallyOCR=Object.fromEntries(['tesseract.js','ocr-worker.js','ocr-core.js','ocr-eng.mjs','ocr-msa.mjs','ocr-chi_sim.mjs','ocr-chi_tra.mjs'].map(n=>{const path='/studio/vendor/'+n;if(!hashes[path])throw Error('Missing OCR build asset: '+path);return [path,hashes[path]];}));
await writeFile(tallyPath,await tallyCacheRelease(tally,tallyOCR));
