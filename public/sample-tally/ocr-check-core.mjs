import {suggestPhotoParticipants} from './photo-namelist.mjs';
// Fictional built-in test only. No user images, records or storage of recognition output.
export const OCR_CHECK_ROWS=Object.freeze([Object.freeze({n:'Alex Tan',b:'000137'}),Object.freeze({n:'Maya Lim',b:'000284'}),Object.freeze({n:'Daniel Lee',b:'000519'})]);
export function assessOCRCheck(text){
 const {rows,issues}=suggestPhotoParticipants(text);
 const exact=rows.length===OCR_CHECK_ROWS.length&&rows.every((r,i)=>r.n===OCR_CHECK_ROWS[i].n&&r.b===OCR_CHECK_ROWS[i].b);
 const matched=OCR_CHECK_ROWS.filter(expected=>rows.filter(r=>r.n===expected.n&&r.b===expected.b).length===1).length;
 return {passed:exact&&issues.length===0,matched,expected:OCR_CHECK_ROWS.length,recognised:rows.length,warnings:issues.length};
}
export async function fictionalOCRPhoto(layout='labels'){
 if(!['labels','table'].includes(layout))throw Error('Unknown fictional layout.');
 const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=540;
 try{const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000';ctx.font='48px Arial, sans-serif';ctx.textBaseline='top';
 if(layout==='labels'){for(const [i,row] of OCR_CHECK_ROWS.entries()){ctx.fillText('Name: '+row.n,70,45+i*165);ctx.fillText('Barcode: '+row.b,70,110+i*165);}}
 else{const columns=[70,390,910,1210],rows=[['Blood','Name','Barcode','Urine'],...OCR_CHECK_ROWS.map(r=>['Yes',r.n,r.b,'Yes'])];for(const [i,row] of rows.entries())for(const [j,value] of row.entries())ctx.fillText(value,columns[j],50+i*115);}
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Cannot create fictional OCR image.')),'image/png'));return new File([blob],'fictional-ocr-check.png',{type:'image/png'});
 }finally{canvas.width=canvas.height=1;}
}
