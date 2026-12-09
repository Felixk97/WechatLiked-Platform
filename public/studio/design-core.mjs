export const MAX_PIXELS=16_000_000;
export function dimensions(w,h){w=Number(w);h=Number(h);if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>8192||h>8192||w*h>MAX_PIXELS)throw Error('Canvas limit: 8192 px per side and 16 megapixels total.');return [w,h]}
export function cutColor(data,rgb,tolerance,edgeOnly=true){const {width:w,height:h,data:p}=data;const t=Math.max(0,Math.min(255,Number(tolerance)||0));const matches=i=>p[i*4+3]===0||Math.abs(p[i*4]-rgb[0])<=t&&Math.abs(p[i*4+1]-rgb[1])<=t&&Math.abs(p[i*4+2]-rgb[2])<=t;if(!edgeOnly){for(let i=0;i<w*h;i++)if(matches(i))p[i*4+3]=0;return data;}const seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0;const push=i=>{if(!seen[i]){seen[i]=1;if(matches(i))queue[tail++]=i;}};for(let x=0;x<w;x++){push(x);push((h-1)*w+x)}for(let y=0;y<h;y++){push(y*w);push(y*w+w-1)}while(head<tail){const i=queue[head++];p[i*4+3]=0;const x=i%w;if(x)push(i-1);if(x<w-1)push(i+1);if(i>=w)push(i-w);if(i<w*(h-1))push(i+w);}return data}
export function cropBounds(x,y,w,h,iw,ih){const left=Math.max(0,Math.floor(x)),top=Math.max(0,Math.floor(y)),right=Math.min(iw,Math.ceil(x+w)),bottom=Math.min(ih,Math.ceil(y+h));if(![left,top,right,bottom].every(Number.isFinite)||right<=left||bottom<=top)throw Error('Select a nonempty area inside the image.');return [left,top,right-left,bottom-top]}
export function hitLayer(l,x,y){const a=-(l.rotation||0)*Math.PI/180,dx=x-l.x-l.w/2,dy=y-l.y-l.h/2,u=dx*Math.cos(a)-dy*Math.sin(a),v=dx*Math.sin(a)+dy*Math.cos(a);if(l.kind==='ellipse'||(l.kind==='image'&&l.mask==='ellipse'))return l.w>0&&l.h>0&&(2*u/l.w)**2+(2*v/l.h)**2<=1;return Math.abs(u)<=l.w/2&&Math.abs(v)<=l.h/2;}
// Transform a local corner to canvas coordinates, then resize around the fixed opposite corner.
export function resizeHandle(l){const a=(l.rotation||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return {x:l.x+l.w/2+c*l.w/2-s*l.h/2,y:l.y+l.h/2+s*l.w/2+c*l.h/2};}
export function resizeRotatedLayer(l,dx,dy,proportional=false){
 if(![l.x,l.y,l.w,l.h,l.rotation,dx,dy].every(Number.isFinite)||l.w<1||l.h<1||l.w>8192||l.h>8192)throw Error('Invalid resize geometry.');
 const a=l.rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),u=c*dx+s*dy,v=-s*dx+c*dy,clamp=n=>Math.max(1,Math.min(8192,Math.round(n)));
 const [w,h]=proportional?proportionalSize(l.w,l.h,u,v):[clamp(l.w+u),clamp(l.h+v)];
 const dw=w-l.w,dh=h-l.h,x=l.x+(c*dw-s*dh-dw)/2,y=l.y+(s*dw+c*dh-dh)/2;
 if(Math.abs(x)>8192||Math.abs(y)>8192)return {x:l.x,y:l.y,w:l.w,h:l.h};
 return {x,y,w,h};
}

