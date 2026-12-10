// Suggest a broad horizontal focus only. Never remove rows or handwritten notes on the right.
const name=/^(?:full name|patient name|participant name|employee name|name|nama(?: penuh| pesakit| pekerja)?|姓名|患者姓名)$/iu;
const barcode=/^(?:barcode(?: no\.?| number)?|sample barcode|specimen barcode|kod bar|条码|條碼)$/iu;
const other=/^(?:blood|urine|attendance|age|gender|lce(?: number| no\.?)?|department|date|ic(?: number| no\.?)?|flu vaccin(?:e|ation)|vitamin d|add[ -]?ons?|umur|jantina|jabatan|tarikh|年龄|年齡)$/iu;
export function suggestFieldRegion(words,width,height){
 if(!Array.isArray(words)||words.length>5000||!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)return null;
 const valid=words.filter(w=>typeof w?.text==='string'&&w.text.trim()&&w.confidence>=55&&['x0','y0','x1','y1'].every(k=>Number.isFinite(w.bbox?.[k]))&&w.bbox.x0>=0&&w.bbox.y0>=0&&w.bbox.x1<=width&&w.bbox.y1<=height&&w.bbox.x1>w.bbox.x0&&w.bbox.y1>w.bbox.y0).map(w=>({...w,t:w.text.trim().replace(/[:：]$/,'').toLowerCase()}));
 const headers=[];for(const w of valid){if(w.bbox.y0>height*.65||! /^(?:full|patient|participant|employee|name|nama|姓名|患者姓名|barcode|sample|specimen|kod|条码|條碼|blood|urine|attendance|age|gender|lce|department|date|ic|flu|vitamin|add|add-ons?|umur|jantina|jabatan|tarikh|年龄|年齡)$/iu.test(w.t))continue;const h=w.bbox.y1-w.bbox.y0,mid=(w.bbox.y1+w.bbox.y0)/2;
 const line=valid.filter(v=>Math.abs((v.bbox.y0+v.bbox.y1)/2-mid)<=Math.max(h,v.bbox.y1-v.bbox.y0)*.65).sort((a,b)=>a.bbox.x0-b.bbox.x0);
 const i=line.indexOf(w);for(let n=1;n<=Math.min(3,line.length-i);n++){const seq=line.slice(i,i+n);if(seq.some((v,j)=>j&&v.bbox.x0-seq[j-1].bbox.x1>h*1.6))break;const label=seq.map(v=>v.t).join(' ');const kind=name.test(label)?'name':barcode.test(label)?'barcode':other.test(label)?'other':null;if(kind)headers.push({kind,x:w.bbox.x0,y:mid,h});}}
 const matches=[];for(const a of headers.filter(x=>x.kind==='name'))for(const b of headers.filter(x=>x.kind==='barcode')){if(Math.abs(a.y-b.y)>Math.max(a.h,b.h)*.8||Math.abs(a.x-b.x)<width*.08)continue;const aligned=h=>Math.abs(h.y-a.y)<=Math.max(h.h,a.h)*.8;const conflicting=(h,kind)=>headers.some(v=>v.kind===kind&&aligned(v)&&Math.abs(v.x-h.x)>Math.max(width*.08,h.h*5));if(conflicting(a,'name')||conflicting(b,'barcode'))continue;const first=Math.min(a.x,b.x);const prior=headers.filter(x=>x.kind==='other'&&x.x<first&&Math.abs(x.y-a.y)<Math.max(a.h,x.h));if(!prior.length)continue;const left=Math.max(0,Math.floor((first-width*.15)/width*100));if(left>=5)matches.push(left);}
 if(!matches.length||Math.max(...matches)-Math.min(...matches)>12)return null;
 return {top:0,right:0,bottom:0,left:Math.min(...matches)};
}
export function wordsFromBlocks(blocks){return (Array.isArray(blocks)?blocks:[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>(p.lines||[]).flatMap(l=>l.words||[])));}
