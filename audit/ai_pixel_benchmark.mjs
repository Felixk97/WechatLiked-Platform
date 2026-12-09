import {performance} from 'node:perf_hooks';import {rgbaPixels} from '../public/image-local/worker-pixels.mjs';
const w=1024,h=1024,runs=50,data=new Uint8ClampedArray(w*h*4);data.fill(123);
function legacy(d){const out=new Uint8ClampedArray(d.length);for(let i=0;i<d.length;i+=4){out[i]=d[i];out[i+1]=d[i+1];out[i+2]=d[i+2];out[i+3]=d[i+3];}return out;}
function benchmark(fn){for(let i=0;i<5;i++)fn(data);const samples=[];let guard=0;for(let i=0;i<runs;i++){const start=performance.now();const result=fn(data);guard+=result[i];samples.push(performance.now()-start)}samples.sort((a,b)=>a-b);return {medianMs:samples[Math.floor(runs/2)],guard};}
console.log(JSON.stringify({scope:'Synthetic owned RGBA buffer processing only, not AI inference',width:w,height:h,runs,baseline:benchmark(legacy),v62:benchmark(d=>rgbaPixels(d,w,h,4)),bytesAvoidedPerImage:data.byteLength},null,2));
