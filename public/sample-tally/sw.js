// Scope /sample-tally/ only. Cache static software, never records/API responses.
const CACHE='lc-tally-shell-ui156-fast3-v79';
const TALLY_RELEASE=156;
self.addEventListener('message',e=>{if(e.data?.type!=='TALLY_RELEASE'||!e.ports?.[0]||!e.source?.url)return;try{const u=new URL(e.source.url);if(u.origin===self.location.origin&&u.pathname==='/tally-update.html')e.ports[0].postMessage({version:TALLY_RELEASE,revision:'156.3'});}catch{}});
const SHELL=['/sample-tally/index.html','/sample-tally/ocr-check.html','/sample-tally/camera-check.html','/sample-tally/camera-check.mjs','/sample-tally/ocr-check.mjs','/sample-tally/ocr-check-core.mjs','/sample-tally/app.js','/sample-tally/update-check.mjs','/sample-tally/namelist-xlsx.mjs','/sample-tally/photo-namelist.mjs','/sample-tally/photo-ocr.mjs','/sample-tally/field-region.mjs','/sample-tally/paddle-draft.mjs','/sample-tally/photo-evidence.mjs','/sample-tally/vision-core.mjs','/sample-tally/vision-cache.mjs','/sample-tally/stream-sha256.mjs','/sample-tally/photo-vision.mjs','/sample-tally/vision-worker.mjs','/sample-tally/vendor/zip.js','/sample-tally/export-core.mjs','/sample-tally/vault-lock.mjs','/sample-tally/vault-recovery.mjs','/sample-tally/camera-fallback.js','/sample-tally/vendor/exceljs.js','/sample-tally/vendor/jsqr.js','/sample-tally/vendor/qrcode.js'];
// Separately prepared, versioned OCR software only. No photos, drafts or API responses.
const OCR_CACHE='lc-tally-ocr-e705e3d06e66582e966e283b-v79';
const OCR_INTEGRITY=/* tally-ocr-integrity-start */{"/studio/vendor/ocr-chi_sim.mjs":"acecef0a64a8925576c16c3c23c6781dc10506458592db7930af75326b62e0de","/studio/vendor/ocr-chi_tra.mjs":"96db0dc61fe711d1e63b02cf52b69f8cedc80120f1b9a378e932f129ed026c2c","/studio/vendor/ocr-core.js":"775a35df6f2ae100e02609443e6bd5cafcd07983dd6175454ca4a432a7730687","/studio/vendor/ocr-eng.mjs":"d17adbd4a75d12479e2ddbde2eb42e807ada14b1314bc4068ebf0b25ceeca248","/studio/vendor/ocr-msa.mjs":"61352bf92be26aee14a3642b8c795da53ff3a16e8ba1f60329b5b9f5a7ceae43","/studio/vendor/ocr-worker.js":"38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842","/studio/vendor/tesseract.js":"10fff78484067759c43028a02a72d76d0b90eb17302bb23b58a9ec5410bc928b"}/* tally-ocr-integrity-end */;
const OCR_BASE=['tesseract.js','ocr-worker.js','ocr-core.js','ocr-eng.mjs'];
const OCR_LANGS=['eng','msa','chi_sim','chi_tra'];
const OCR_PATH='/studio/vendor/';
const ocrPaths=lang=>[...OCR_BASE,...(lang==='eng'?[]:['ocr-'+lang+'.mjs'])].map(n=>OCR_PATH+n);
const OCR_ASSETS=new Set(OCR_LANGS.flatMap(ocrPaths));
async function validOCR(path,r){if(!r?.ok||r.type==='opaque'||!/(javascript|ecmascript)/i.test(r.headers.get('content-type')||'')||!OCR_INTEGRITY[path])return false;const hash=await crypto.subtle.digest('SHA-256',await r.clone().arrayBuffer());return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')===OCR_INTEGRITY[path];}
async function ocrStatus(){const c=await caches.open(OCR_CACHE),verified=new Set();for(const path of OCR_ASSETS)if(await validOCR(path,await c.match(path)))verified.add(path);return Object.fromEntries(OCR_LANGS.map(lang=>[lang,ocrPaths(lang).every(p=>verified.has(p))]));}
let ocrJob=Promise.resolve();
self.addEventListener('message',e=>{const port=e.ports?.[0];if(!port||!e.source?.url)return;let source;try{source=new URL(e.source.url)}catch{return;}if(source.origin!==self.location.origin||!['/sample-tally/','/sample-tally/index.html','/sample-tally/ocr-check.html'].includes(source.pathname))return;const m=e.data||{};if(source.pathname==='/sample-tally/ocr-check.html'&&m.type==='TALLY_OCR_REMOVE')return;if(!['TALLY_OCR_STATUS','TALLY_OCR_PREPARE','TALLY_OCR_REMOVE'].includes(m.type))return;const run=async()=>{try{if(m.type==='TALLY_OCR_PREPARE'){if(!OCR_LANGS.includes(m.language))throw Error('Unsupported OCR language.');const paths=ocrPaths(m.language);if(paths.some(p=>!OCR_INTEGRITY[p]))throw Error('OCR software manifest unavailable. A production build is required.');const c=await caches.open(OCR_CACHE);let done=0;for(const p of paths){if(!await validOCR(p,await c.match(p))){const r=await fetch(p,{cache:'no-store',credentials:'same-origin',redirect:'error'});if(!await validOCR(p,r))throw Error('OCR software integrity check failed.');await c.put(p,r);}port.postMessage({progress:++done,total:paths.length});}}else if(m.type==='TALLY_OCR_REMOVE')await caches.delete(OCR_CACHE);port.postMessage({ready:await ocrStatus()});}catch(err){port.postMessage({error:err.message||'OCR software storage unavailable.'});}};ocrJob=ocrJob.then(run,run);e.waitUntil(ocrJob);});
const OPTIONAL='/sample-tally/vendor/html5-qrcode.min.js';const LAZY=new Set(['/sample-tally/vendor/exceljs.js','/sample-tally/vendor/zip.js']);
// Prepare only software assets, with bounded concurrency. Wait for every in-flight
// write before deleting a failed install cache; the old active cache stays intact.
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 async function prepare(path,optional=false){
  try{const r=await fetch(path,{cache:'no-store',credentials:'same-origin',redirect:'error'});
   if(!r.ok||r.type==='opaque'||!(path.endsWith('.html')?/text\/html/i:/(javascript|ecmascript)/i).test(r.headers.get('content-type')||''))throw Error('Missing tally asset: '+path);
   await c.put(path,r);
  }catch(e){if(!optional)throw e;}
 }
 try{
  const paths=[...SHELL.filter(p=>!LAZY.has(p)),OPTIONAL];
  for(let i=0;i<paths.length;i+=6){const results=await Promise.allSettled(paths.slice(i,i+6).map(p=>prepare(p,p===OPTIONAL)));const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;}
 }catch(e){await caches.delete(CACHE);throw e;}
})()));
// Do not skipWaiting: keep the old application version until its tabs close.
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if((k.startsWith('lc-tally-shell-')&&k!==CACHE)||(k.startsWith('lc-tally-ocr-')&&k!==OCR_CACHE))await caches.delete(k);await clients.claim()})()));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url),path=u.pathname==='/sample-tally/'?'/sample-tally/index.html':u.pathname;if(r.method!=='GET'||u.origin!==self.location.origin||u.search)return;if(OCR_ASSETS.has(path)){e.respondWith((async()=>{try{const c=await caches.open(OCR_CACHE),hit=await c.match(path);if(await validOCR(path,hit))return hit;const res=await fetch(r);return await validOCR(path,res)?res:new Response('OCR software integrity check failed.',{status:503});}catch{return new Response('OCR software unavailable. Prepare the selected language online first.',{status:503});}})());return;}if(!([...SHELL,OPTIONAL].includes(path)))return;e.respondWith((async()=>{const c=await caches.open(CACHE);const hit=await c.match(path);if(hit)return hit;if(LAZY.has(path)){try{const res=await fetch(path,{cache:'no-store',redirect:'error'});if(res.ok&&(path.endsWith('.html')?/text\/html/i:/(javascript|ecmascript)/i).test(res.headers.get('content-type')||'')){await c.put(path,res.clone());return res;}}catch{}}return new Response('Tally software unavailable. Connect online to prepare this feature.',{status:503})})())});
