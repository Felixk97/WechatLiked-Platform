import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const shellMarker=/const CACHE='lc-tally-shell-[^']+';/;
const ocrMarker=/const OCR_CACHE='lc-tally-ocr-[^']+';/;
const integrityMarker=/\/\* tally-ocr-integrity-start \*\/.*?\/\* tally-ocr-integrity-end \*\//s;
// Build identity includes service-worker logic, mandatory and optional shell bytes,
// and OCR manifest. OCR storage remains reusable when only the UI changes.
export async function tallyCacheRelease(source,ocrHashes,root='public'){
 if(!shellMarker.test(source)||!ocrMarker.test(source)||!integrityMarker.test(source))throw Error('Tally cache release markers missing');
 const list=source.match(/const SHELL=(\[[^\n]+\]);/);
 if(!list)throw Error('Tally shell list missing');
 const paths=JSON.parse(list[1].replaceAll("'",'"'));
 if(!Array.isArray(paths)||!paths.length||new Set(paths).size!==paths.length||paths.some(p=>!/^\/sample-tally\/[a-zA-Z0-9_.\/-]+$/.test(p)||p.split('/').includes('..')))throw Error('Invalid tally shell paths');
 const entries=[];
 for(const p of paths)entries.push([p,sha(await readFile(join(root,p.slice(1))))]);
 const optional=source.match(/const OPTIONAL='([^']+)';/)?.[1];
 if(optional){try{entries.push([optional,sha(await readFile(join(root,optional.slice(1))))]);}catch(e){if(e.code!=='ENOENT')throw e;entries.push([optional,null]);}}
 const ordered=Object.entries(ocrHashes).sort(([a],[b])=>a.localeCompare(b));
 if(!ordered.length||ordered.some(([,h])=>!/^[a-f0-9]{64}$/.test(h)))throw Error('Invalid OCR manifest');
 const ocrId=sha(JSON.stringify(ordered)).slice(0,24);
 const normalized=source.replace(shellMarker,"const CACHE='lc-tally-shell-build';").replace(ocrMarker,"const OCR_CACHE='lc-tally-ocr-build';").replace(integrityMarker,'/* tally-ocr-integrity-start */{}/* tally-ocr-integrity-end */');
 const shellId=sha(JSON.stringify([normalized,entries,ordered])).slice(0,24);
 return normalized.replace(shellMarker,`const CACHE='lc-tally-shell-${shellId}-v79';`).replace(ocrMarker,`const OCR_CACHE='lc-tally-ocr-${ocrId}-v79';`).replace(integrityMarker,'/* tally-ocr-integrity-start */'+JSON.stringify(Object.fromEntries(ordered))+'/* tally-ocr-integrity-end */');
}