// Align visual bounding-box edges and centres, including rotated objects.
export function snapPositionWithGuides(l,W,H,layers,tolerance=8){
 const box=o=>{const a=(o.rotation||0)*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),w=c*o.w+s*o.h,h=s*o.w+c*o.h;return {x:o.x+(o.w-w)/2,y:o.y+(o.h-h)/2,w,h};};
 const xs=[0,W/2,W],ys=[0,H/2,H];
 for(const o of layers)if(o.id!==l.id&&!o.hidden){const b=box(o);xs.push(b.x,b.x+b.w/2,b.x+b.w);ys.push(b.y,b.y+b.h/2,b.y+b.h);}
 const snap=(origin,size,targets)=>{let delta=0,best=Infinity,guide=null;for(const target of targets)for(const edge of [origin,origin+size/2,origin+size]){const d=target-edge;if(Math.abs(d)<=tolerance&&Math.abs(d)<best){delta=d;best=Math.abs(d);guide=target;}}return {delta,guide};};
 const b=box(l),sx=snap(b.x,b.w,xs),sy=snap(b.y,b.h,ys);const x=l.x+sx.delta,y=l.y+sy.delta;
 return {x:Math.abs(x)<=8192?x:l.x,y:Math.abs(y)<=8192?y:l.y,guideX:Math.abs(x)<=8192?sx.guide:null,guideY:Math.abs(y)<=8192?sy.guide:null};
}
export function snapPosition(l,W,H,layers,tolerance=8){const {x,y}=snapPositionWithGuides(l,W,H,layers,tolerance);return {x,y};}
// Lay glyphs along a circular arc. Curve is the total sweep, in degrees.
export function curveGlyphs(widths,degrees,w,h,fontSize){
 const total=widths.reduce((s,x)=>s+x,0);if(!total)return widths.map(()=>({x:w/2,y:h/2,angle:0}));
 const sweep=degrees*Math.PI/180,sign=Math.sign(sweep),radius=total/Math.max(0.0001,Math.abs(sweep));let offset=-total/2;
 return widths.map(g=>{const t=(offset+g/2)/radius;offset+=g;return {x:w/2+radius*Math.sin(t),y:h/2+sign*radius*(1-Math.cos(t)),angle:sign*t}});
}
// PDF.js decoded image formats: 1-bit grayscale, 24-bit RGB, 32-bit RGBA.
export function rgbaImage(im){const [w,h]=dimensions(im.width,im.height),n=w*h,d=im.data;if(!d)throw Error('Image has no supported decoded pixels.');const out=new Uint8ClampedArray(n*4);if(im.kind===3&&d.length===n*4){out.set(d);return out}if(im.kind===2&&d.length===n*3){for(let i=0;i<n;i++){out.set(d.subarray(i*3,i*3+3),i*4);out[i*4+3]=255}return out}if(im.kind===1&&d.length===Math.ceil(w/8)*h){const stride=Math.ceil(w/8);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,v=(d[y*stride+(x>>3)]&(128>>(x&7)))?255:0;out[i]=out[i+1]=out[i+2]=v;out[i+3]=255}return out}throw Error('Unsupported decoded PDF image format.');}
// Hybrid SVG: preserve geometric shapes as vectors, rasterize text/image layers.
// Only locally generated PNG data URLs are accepted; no linked external resources.
export function svgDocument(p,render){const [w,h]=dimensions(p.W,p.H),color=x=>/^#[\da-f]{6}$/i.test(x)?x:'#000000',number=x=>{if(!Number.isFinite(x))throw Error('Invalid SVG geometry');return x};let out=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="hidden">`;if(!p.transparent)out+=`<rect width="${w}" height="${h}" fill="${color(p.bg)}"/>`;let gradientId=0;for(const l of p.layers){if(l.hidden)continue;const x=number(l.x),y=number(l.y),a=number(l.w),b=number(l.h),rotation=number(l.rotation),opacity=Math.max(0,Math.min(1,number(l.opacity)/100));out+=`<g transform="translate(${x+a/2} ${y+b/2}) rotate(${rotation}) translate(${-a/2} ${-b/2})" opacity="${opacity}">`;let fill=color(l.color);if(l.gradient&&['rect','ellipse'].includes(l.kind)){const gid='g'+(++gradientId);out+=`<defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${a}" y2="${b}"><stop offset="0%" stop-color="${fill}"/><stop offset="100%" stop-color="${color(l.gradientColor)}"/></linearGradient></defs>`;fill=`url(#${gid})`}if(l.kind==='rect')out+=`<rect width="${a}" height="${b}" fill="${fill}"/>`;else if(l.kind==='ellipse')out+=`<ellipse cx="${a/2}" cy="${b/2}" rx="${a/2}" ry="${b/2}" fill="${fill}"/>`;else{const data=render(l);if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data))throw Error('Invalid embedded PNG');out+=`<image width="${a}" height="${b}" preserveAspectRatio="none" href="${data}"/>`}out+='</g>';}return out+'</svg>'}

// Local, deterministic colour-connected selection; not an AI segmentation model.
export function wandMask(im,x,y,tolerance=30){const [w,h]=dimensions(im.width,im.height),p=im.data;const sx=Math.max(0,Math.min(w-1,Math.floor(x))),sy=Math.max(0,Math.min(h-1,Math.floor(y)));if(!Number.isFinite(sx+sy)||p.length!==w*h*4)throw Error('Invalid selection');const start=sy*w+sx,base=p.slice(start*4,start*4+4),t=Math.max(0,Math.min(255,Number(tolerance)||0));const mask=new Uint8Array(w*h),q=new Int32Array(w*h);let tail=0,head=0;function visit(i){if(mask[i])return;const j=i*4;mask[i]=2;if(Math.max(Math.abs(p[j]-base[0]),Math.abs(p[j+1]-base[1]),Math.abs(p[j+2]-base[2]),Math.abs(p[j+3]-base[3]))<=t){mask[i]=1;q[tail++]=i}}visit(start);while(head<tail){const i=q[head++],x=i%w;if(x)visit(i-1);if(x<w-1)visit(i+1);if(i>=w)visit(i-w);if(i<w*(h-1))visit(i+w)}for(let i=0;i<mask.length;i++)mask[i]=mask[i]===1?255:0;return mask}
// Alpha mask feathering inward only. Does not reveal pixels outside the selection.
export function applyMask(im,mask,feather=0){const [w,h]=dimensions(im.width,im.height),p=im.data;if(mask.length!==w*h||p.length!==w*h*4)throw Error('Invalid mask');const r=Math.max(0,Math.min(12,Math.round(feather)||0));let blur=mask;if(r){const temp=new Float32Array(w*h);blur=new Uint8Array(w*h);const span=2*r+1;for(let y=0;y<h;y++){let sum=0;for(let x=-r;x<=r;x++)if(x>=0&&x<w)sum+=mask[y*w+x];for(let x=0;x<w;x++){temp[y*w+x]=sum/span;if(x-r>=0)sum-=mask[y*w+x-r];if(x+r+1<w)sum+=mask[y*w+x+r+1]}}for(let x=0;x<w;x++){let sum=0;for(let y=-r;y<=r;y++)if(y>=0&&y<h)sum+=temp[y*w+x];for(let y=0;y<h;y++){const i=y*w+x;blur[i]=Math.round(sum/span);if(y-r>=0)sum-=temp[(y-r)*w+x];if(y+r+1<h)sum+=temp[(y+r+1)*w+x]}}}for(let i=0;i<mask.length;i++)p[i*4+3]=Math.round(p[i*4+3]*Math.min(mask[i],blur[i])/255);return im}
// Non-generative expansion: reflect existing pixels across edges.
export function mirrorExpand(im,padding){const [w,h]=dimensions(im.width,im.height),pad=Number(padding);if(!Number.isInteger(pad)||pad<1||pad>2048)throw Error('Padding must be 1–2048 px.');const [W,H]=dimensions(w+2*pad,h+2*pad),out=new Uint8ClampedArray(W*H*4),reflect=(x,n)=>{const p=((x%(2*n))+2*n)%(2*n);return p<n?p:2*n-1-p};for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=(reflect(y-pad,h)*w+reflect(x-pad,w))*4,b=(y*W+x)*4;out[b]=im.data[a];out[b+1]=im.data[a+1];out[b+2]=im.data[a+2];out[b+3]=im.data[a+3]}return {width:W,height:H,data:out}}
// Mild, non-AI denoise/sharpen, preserving transparency and ignoring transparent neighbours.
export function restorePixels(im,denoise=30,sharpen=20){const [w,h]=dimensions(im.width,im.height),src=im.data;if(!(src instanceof Uint8ClampedArray)||src.length!==w*h*4)throw Error('Invalid restoration pixels.');const out=new Uint8ClampedArray(src),d=Math.max(0,Math.min(100,Number(denoise)||0))/100,s=Math.max(0,Math.min(100,Number(sharpen)||0))/100;if(!d&&!s)return {width:w,height:h,data:out};for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(!src[i+3])continue;let a=0,b=0,c=0,count=0;for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++){const j=(yy*w+xx)*4,k=src[j+3]/255;a+=src[j]*k;b+=src[j+1]*k;c+=src[j+2]*k;count+=k}if(!count)continue;out[i]=src[i]*(1-d)+a/count*d+(src[i]-a/count)*s;out[i+1]=src[i+1]*(1-d)+b/count*d+(src[i+1]-b/count)*s;out[i+2]=src[i+2]*(1-d)+c/count*d+(src[i+2]-c/count)*s;}return {width:w,height:h,data:out}}

