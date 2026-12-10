import {VISION_PROMPT,VISION_LINE_PROMPT,VISION_DTYPE,parseModelVisionRows,checkVisionTest,fictionalMatchStatus,drawVisionTest,visionResource,visionReadFailure} from './vision-core.mjs';
let library,processor,model,ready=false,busy=false,files=new Map(),sealed=false,phase='runtime',format='json';
const nativeFetch=globalThis.fetch.bind(globalThis);
// Only user-selected weights and same-origin packaged runtime. No network during patient inference.
const limitedFetch=async(input,init)=>{const r=visionResource(input,init,self.location.origin);if(r.kind==='missing')return new Response(null,{status:404});if(r.kind==='model'){const f=files.get(r.path);return f?new Response(f,{headers:{'content-length':String(f.size),'content-type':r.path.endsWith('.json')?'application/json':'application/octet-stream'}}):new Response(null,{status:404});}if(sealed)throw Error('Vision runtime network disabled after preparation.');return nativeFetch(r.url,{method:'GET',credentials:'omit',redirect:'error'});};
globalThis.fetch=limitedFetch;
const progress=text=>self.postMessage({type:'progress',text});
let readPhase='image validation';
async function recognize(canvas,maxTokens,mode=format,fictional=false){
 let frame,inputs,ids,generated;
 try{if(fictional)phase='fictional preprocessing';else readPhase='model preprocessing';
 frame=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
 const image=new library.RawImage(frame.data,frame.width,frame.height,4);const prompt=processor.apply_chat_template([{role:'user',content:[{type:'image'},{type:'text',text:mode==='json'?VISION_PROMPT:VISION_LINE_PROMPT}]}],{add_generation_prompt:true});inputs=await processor(prompt,[image]);if(fictional)phase='fictional generation';else readPhase='model generation';ids=await model.generate({...inputs,do_sample:false,max_new_tokens:maxTokens});if(fictional)phase='fictional decoding';else readPhase='model output decoding';generated=ids.slice(null,[inputs.input_ids.dims.at(-1),null]);const raw=processor.batch_decode(generated,{skip_special_tokens:true})[0];if(fictional)phase='fictional output validation';else readPhase='table validation';return parseModelVisionRows(raw,mode);}
 finally{frame?.data.fill(0);for(const t of Object.values(inputs||{}))t?.dispose?.();generated?.dispose?.();ids?.dispose?.();canvas.width=canvas.height=1;}
}
async function prepare(entries){
 if(ready)throw Error('Already prepared.');files=new Map(entries.map(x=>[x.path,x.file]));progress('Loading packaged vision runtime…');library=await import('/image-local/vendor/transformers.min.js');const {env}=library;env.allowLocalModels=true;env.allowRemoteModels=false;env.localModelPath='/__lc_vision_model__/';env.useBrowserCache=false;env.useCustomCache=false;env.fetch=limitedFetch;if(env.backends?.onnx?.wasm){env.backends.onnx.wasm.wasmPaths='/image-local/vendor/';env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false;}
 phase='processor';progress('Loading local processor…');const options={local_files_only:true};processor=await library.AutoProcessor.from_pretrained('smol',options);phase='weights';progress('Loading local model weights…');const Loader=library.AutoModelForVision2Seq??library.AutoModelForImageTextToText;if(!Loader)throw Error('Vision model loader not available.');model=await Loader.from_pretrained('smol',{...options,device:'wasm',dtype:VISION_DTYPE});
 // One bounded format retry; neither format is accepted without exact fictional transcription.
 let matched=false;const failures=[];
 for(const mode of ['json','lines']){
  progress('Checking fictional namelist ('+mode+')…');const c=new OffscreenCanvas(720,240);drawVisionTest(c.getContext('2d'));
  let rows;try{rows=await recognize(c,128,mode,true);}catch(e){if(phase!=='fictional output validation')throw e;failures.push(mode+': invalid output format');continue;}
  if(checkVisionTest(rows)){format=mode;matched=true;break;}failures.push(mode+': '+fictionalMatchStatus(rows));
 }
 if(!matched){phase='fictional exact-match ('+failures.join('; ')+')';throw Error('Synthetic recognition did not match.');}sealed=true;ready=true;self.postMessage({type:'ready'});
}
async function read(file,rotation){readPhase='image validation';if(!ready||!sealed)throw Error('Prepare and test the model first.');if(!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>15e6||![0,90,180,270].includes(rotation))throw Error('Invalid image.');progress('Analysing photo on this device…');readPhase='image decoding';const bitmap=await createImageBitmap(file);let c;try{readPhase='image preparation';if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>60e6)throw Error('Image too large.');const s=Math.min(1,2048/Math.max(bitmap.width,bitmap.height)),w=Math.max(1,Math.round(bitmap.width*s)),h=Math.max(1,Math.round(bitmap.height*s));c=new OffscreenCanvas(rotation%180?h:w,rotation%180?w:h);const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.translate(c.width/2,c.height/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(bitmap,-w/2,-h/2,w,h);const rows=await recognize(c,2048);self.postMessage({type:'result',rows});}finally{bitmap.close();if(c)c.width=c.height=1;}}
self.onmessage=async({data})=>{if(busy)return;busy=true;try{if(data.type==='prepare')await prepare(data.files);else if(data.type==='read')await read(data.file,data.rotation);else throw Error('Unknown request.');}catch{self.postMessage({type:'error',text:ready?visionReadFailure(readPhase):'Local vision preparation failed at '+phase+'. Check the runtime, model files and device memory.'});}finally{busy=false;}};
