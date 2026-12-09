// Bounds inference and export separately; upsampling a mask cannot recover lost detail.
export function fitImage(w,h,maxSide,maxPixels=Infinity){
 if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||maxSide<1||maxPixels<1)throw Error('Invalid dimensions');
 const s=Math.min(1,maxSide/Math.max(w,h),Math.sqrt(maxPixels/(w*h)));
 return [Math.max(1,Math.floor(w*s)),Math.max(1,Math.floor(h*s))];
}
export function alphaMask(rgba){const a=new Uint8ClampedArray(rgba.length/4);for(let i=0;i<a.length;i++)a[i]=rgba[i*4+3];return a;}
export function toneMask(mask,sensitivity=50){const exponent=2**((sensitivity-50)/25);return Uint8ClampedArray.from(mask,v=>255*(v/255)**exponent);}
export function paintMask(mask,w,h,x,y,r,restore,softness){
 const inner=r*(1-softness),target=restore?255:0;
 for(let j=Math.max(0,Math.floor(y-r));j<Math.min(h,Math.ceil(y+r+1));j++)for(let i=Math.max(0,Math.floor(x-r));i<Math.min(w,Math.ceil(x+r+1));i++){
  const d=Math.hypot(i-x,j-y);if(d>r)continue;const a=d<=inner?1:Math.max(0,(r-d)/Math.max(.001,r-inner));const k=j*w+i;mask[k]=mask[k]+(target-mask[k])*a;
 }
}
export function featherMask(mask,w,h,r){r=Math.max(0,Math.min(4,Math.round(r)));if(!r)return mask;const temp=new Uint8ClampedArray(mask.length),out=new Uint8ClampedArray(mask.length),n=2*r+1;
 for(let y=0;y<h;y++){let sum=0;for(let k=-r;k<=r;k++)sum+=mask[y*w+Math.max(0,Math.min(w-1,k))];for(let x=0;x<w;x++){temp[y*w+x]=sum/n;sum+=mask[y*w+Math.min(w-1,x+r+1)]-mask[y*w+Math.max(0,x-r)];}}
 for(let x=0;x<w;x++){let sum=0;for(let k=-r;k<=r;k++)sum+=temp[Math.max(0,Math.min(h-1,k))*w+x];for(let y=0;y<h;y++){out[y*w+x]=sum/n;sum+=temp[Math.min(h-1,y+r+1)*w+x]-temp[Math.max(0,y-r)*w+x];}}return out;
}

// Conservative 1-pixel grayscale morphology, preserving soft alpha levels.
export function adjustMaskEdge(mask,w,h,expand){
 if(!(mask instanceof Uint8ClampedArray)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h!==mask.length||w*h>16e6)throw Error('Invalid mask dimensions');
 const result=new Uint8ClampedArray(mask.length),combine=expand?Math.max:Math.min;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=y*w+x,v=mask[i];if(x>0)v=combine(v,mask[i-1]);if(x+1<w)v=combine(v,mask[i+1]);if(y>0)v=combine(v,mask[i-w]);if(y+1<h)v=combine(v,mask[i+w]);result[i]=v;}
 return result;
}

// History captures the complete editable mask state, not only alpha pixels.
export function captureMaskState(item){return {mask:item.mask.slice(),sensitivity:item.sensitivity,feather:item.feather};}
export function restoreMaskState(item,state){item.mask=state.mask.slice();item.sensitivity=state.sensitivity;item.feather=state.feather;}

// Repair only isolated low-alpha pixels completely surrounded by opaque neighbours.
export function repairIsolatedMaskHoles(mask,w,h){
 if(!(mask instanceof Uint8ClampedArray)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h!==mask.length||w*h>16e6)throw Error('Invalid mask dimensions');
 const next=mask.slice();let count=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(mask[i]>64)continue;let min=255;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(dx||dy)min=Math.min(min,mask[i+dy*w+dx]);if(min>=224){next[i]=min;count++;}}return {mask:next,count};
}

// Remove only isolated high-alpha pixels completely surrounded by low-alpha pixels.
export function removeIsolatedMaskSpecks(mask,w,h){
 if(!(mask instanceof Uint8ClampedArray)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h!==mask.length||w*h>16e6)throw Error('Invalid mask dimensions');
 const next=mask.slice();let count=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(mask[i]<224)continue;let max=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(dx||dy)max=Math.max(max,mask[i+dy*w+dx]);if(max<=31){next[i]=max;count++;}}return {mask:next,count};
}

// Render the effective mask in opaque grayscale, leaving editable alpha untouched.
export function grayscaleMaskRGBA(mask){
 if(!(mask instanceof Uint8ClampedArray)||mask.length>16e6)throw Error('Invalid mask');
 const out=new Uint8ClampedArray(mask.length*4);for(let i=0;i<mask.length;i++){out[i*4]=out[i*4+1]=out[i*4+2]=mask[i];out[i*4+3]=255;}return out;
}

// Inspection only: tint removed areas of the source red, preserving source transparency.
export function removalOverlayRGBA(source,mask){
 if(!(source instanceof Uint8ClampedArray)||!(mask instanceof Uint8ClampedArray)||source.length!==mask.length*4||mask.length>16e6)throw Error('Invalid overlay pixels');
 const out=source.slice();
 for(let i=0;i<mask.length;i++){
  const p=i*4;if(!source[p+3])continue;
  const t=.65*(1-mask[i]/255);
  out[p]=source[p]*(1-t)+255*t;
  out[p+1]=source[p+1]*(1-t)+32*t;
  out[p+2]=source[p+2]*(1-t)+32*t;
 }
 return out;
}

// Smooth small variations in soft transition pixels without eroding opaque or transparent areas.
export function smoothTransitionMask(mask,w,h){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>16e6||!(mask instanceof Uint8ClampedArray)||mask.length!==w*h)throw Error('Invalid mask.');
 const next=mask.slice();let count=0;
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x,v=mask[i];if(v<16||v>239)continue;let sum=v*4,weight=4;for(const j of [i-1,i+1,i-w,i+w])if(Math.abs(mask[j]-v)<=48&&mask[j]>=16&&mask[j]<=239){sum+=mask[j];weight++;}const nv=Math.round(sum/weight);if(nv!==v){next[i]=nv;count++;}}
 return {mask:next,count};
}