// Four-point perspective rectification. Points must be TL, TR, BR, BL.
export function rectifyDocument(im,points,maxSide=1600){const [w,h]=dimensions(im.width,im.height);if(!ArrayBuffer.isView(im.data)||im.data.BYTES_PER_ELEMENT!==1||im.data.length!==w*h*4||!Number.isFinite(maxSide)||maxSide<2||maxSide>8192)throw Error('Invalid perspective source or output size.');if(!Array.isArray(points)||points.length!==4||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<0||p[0]>w-1||p[1]<0||p[1]>h-1))throw Error('Choose four corners inside the page.');const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(points.some((p,i)=>cross(p,points[(i+1)%4],points[(i+2)%4])<=.01))throw Error('Select corners clockwise: top-left, top-right, bottom-right, bottom-left.');const [a,b,c,d]=points,dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]),ww=Math.max(dist(a,b),dist(d,c))+1,hh=Math.max(dist(a,d),dist(b,c))+1;if(ww<2||hh<2)throw Error('Selected area too small.');const scale=Math.min(1,maxSide/Math.max(ww,hh)),W=Math.max(2,Math.round(ww*scale)),H=Math.max(2,Math.round(hh*scale));dimensions(W,H);const dx1=b[0]-c[0],dx2=d[0]-c[0],dx3=a[0]-b[0]+c[0]-d[0],dy1=b[1]-c[1],dy2=d[1]-c[1],dy3=a[1]-b[1]+c[1]-d[1],det=dx1*dy2-dx2*dy1;if(Math.abs(det)<1e-8)throw Error('Invalid corner geometry.');const g=(dx3*dy2-dx2*dy3)/det,k=(dx1*dy3-dx3*dy1)/det,A=b[0]-a[0]+g*b[0],B=d[0]-a[0]+k*d[0],D=b[1]-a[1]+g*b[1],E=d[1]-a[1]+k*d[1],out=new Uint8ClampedArray(W*H*4),p=im.data;for(let y=0;y<H;y++)for(let x=0;x<W;x++){const u=x/(W-1),v=y/(H-1),z=g*u+k*v+1;if(Math.abs(z)<1e-9)throw Error('Invalid perspective.');const xx=Math.max(0,Math.min(w-1,(A*u+B*v+a[0])/z)),yy=Math.max(0,Math.min(h-1,(D*u+E*v+a[1])/z)),x0=Math.floor(xx),y0=Math.floor(yy),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1),fx=xx-x0,fy=yy-y0,ii=(y*W+x)*4;for(let ch=0;ch<4;ch++)out[ii+ch]=(p[(y0*w+x0)*4+ch]*(1-fx)+p[(y0*w+x1)*4+ch]*fx)*(1-fy)+(p[(y1*w+x0)*4+ch]*(1-fx)+p[(y1*w+x1)*4+ch]*fx)*fy}return {width:W,height:H,data:out}}

