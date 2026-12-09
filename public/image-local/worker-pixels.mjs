// Convert Transformers RawImage pixels without DOM canvas APIs inside the worker.
export function rgbaPixels(data,w,h,channels){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>16e6||![1,2,3,4].includes(channels)||data?.length!==w*h*channels)throw Error('Unexpected AI image format');
 if(channels===4&&data instanceof Uint8ClampedArray&&data.byteOffset===0&&data.byteLength===data.buffer.byteLength)return data;
 if(channels===4&&(data instanceof Uint8Array||data instanceof Uint8ClampedArray))return new Uint8ClampedArray(data);
 const d=new Uint8ClampedArray(w*h*4);
 // Dispatch once, preserving clamped-array conversion for non-byte input.
 switch(channels){
 case 1: for(let i=0,j=0;i<d.length;i+=4,j++){const v=data[j];d[i]=v;d[i+1]=v;d[i+2]=v;d[i+3]=255;}break;
 case 2: for(let i=0,j=0;i<d.length;i+=4,j+=2){const v=data[j];d[i]=v;d[i+1]=v;d[i+2]=v;d[i+3]=data[j+1];}break;
 case 3: for(let i=0,j=0;i<d.length;i+=4,j+=3){d[i]=data[j];d[i+1]=data[j+1];d[i+2]=data[j+2];d[i+3]=255;}break;
 case 4: for(let i=0;i<d.length;i++)d[i]=data[i];break;
 }return d;
}

// Read the model's planar output once and retain the source alpha channel.
export function restoredRGBA(img,planes,w,h){
 const iw=img.width,ih=img.height,n=w*h;if(!Number.isInteger(iw)||!Number.isInteger(ih)||iw<1||ih<1||!Number.isInteger(w)||!Number.isInteger(h)||w<iw||h<ih||w*h>16e6||img.data?.length!==iw*ih*4||planes?.length!==n*3)throw Error('Unexpected restoration output dimensions.');
 const out=new Uint8ClampedArray(iw*ih*4),byte=v=>Math.round(Math.max(0,Math.min(1,v))*255);
 for(let y=0;y<ih;y++){let j=y*w,k=y*iw*4;for(let x=0;x<iw;x++,j++,k+=4){out[k]=byte(planes[j]);out[k+1]=byte(planes[n+j]);out[k+2]=byte(planes[2*n+j]);out[k+3]=img.data[k+3];}}return out;
}

// Normalize each real pixel once; extend the edge in planar storage for model padding.
export function restorationInput(img,w,h){
 const iw=img.width,ih=img.height,n=w*h,src=img.data;
 if(![iw,ih,w,h].every(Number.isSafeInteger)||iw<1||ih<1||w<iw||h<ih||n>16e6||src?.length!==iw*ih*4)throw Error('Unexpected restoration input dimensions.');
 const data=new Float32Array(n*3);
 for(let y=0;y<ih;y++){const start=y*w;let i=y*iw*4,j=start;for(let x=0;x<iw;x++,i+=4,j++){data[j]=src[i]/255;data[n+j]=src[i+1]/255;data[2*n+j]=src[i+2]/255;}
 if(w>iw)for(let k=0;k<3;k++){const offset=k*n;data.fill(data[offset+j-1],offset+j,offset+start+w);}}
 for(let k=0;k<3;k++){const offset=k*n,last=offset+(ih-1)*w;for(let y=ih;y<h;y++)data.copyWithin(offset+y*w,last,last+w);}
 return data;
}

// Release temporary tensor outputs once, even when aliases appear in a result.
// Do not traverse typed pixel storage or arbitrary model objects.
export function disposeInferenceTensors(...groups){
 const seen=new Set();
 function visit(v){if(!v||typeof v!=='object'||ArrayBuffer.isView(v)||v instanceof ArrayBuffer||seen.has(v))return;seen.add(v);if(typeof v.dispose==='function'){try{v.dispose();}catch{}return;}if(Array.isArray(v)||Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)for(const x of Object.values(v))visit(x);}
 for(const group of groups)visit(group);
}