// Estimate a bright-paper quadrilateral; fail closed when contrast/geometry is weak.
export function paperCorners(im){const [w,h]=dimensions(im.width,im.height),d=im.data;let border=0,bn=0,inside=0,nn=0;const lum=(x,y)=>{const i=(y*w+x)*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const step=Math.max(1,Math.floor(Math.max(w,h)/500));for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){const v=lum(x,y);if(x<w*.06||y<h*.06||x>w*.94||y>h*.94){border+=v;bn++}else{inside+=v;nn++}}if(!bn||!nn||inside/nn-border/bn<25)return null;const t=Math.max(125,border/bn+35),best=[Infinity,-Infinity,-Infinity,Infinity],points=[null,null,null,null];let hits=0,total=0;for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){total++;if(lum(x,y)<t)continue;hits++;const scores=[x+y,x-y,x+y,x-y];for(let i=0;i<4;i++){if((i===0||i===3)?scores[i]<best[i]:scores[i]>best[i]){best[i]=scores[i];points[i]=[x,y]}}}if(hits<total*.18||hits>total*.95||points.some(p=>!p))return null;const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(points.some((p,i)=>cross(p,points[(i+1)%4],points[(i+2)%4])<w*h*.05))return null;return points;}
// Local contrast normalization using tiled bright-background estimates (not OCR).
export function normalizePaper(im,strength=80){const [w,h]=dimensions(im.width,im.height),a=im.data,out=new Uint8ClampedArray(a),tile=64,nx=Math.ceil(w/tile),ny=Math.ceil(h/tile),grid=new Float64Array(nx*ny);const mix=Math.max(0,Math.min(100,Number(strength)||0))/100;for(let ty=0;ty<ny;ty++)for(let tx=0;tx<nx;tx++){const hist=new Uint32Array(256);let n=0;for(let y=ty*tile;y<Math.min(h,(ty+1)*tile);y+=2)for(let x=tx*tile;x<Math.min(w,(tx+1)*tile);x+=2){const i=(y*w+x)*4;hist[Math.round(.299*a[i]+.587*a[i+1]+.114*a[i+2])]++;n++}let acc=0,k=255;for(;k>0;k--){acc+=hist[k];if(acc>=n*.15)break}grid[ty*nx+tx]=Math.max(60,k)}const columns=new Uint16Array(w),weights=new Float64Array(w);for(let x=0;x<w;x++){const gx=Math.max(0,Math.min(nx-1,x/tile-.5));columns[x]=Math.floor(gx);weights[x]=gx-columns[x];}for(let y=0;y<h;y++){const gy=Math.max(0,Math.min(ny-1,y/tile-.5)),yy=Math.floor(gy),v=gy-yy,upper=yy*nx,lower=Math.min(ny-1,yy+1)*nx;for(let x=0;x<w;x++){const xx=columns[x],u=weights[x],right=Math.min(nx-1,xx+1),g=(grid[upper+xx]*(1-u)+grid[upper+right]*u)*(1-v)+(grid[lower+xx]*(1-u)+grid[lower+right]*u)*v,f=1+mix*(Math.min(3,245/g)-1),i=(y*w+x)*4;for(let c=0;c<3;c++)out[i+c]=a[i+c]*f;}}return {width:w,height:h,data:out};}

// Move a selected visible unlocked layer or its complete group as one unit.
export function alignSelection(layers,id,W,H,mode){
 dimensions(W,H);const active=layers.find(l=>l.id===id);if(!active)throw Error('Select a layer first.');const group=active.group?layers.filter(l=>l.group===active.group):[active];if(group.some(l=>l.hidden||l.locked))throw Error('Show and unlock all selected group layers first.');
 const boxes=group.map(l=>{if(![l.x,l.y,l.w,l.h,l.rotation].every(Number.isFinite)||l.w<=0||l.h<=0)throw Error('Invalid layer geometry.');const a=l.rotation*Math.PI/180,hw=(Math.abs(Math.cos(a))*l.w+Math.abs(Math.sin(a))*l.h)/2,hh=(Math.abs(Math.sin(a))*l.w+Math.abs(Math.cos(a))*l.h)/2;return [l.x+l.w/2-hw,l.y+l.h/2-hh,l.x+l.w/2+hw,l.y+l.h/2+hh]});
 const left=Math.min(...boxes.map(b=>b[0])),top=Math.min(...boxes.map(b=>b[1])),right=Math.max(...boxes.map(b=>b[2])),bottom=Math.max(...boxes.map(b=>b[3]));let dx=0,dy=0;
 switch(mode){case 'left':dx=-left;break;case 'center':dx=(W-left-right)/2;break;case 'right':dx=W-right;break;case 'top':dy=-top;break;case 'middle':dy=(H-top-bottom)/2;break;case 'bottom':dy=H-bottom;break;default:throw Error('Invalid alignment');}
 const ids=new Set(group.map(l=>l.id));return layers.map(l=>{if(!ids.has(l.id))return l;const x=l.x+dx,y=l.y+dy;if(Math.abs(x)>8192||Math.abs(y)>8192)throw Error('Alignment exceeds supported coordinate limits.');return {...l,x,y};});
}

// Equal gaps inside the existing group extent; never move unrelated or protected layers.
export function distributeGroup(layers,id,axis){
 if(!['x','y'].includes(axis))throw Error('Invalid distribution axis.');const active=layers.find(l=>l.id===id);if(!active?.group)throw Error('Select a named group of at least three layers.');
 const group=layers.filter(l=>l.group===active.group);if(group.length<3||group.some(l=>l.hidden||l.locked))throw Error('Show and unlock at least three layers in the group.');
 const bounds=group.map(l=>{if(![l.x,l.y,l.w,l.h,l.rotation].every(Number.isFinite)||l.w<=0||l.h<=0)throw Error('Invalid layer geometry.');const a=l.rotation*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),extent=axis==='x'?c*l.w+s*l.h:s*l.w+c*l.h,center=axis==='x'?l.x+l.w/2:l.y+l.h/2;return {l,start:center-extent/2,extent};}).sort((a,b)=>a.start-b.start);
 const start=bounds[0].start,end=Math.max(...bounds.map(b=>b.start+b.extent)),gap=(end-start-bounds.reduce((n,b)=>n+b.extent,0))/(bounds.length-1);if(gap<-1e-8)throw Error('Group overlaps: expand the overall span before distributing.');let cursor=start;const positions=new Map();for(const b of bounds){const pos=b.l[axis]+cursor-b.start;if(Math.abs(pos)>8192)throw Error('Distribution exceeds coordinate limits.');positions.set(b.l.id,pos);cursor+=b.extent+Math.max(0,gap);}return layers.map(l=>positions.has(l.id)?{...l,[axis]:positions.get(l.id)}:l);
}

export function groupSelectedLayers(layers,ids,group){
 if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length||typeof group!=='string'||!group.trim()||group.length>40)throw Error('Select at least two layers and enter a group name.');
 const chosen=layers.filter(l=>ids.includes(l.id));if(chosen.length!==ids.length||chosen.some(l=>l.hidden||l.locked||l.group))throw Error('Only visible, unlocked, ungrouped layers may be grouped.');
 if(layers.some(l=>l.group===group))throw Error('Group name already exists.');return layers.map(l=>ids.includes(l.id)?{...l,group}:l);
}
export function ungroupSelectedLayers(layers,id){const active=layers.find(l=>l.id===id);if(!active?.group)throw Error('Select a group member.');const group=active.group;if(layers.some(l=>l.group===group&&(l.hidden||l.locked)))throw Error('Show and unlock all group members first.');return layers.map(l=>l.group===group?{...l,group:''}:l);}

// Move a whole visible/unlocked group together, never partially move a locked group.
export function nudgeSelection(layers,id,dx,dy){
 const active=layers.find(l=>l.id===id);if(!active)throw Error('Select a layer first.');
 if(!Number.isInteger(dx)||!Number.isInteger(dy)||Math.abs(dx)>100||Math.abs(dy)>100)throw Error('Invalid movement.');
 const group=active.group?layers.filter(l=>l.group===active.group):[active];
 if(group.some(l=>l.hidden||l.locked))throw Error('Show and unlock all selected group layers first.');
 if(group.some(l=>!Number.isFinite(l.x)||!Number.isFinite(l.y)||Math.abs(l.x+dx)>8192||Math.abs(l.y+dy)>8192))throw Error('Movement exceeds canvas coordinate limits.');
 const ids=new Set(group.map(l=>l.id));return layers.map(l=>ids.has(l.id)?{...l,x:l.x+dx,y:l.y+dy}:l);
}

// Proportional resize using the dominant relative pointer displacement; retain aspect ratio.
export function proportionalSize(w,h,dx,dy){
 if(![w,h,dx,dy].every(Number.isFinite)||w<1||h<1||w>8192||h>8192)throw Error('Invalid resize geometry.');
 const relative=Math.abs(dx/w)>=Math.abs(dy/h)?dx/w:dy/h;
 const scale=Math.max(1/Math.min(w,h),Math.min(8192/Math.max(w,h),1+relative));
 return [w*scale,h*scale];
}

// Rotation drag uses the initial pointer angle, preserving the initial object angle.
export function dragRotation(initial,start,current,snap=false){
 if(![initial,start,current].every(Number.isFinite))throw Error('Invalid rotation geometry');
 const angle=initial+(current-start)*180/Math.PI;
 const rounded=snap?Math.round(angle/15)*15:Math.round(angle);
 return ((rounded+180)%360+360)%360-180;
}

// Rotate the entire visible unlocked group about its visual bounding-box centre.
export function rotateGroup(layers,id,degrees){
 const active=layers.find(l=>l.id===id);if(!active?.group)throw Error('Select a group member.');
 if(!Number.isFinite(degrees)||Math.abs(degrees)>360||degrees===0)throw Error('Choose a nonzero rotation from -360 to 360 degrees.');
 const group=layers.filter(l=>l.group===active.group);if(group.length<2||group.some(l=>l.hidden||l.locked))throw Error('Show and unlock all group members first.');
 const boxes=group.map(l=>{if(![l.x,l.y,l.w,l.h,l.rotation].every(Number.isFinite)||l.w<=0||l.h<=0)throw Error('Invalid layer geometry.');const a=l.rotation*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),x=l.x+l.w/2,y=l.y+l.h/2;return [x-(c*l.w+s*l.h)/2,y-(s*l.w+c*l.h)/2,x+(c*l.w+s*l.h)/2,y+(s*l.w+c*l.h)/2];});
 const cx=(Math.min(...boxes.map(b=>b[0]))+Math.max(...boxes.map(b=>b[2])))/2,cy=(Math.min(...boxes.map(b=>b[1]))+Math.max(...boxes.map(b=>b[3])))/2,a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),norm=v=>((v+180)%360+360)%360-180;
 return layers.map(l=>{if(l.group!==active.group)return l;const dx=l.x+l.w/2-cx,dy=l.y+l.h/2-cy,x=cx+dx*c-dy*s-l.w/2,y=cy+dx*s+dy*c-l.h/2;if(Math.abs(x)>8192||Math.abs(y)>8192)throw Error('Rotation exceeds supported coordinate limits.');return {...l,x,y,rotation:norm(l.rotation+degrees)};});
}

// Align group members to the active member's visual edges or centre, not the canvas.
export function alignGroupMembers(layers,id,mode){
 const active=layers.find(l=>l.id===id);if(!active?.group)throw Error('Select an active group member.');
 const group=layers.filter(l=>l.group===active.group);if(group.length<2||group.some(l=>l.hidden||l.locked))throw Error('Show and unlock all group members first.');
 if(!['left','center','right','top','middle','bottom'].includes(mode))throw Error('Invalid alignment.');
 function anchor(l){if(![l.x,l.y,l.w,l.h,l.rotation].every(Number.isFinite)||l.w<=0||l.h<=0)throw Error('Invalid layer geometry.');const a=l.rotation*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),x=l.x+l.w/2,y=l.y+l.h/2,hw=(c*l.w+s*l.h)/2,hh=(s*l.w+c*l.h)/2;return {left:x-hw,center:x,right:x+hw,top:y-hh,middle:y,bottom:y+hh}[mode];}
 const target=anchor(active),axis=['left','center','right'].includes(mode)?'x':'y';
 return layers.map(l=>{if(l.group!==active.group||l.id===id)return l;const pos=l[axis]+target-anchor(l);if(!Number.isFinite(pos)||Math.abs(pos)>8192)throw Error('Alignment exceeds supported coordinate limits.');return {...l,[axis]:pos};});
}

// Uniformly scale a complete group around its visual centre, preserving angles.
export function scaleGroup(layers,id,percent){
 const active=layers.find(l=>l.id===id);if(!active?.group)throw Error('Select a group member.');
 if(!Number.isFinite(percent)||percent<10||percent>300)throw Error('Choose a scale from 10% to 300%.');
 const group=layers.filter(l=>l.group===active.group);if(group.length<2||group.some(l=>l.hidden||l.locked))throw Error('Show and unlock all group members first.');
 const boxes=group.map(l=>{if(![l.x,l.y,l.w,l.h,l.rotation].every(Number.isFinite)||l.w<=0||l.h<=0)throw Error('Invalid layer geometry.');const a=l.rotation*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),x=l.x+l.w/2,y=l.y+l.h/2;return [x-(c*l.w+s*l.h)/2,y-(s*l.w+c*l.h)/2,x+(c*l.w+s*l.h)/2,y+(s*l.w+c*l.h)/2];});
 const cx=(Math.min(...boxes.map(b=>b[0]))+Math.max(...boxes.map(b=>b[2])))/2,cy=(Math.min(...boxes.map(b=>b[1]))+Math.max(...boxes.map(b=>b[3])))/2,k=percent/100;
 return layers.map(l=>{if(l.group!==active.group)return l;const w=l.w*k,h=l.h*k,x=cx+(l.x-cx)*k,y=cy+(l.y-cy)*k;if(w<1||h<1||w>8192||h>8192||Math.abs(x)>8192||Math.abs(y)>8192)throw Error('Scale exceeds supported geometry limits.');const next={...l,x,y,w,h};if(l.kind==='text'){const fontsize=l.fontsize*k,outline=(l.outline||0)*k,shadow=(l.shadow||0)*k;if(!Number.isFinite(fontsize)||fontsize<6||fontsize>400||outline>20||shadow>40)throw Error('Scale exceeds supported text style limits.');Object.assign(next,{fontsize,outline,shadow});}return next;});
}

// Snap a group as one rotated visual bounding rectangle, never snap its members separately.
export function snapGroupWithGuides(members,W,H,layers,tolerance=8){
 if(!members.length||members.some(o=>o.hidden||o.locked))return {dx:0,dy:0,guideX:null,guideY:null};
 const ids=new Set(members.map(o=>o.id));const boxes=members.map(o=>{const a=(o.rotation||0)*Math.PI/180,w=Math.abs(Math.cos(a))*o.w+Math.abs(Math.sin(a))*o.h,h=Math.abs(Math.sin(a))*o.w+Math.abs(Math.cos(a))*o.h;return {x:o.x+(o.w-w)/2,y:o.y+(o.h-h)/2,w,h};});
 const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y)),w=Math.max(...boxes.map(b=>b.x+b.w))-x,h=Math.max(...boxes.map(b=>b.y+b.h))-y;
 const pos=snapPositionWithGuides({id:Symbol(),x,y,w,h},W,H,layers.filter(o=>!ids.has(o.id)),tolerance);let dx=pos.x-x,dy=pos.y-y;
 if(members.some(o=>Math.abs(o.x+dx)>8192)){dx=0;pos.guideX=null;}if(members.some(o=>Math.abs(o.y+dy)>8192)){dy=0;pos.guideY=null;}return {dx,dy,guideX:pos.guideX,guideY:pos.guideY};
}

// Align/distribute checked independent layers without permanently changing their grouping.
export function arrangeCheckedLayers(layers,ids,mode){
 if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.length<2)throw Error('Check at least two independent layers.');
 const chosen=new Set(ids),members=layers.filter(l=>chosen.has(l.id));
 if(members.length!==ids.length||members.some(l=>l.locked||l.hidden||l.group))throw Error('Check only visible, unlocked, ungrouped layers.');
 const spacing=mode==='gap-x'||mode==='gap-y';if(spacing&&members.length<3)throw Error('Check at least three layers for equal spacing.');
 let marker='__temporary_arrange__';while(layers.some(l=>l.group===marker))marker+='x';
 const staged=layers.map(l=>chosen.has(l.id)?{...l,group:marker}:l);
 const next=spacing?distributeGroup(staged,ids[0],mode.slice(-1)):alignGroupMembers(staged,ids[0],mode);
 return next.map(l=>chosen.has(l.id)?{...l,group:layers.find(x=>x.id===l.id).group}:l);
}

// Fully enclosed rotated bounds; hidden, locked and grouped layers are not independently selectable.
export function marqueeLayerIds(layers,x1,y1,x2,y2){
 if(![x1,y1,x2,y2].every(Number.isFinite))throw Error('Invalid selection rectangle.');
 const left=Math.min(x1,x2),right=Math.max(x1,x2),top=Math.min(y1,y2),bottom=Math.max(y1,y2);
 return layers.filter(l=>{if(l.hidden||l.locked||l.group||![l.x,l.y,l.w,l.h,l.rotation].every(Number.isFinite)||l.w<=0||l.h<=0)return false;const a=l.rotation*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),hw=(c*l.w+s*l.h)/2,hh=(s*l.w+c*l.h)/2,cx=l.x+l.w/2,cy=l.y+l.h/2;return cx-hw>=left-1e-8&&cx+hw<=right+1e-8&&cy-hh>=top-1e-8&&cy+hh<=bottom+1e-8;}).map(l=>l.id);
}

// Transform independent checked layers atomically without leaving a temporary group.
export function transformCheckedLayers(layers,ids,mode,value,dy=0){
 if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length)throw Error('Select at least two independent layers.');
 const chosen=new Set(ids),members=layers.filter(l=>chosen.has(l.id));
 if(members.length!==ids.length||members.some(l=>l.locked||l.hidden||l.group))throw Error('Only visible, unlocked, independent layers may be transformed.');
 if(!['move','scale','rotate'].includes(mode))throw Error('Unknown transform.');
 const marker=Symbol('temporary selection');
 const staged=layers.map(l=>chosen.has(l.id)?{...l,group:marker}:l);
 const next=mode==='move'?nudgeSelection(staged,ids[0],value,dy):mode==='scale'?scaleGroup(staged,ids[0],value):rotateGroup(staged,ids[0],value);
 return next.map(l=>chosen.has(l.id)?{...l,group:members.find(m=>m.id===l.id).group}:l);
}

// Move an entire visible unlocked group as a block, retaining its internal stack order.
export function moveLayerStack(layers,id,front){
 const selected=layers.find(l=>l.id===id);if(!selected||typeof front!=='boolean')throw Error('Select a layer first.');
 const members=selected.group?layers.filter(l=>l.group===selected.group):[selected];
 if(members.some(l=>l.locked||l.hidden))throw Error('Show and unlock every selected group member before changing its order.');
 const chosen=new Set(members),rest=layers.filter(l=>!chosen.has(l));
 const next=front?[...rest,...members]:[...members,...rest];return next.every((l,i)=>l===layers[i])?layers:next;
}

// Duplicate the selected object or its full visible unlocked group with a fresh group identity.
export function duplicateLayerSelection(layers,selected,makeId){
 const l=layers.find(x=>x.id===selected);if(!l)throw Error('Select a layer first.');const members=l.group?layers.filter(x=>x.group===l.group):[l];
 if(members.some(x=>x.locked||x.hidden))throw Error('Show and unlock all selected layers before duplicating.');if(layers.length+members.length>40)throw Error('Maximum 40 layers.');
 let group='';if(l.group){group='Copy '+makeId();while(layers.some(x=>x.group===group))group='Copy '+makeId();}
 const dx=Math.min(20,...members.map(x=>8192-x.x)),dy=Math.min(20,...members.map(x=>8192-x.y));
 const copies=members.map(x=>({...x,id:makeId(),group,name:(x.name+' copy').slice(0,100),x:x.x+dx,y:x.y+dy}));return {layers:[...layers,...copies],selected:copies[members.indexOf(l)].id};
}

// Exchange adjacent contiguous layer blocks without splitting either group.
export function stepLayerStack(layers,id,step){
 const active=layers.find(l=>l.id===id);if(!active||![1,-1].includes(step))throw Error('Select a layer and direction.');
 const block=l=>{const indices=layers.flatMap((x,i)=>(l.group?x.group===l.group:x===l)?[i]:[]);const first=indices[0],last=indices.at(-1);if(last-first+1!==indices.length)throw Error('Group layers are interleaved. Use bring to front or send to back to collect them first.');return {first,last,items:layers.slice(first,last+1)};};
 const a=block(active);if(a.items.some(l=>l.locked||l.hidden))throw Error('Show and unlock all selected group members first.');const i=step===1?a.last+1:a.first-1;if(i<0||i>=layers.length)return layers;const b=block(layers[i]);const left=step===1?a:b,right=step===1?b:a;return [...layers.slice(0,left.first),...right.items,...left.items,...layers.slice(right.last+1)];
}

// Fit an unlocked group proportionally into a canvas with a 5% margin per side.
export function fitGroupToCanvas(layers,id,W,H){
 dimensions(W,H);const active=layers.find(l=>l.id===id);if(!active?.group)throw Error('Select a group member.');
 const bounds=list=>{const group=list.filter(l=>l.group===active.group);if(group.length<2||group.some(l=>l.hidden||l.locked))throw Error('Show and unlock all group members first.');const boxes=group.map(l=>{if(![l.x,l.y,l.w,l.h,l.rotation].every(Number.isFinite)||l.w<=0||l.h<=0)throw Error('Invalid layer geometry.');const a=l.rotation*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),x=l.x+l.w/2,y=l.y+l.h/2;return [x-(c*l.w+s*l.h)/2,y-(s*l.w+c*l.h)/2,x+(c*l.w+s*l.h)/2,y+(s*l.w+c*l.h)/2];});return [Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))];};
 const [x1,y1,x2,y2]=bounds(layers),percent=Math.min(90*W/(x2-x1),90*H/(y2-y1),300);const scaled=scaleGroup(layers,id,percent);const [a,b,c,d]=bounds(scaled),dx=W/2-(a+c)/2,dy=H/2-(b+d)/2;
 return scaled.map(l=>{if(l.group!==active.group)return l;const x=l.x+dx,y=l.y+dy;if(!Number.isFinite(x+y)||Math.abs(x)>8192||Math.abs(y)>8192)throw Error('Fit exceeds coordinate limits.');return {...l,x,y};});
}

// Fit a temporary selection as one unit without changing persistent group membership.
export function fitCheckedToCanvas(layers,ids,W,H){
 if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length)throw Error('Check at least two independent layers.');
 const chosen=new Set(ids),members=layers.filter(l=>chosen.has(l.id));
 if(members.length!==ids.length||members.some(l=>l.hidden||l.locked||l.group))throw Error('Check only visible, unlocked, ungrouped layers.');
 const marker=Symbol('temporary fit selection');
 const staged=layers.map(l=>chosen.has(l.id)?{...l,group:marker}:l);
 const fitted=fitGroupToCanvas(staged,ids[0],W,H);
 const original=new Map(members.map(l=>[l.id,l]));
 return fitted.map(l=>chosen.has(l.id)?{...l,group:original.get(l.id).group}:l);
}

// Find the dominant connected bright component on a bounded downsampled grid.
// Isolated reflections outside the page do not enlarge the proposed quadrilateral.
export function connectedPaperCorners(im){
 const [w,h]=dimensions(im.width,im.height),src=im.data;if(src.length!==w*h*4)return null;
 const scale=Math.min(1,400/Math.max(w,h)),W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale)),n=W*H;
 if(W<12||H<12)return null;const lum=new Uint8Array(n),mask=new Uint8Array(n),queue=new Int32Array(n);let border=0,count=0;
 const ox=x=>Math.min(w-1,Math.round(x*(w-1)/(W-1))),oy=y=>Math.min(h-1,Math.round(y*(h-1)/(H-1)));
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=(oy(y)*w+ox(x))*4,v=src[i+3]<128?0:.299*src[i]+.587*src[i+1]+.114*src[i+2];lum[y*W+x]=v;if(x<W*.05||x>=W*.95||y<H*.05||y>=H*.95){border+=v;count++;}}
 const threshold=Math.max(125,border/count+35);for(let i=0;i<n;i++)mask[i]=lum[i]>=threshold?1:0;
 let best=null,bestSize=0,second=0;
 for(let start=0;start<n;start++){if(!mask[start])continue;let head=0,tail=1;queue[0]=start;mask[start]=0;const scores=[Infinity,-Infinity,-Infinity,Infinity],pts=[null,null,null,null];let edge=false;
  while(head<tail){const k=queue[head++],x=k%W,y=(k/W)|0,values=[x+y,x-y,x+y,x-y];if(x===0||x===W-1||y===0||y===H-1)edge=true;for(let j=0;j<4;j++)if((j===0||j===3)?values[j]<scores[j]:values[j]>scores[j]){scores[j]=values[j];pts[j]=[ox(x),oy(y)];}
   for(const q of [x>0?k-1:-1,x<W-1?k+1:-1,y>0?k-W:-1,y<H-1?k+W:-1])if(q>=0&&mask[q]){mask[q]=0;queue[tail++]=q;}
  }
  if(tail>bestSize){second=bestSize;bestSize=tail;best={pts,edge};}else second=Math.max(second,tail);
 }
 if(!best||best.edge||bestSize<n*.18||bestSize>n*.92||second>bestSize*.5)return null;
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(best.pts.some((p,i)=>cross(p,best.pts[(i+1)%4],best.pts[(i+2)%4])<w*h*.04))return null;
 return best.pts;
}
// Translate a temporary selection to the canvas centre without scaling or grouping.
export function centreCheckedOnCanvas(layers,ids,W,H){
 dimensions(W,H);const set=new Set(ids);if(set.size!==ids.length||set.size<2)throw Error('Check at least two independent layers.');const members=layers.filter(l=>set.has(l.id));
 if(members.length!==set.size||members.some(l=>l.locked||l.hidden||l.group||![l.x,l.y,l.w,l.h,l.rotation].every(Number.isFinite)||l.w<=0||l.h<=0))throw Error('Check visible, unlocked, ungrouped layers.');
 const boxes=members.map(l=>{const a=l.rotation*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),x=l.x+l.w/2,y=l.y+l.h/2,rx=(c*l.w+s*l.h)/2,ry=(s*l.w+c*l.h)/2;return [x-rx,y-ry,x+rx,y+ry]});
 const dx=W/2-(Math.min(...boxes.map(b=>b[0]))+Math.max(...boxes.map(b=>b[2])))/2,dy=H/2-(Math.min(...boxes.map(b=>b[1]))+Math.max(...boxes.map(b=>b[3])))/2;
 return layers.map(l=>{if(!set.has(l.id))return l;const x=l.x+dx,y=l.y+dy;if(!Number.isFinite(x+y)||Math.abs(x)>8192||Math.abs(y)>8192)throw Error('Centred selection exceeds coordinate limits.');return {...l,x,y};});
}

// Map bounded detection coordinates back to the full-resolution scan.
export function mapPaperCorners(points,w,h,W,H){
 if(!points||w<2||h<2||W<2||H<2)return null;
 if(!Array.isArray(points)||points.length!==4||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<0||p[0]>=w||p[1]<0||p[1]>=h))return null;
 return points.map(([x,y])=>[Math.round(x*(W-1)/(w-1)),Math.round(y*(H-1)/(h-1))]);
}
// Conservative import budget; do not silently degrade scan resolution on small devices.
export function scanPixelBudget(memory){return Number.isFinite(memory)&&memory>0&&memory<=2?12_000_000:Number.isFinite(memory)&&memory>0&&memory<=4?24_000_000:52_000_000;}

export function groupResizeHandle(layers,id){const a=layers.find(l=>l.id===id);if(!a?.group)return null;const g=layers.filter(l=>l.group===a.group);if(g.length<2||g.some(l=>l.hidden||l.locked))return null;const bounds=g.map(l=>{const r=l.rotation*Math.PI/180,w=Math.abs(Math.cos(r))*l.w+Math.abs(Math.sin(r))*l.h,h=Math.abs(Math.sin(r))*l.w+Math.abs(Math.cos(r))*l.h;return [l.x+(l.w-w)/2,l.y+(l.h-h)/2,l.x+(l.w+w)/2,l.y+(l.h+h)/2];});const x0=Math.min(...bounds.map(b=>b[0])),y0=Math.min(...bounds.map(b=>b[1])),x=Math.max(...bounds.map(b=>b[2])),y=Math.max(...bounds.map(b=>b[3]));return {x,y,x0,y0,cx:(x+x0)/2,cy:(y+y0)/2};}
export function groupDragScale(handle,x,y){const dx=handle.x-handle.cx,dy=handle.y-handle.cy;return Math.max(10,Math.min(300,100*((x-handle.cx)*dx+(y-handle.cy)*dy)/(dx*dx+dy*dy)));}
