// Pure helpers; no network or persistent storage.
export function encryptionArgs(user,owner){
 if(typeof user!=='string'||typeof owner!=='string'||user.length<12||owner.length<12||user===owner||[user,owner].some(x=>new TextEncoder().encode(x).length>127||/[\x00-\x1f\x7f]/.test(x)))throw Error('Use different opening and owner passwords, at least 12 characters each (maximum 127 UTF-8 bytes, no control characters).');
 // QPDF CLI receives an argv array, never shell commands. Reject option-like passwords for conservative compatibility.
 if(user.startsWith('-')||owner.startsWith('-'))throw Error('Passwords cannot start with a hyphen.');
 return ['/input.pdf','--encrypt',user,owner,'256','--','/output.pdf'];
}
export function layoutLines(items,styles={},viewport=null){
 const lines=[];
 for(const it of items){if(typeof it.str!=='string'||!it.str.trim()||!Array.isArray(it.transform))continue;
 let [a,b,c,d,x,y]=it.transform; if(![a,b,c,d,x,y].every(Number.isFinite))continue;
 if(Array.isArray(viewport?.transform)&&viewport.transform.length===6&&Number.isFinite(viewport.height)){const [A,B,C,D,E,F]=viewport.transform;const xx=A*x+C*y+E,yy=B*x+D*y+F;x=xx;y=viewport.height-yy;}
 const size=Math.max(5,Math.min(72,Math.hypot(c,d)||Math.hypot(a,b)||10));let l=lines.find(q=>Math.abs(q.y-y)<=Math.max(2,size*.22));if(!l){l={y,parts:[]};lines.push(l);}
 const family=String(styles[it.fontName]?.fontFamily||''),font=/mono|courier/i.test(family)?'Courier New':/sans|helvetica|arial/i.test(family)?'Arial':/serif|times/i.test(family)?'Times New Roman':'';const descriptor=family+' '+(it.fontName||'');l.parts.push({text:it.str,x,size,width:Number(it.width)||0,bold:/bold|black|heavy/i.test(descriptor),italic:/italic|oblique/i.test(descriptor),font});}
 return lines.sort((a,b)=>b.y-a.y).map(l=>({...l,parts:l.parts.sort((a,b)=>a.x-b.x)}));
}
// Explicit two-column reading order for selectable text PDFs. Keep spanning lines intact.
export function twoColumnLines(lines,width,split=50){
 if(!Number.isFinite(width)||width<72)return lines;
 if(!Number.isFinite(split)||split<25||split>75)throw Error('Column split must be 25–75%');
 const mid=width*split/100,gutter=Math.max(6,width*.012),out=[];let left=[],right=[];
 const flush=()=>{out.push(...left,...right);left=[];right=[];};
 for(const l of lines){const a=[],b=[];let spanning=false;
  for(const p of l.parts){const end=p.x+Math.max(0,p.width);if(end<=mid-gutter)a.push(p);else if(p.x>=mid+gutter)b.push(p);else {spanning=true;break;}}
  if(spanning){flush();out.push(l);continue;}
  if(a.length)left.push({...l,parts:a,column:0});if(b.length)right.push({...l,parts:b,column:1});
 }
 flush();return out;
}
// Tesseract TSV word boxes: only level 5 rows; reject out-of-page coordinates.
export function ocrWords(tsv,width,height){
 if(typeof tsv!=='string'||tsv.length>4e6||!Number.isFinite(width)||!Number.isFinite(height)||!(width>0&&height>0))throw Error('Invalid OCR word data');
 const out=[];for(const line of tsv.split(/\r?\n/)){const a=line.split('\t');if(a[0]!=='5'||a.length<12||a.slice(6,11).some(v=>!v.trim()))continue;const [x,y,w,h,confidence]=a.slice(6,11).map(Number);const text=a.slice(11).join(' ').trim().replace(/[^\x20-\x7e]/g,' ');if(![x,y,w,h,confidence].every(Number.isFinite)||x<0||y<0||w<=0||h<=0||x+w>width||y+h>height||confidence<0||confidence>100||!text.trim())continue;out.push({x,y,w,h,text});if(out.length>10000)throw Error('Too many OCR words on one page');}return out;
}

export function ocrLanguageCodes(selection,searchable=false){
 const allowed={eng:['eng'],msa:['msa','eng'],chi_sim:['chi_sim','eng'],chi_tra:['chi_tra','eng']};
 if(!Object.hasOwn(allowed,selection))throw Error('Unsupported OCR language');
 if(searchable&&selection!=='eng')throw Error('Searchable PDF currently supports English only. Use TXT or editable Word for other languages.');
 return allowed[selection].slice();
}

// Conservative, opt-in heuristic: consecutive aligned text fragments may represent a table.
// Optional sparse rows and horizontal spans require aligned rows on both sides. Vertical merges require explicit instructions; no graphical-border inference.
export function detectAlignedRows(lines,{sparse=false,spans=false,vertical=false}={}){
 const groups=[];
 const cells=l=>{const parts=[];for(const p of l.parts){const last=parts.at(-1),prev=last?.runs.at(-1),gap=prev?p.x-(prev.x+Math.max(0,prev.width)):Infinity;
  if(last&&gap<Math.max(12,p.size,prev.size)){const space=!/\s$/.test(prev.text)&&!/^\s/.test(p.text)&&(prev.width<=0||gap>Math.max(.8,Math.min(prev.size,p.size)*.15))?' ':'';last.runs.push({...p,prefix:space});last.text+=space+p.text;last.width=Math.max(last.width,p.x+Math.max(0,p.width)-last.x);}
  else parts.push({...p,runs:[{...p,prefix:''}]});}return {...l,parts};};
 const prepared=lines.map(cells),valid=l=>l.parts.length>=2&&l.parts.length<=12&&l.parts.every((p,i)=>i===0||p.x-(l.parts[i-1].x+l.parts[i-1].width)>=Math.max(12,p.size));
 const aligned=(a,b)=>valid(b)&&a.parts.length===b.parts.length&&a.parts.every((p,i)=>Math.abs(p.x-b.parts[i].x)<=5);
 for(let i=0;i<lines.length;){let j=i+1;if(valid(prepared[i]))while(j<lines.length&&aligned(prepared[i],prepared[j])&&lines[j-1].y-lines[j].y>0&&lines[j-1].y-lines[j].y<=40)j++;
 if((sparse||spans)&&valid(prepared[i])){
  const anchor=prepared[i],rows=[anchor];let lastFull=0,k=i+1;
  while(k<prepared.length&&k-i<500&&prepared[k-1].y-prepared[k].y>0&&prepared[k-1].y-prepared[k].y<=40){
   const row=prepared[k];if(aligned(anchor,row)){rows.push(row);lastFull=rows.length-1;k++;continue;}
   if(row.parts.length<(vertical?1:2)||row.parts.length>=anchor.parts.length)break;
   const slots=anchor.parts.map(p=>({...p,text:'',width:0,runs:[]}));let ok=true;
   for(const part of row.parts){const idx=anchor.parts.findIndex(p=>Math.abs(p.x-part.x)<=5);if(idx<0||slots[idx].runs.length||slots[idx].covered){ok=false;break;}let span=1;
    if(spans&&part.width>0){const end=part.x+part.width;while(idx+span<slots.length&&end>anchor.parts[idx+span].x+Math.max(8,part.size*.75)){if(slots[idx+span].runs.length||row.parts.some(q=>q!==part&&Math.abs(q.x-anchor.parts[idx+span].x)<=5)){ok=false;break;}span++;}}
    if(!ok)break;slots[idx]=span>1?{...part,span}:part;for(let n=1;n<span;n++)slots[idx+n].covered=true;
   }
   if(!sparse&&slots.some(p=>!p.runs.length&&!p.covered))ok=false;
   if(!ok)break;rows.push({...row,parts:slots});k++;
  }
  if(lastFull>=2&&rows.slice(0,lastFull+1).some(r=>r.parts.some(p=>!p.runs.length))){groups.push({kind:'table',lines:rows.slice(0,lastFull+1)});i+=lastFull+1;continue;}
 }
 if(j-i>=3){groups.push({kind:'table',lines:prepared.slice(i,j)});i=j;}else{groups.push({kind:'line',lines:[lines[i]]});i++;}}
 return groups;
}

// Narrow native text editing: a single plain literal-string Tj operator only.
// Never use for redaction. Unknown stream syntax is rejected, not rewritten.
export function replaceLiteralText(bytes,find,replacement){
 const valid=x=>typeof x==='string'&&x.length>0&&x.length<=200&&/^[A-Za-z0-9 .,:;!?_+@#%&=\-]+$/.test(x)&&x.trim()===x;
 if(!valid(find)||!valid(replacement)||find===replacement||find.length!==replacement.length)throw Error('Use different, equal-length plain ASCII text (1–200 characters).');
 if(!(bytes instanceof Uint8Array)||bytes.length>5e6)throw Error('Unsupported page content size');
 // Latin-1 byte identity, not UTF-8 decoding: preserve all other bytes exactly.
 let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
 let i=0,depth=0,prev=null,matches=[],arrayDepth=0,dictDepth=0;
 const ws=c=>/[\x00\x09\x0a\x0c\x0d\x20]/.test(c),delimiter=c=>/[()<>\[\]{}/%]/.test(c);
 while(i<s.length){const start=i,c=s[i++];if(ws(c))continue;if(c==='%'){while(i<s.length&&!/[\r\n]/.test(s[i]))i++;continue;}
  if(c==='('){let n=1;while(i<s.length&&n){const a=s[i++];if(a==='\\'){if(i>=s.length)throw Error('Malformed PDF literal');i++;}else if(a==='(')n++;else if(a===')')n--;}if(n)throw Error('Unterminated PDF literal');prev={kind:'literal',start,end:i,value:s.slice(start+1,i-1)};continue;}
  if(c==='<'){if(s[i]==='<'){i++;dictDepth++;}else{while(i<s.length&&s[i]!=='>')i++;if(i===s.length)throw Error('Unterminated hexadecimal string');i++;}prev=null;continue;}
  if(c==='>'&&s[i]==='>'){i++;if(--dictDepth<0)throw Error('Malformed dictionary');prev=null;continue;}
  if(c==='['){arrayDepth++;prev=null;continue;}if(c===']'){if(--arrayDepth<0)throw Error('Malformed array');prev=null;continue;}
  if(c==='/'){while(i<s.length&&!ws(s[i])&&!delimiter(s[i]))i++;prev=null;continue;}
  if(delimiter(c)){prev=null;continue;}
  while(i<s.length&&!ws(s[i])&&!delimiter(s[i]))i++;const op=s.slice(start,i);
  if(!arrayDepth&&!dictDepth){if(op==='BI')throw Error('Inline images are not supported by native text editing');if(op==='BT'){if(depth)throw Error('Nested text objects are unsupported');depth=1;}else if(op==='ET'){if(!depth)throw Error('Malformed text object');depth=0;}else if(op==='Tj'&&depth===1&&prev?.kind==='literal'&&prev.value===find)matches.push(prev);}
  prev=null;
 }
 if(depth||arrayDepth||dictDepth)throw Error('Malformed page content');if(matches.length!==1)throw Error('Expected exactly one matching plain text operator on the selected page');
 const m=matches[0],out=bytes.slice();for(let j=0;j<replacement.length;j++)out[m.start+1+j]=replacement.charCodeAt(j);return out;
}

// Select pages in the stated order, reject duplicate/invalid selections.
export function reconstructionPages(selection,total,limit=100){
 if(!Number.isSafeInteger(total)||total<1||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid page count');
 const text=String(selection??'').trim();if(!text){if(total>limit)throw Error(`Select at most ${limit} pages.`);return Array.from({length:total},(_,i)=>i+1);}
 if(text.length>2000)throw Error('Page selection is too long');const out=[],seen=new Set();
 for(const item of text.split(',')){const m=/^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(item);if(!m)throw Error('Use page numbers and ranges, for example 1,3-5');const a=Number(m[1]),b=Number(m[2]??m[1]);if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<a||b>total)throw Error('Page selection is outside the document');if(b-a+1+out.length>limit)throw Error(`Select at most ${limit} pages.`);for(let n=a;n<=b;n++){if(seen.has(n))throw Error('Duplicate page in selection');seen.add(n);out.push(n);}}
 return out;
}

// Explicit vertical merge instructions: table,row,column,height, all one-based.
// Never infer a vertical span from blank text alone; reject overlaps and nonblank continuations.
export function parseVerticalMerges(text){
 const raw=String(text??'').trim();if(!raw)return [];const lines=raw.split(/\r?\n/);if(lines.length>100||raw.length>3000)throw Error('Maximum 100 vertical merge instructions.');
 return lines.map(line=>{if(!/^\s*\d{1,4}\s*,\s*\d{1,4}\s*,\s*\d{1,2}\s*,\s*\d{1,3}\s*$/.test(line))throw Error('Use table,row,column,height on each line.');const [table,row,column,height]=line.split(',').map(Number);if(table<1||row<1||column<1||height<2||height>100)throw Error('Invalid vertical merge instruction.');return {table,row,column,height};});
}
export function applyVerticalMerges(lines,instructions){
 const out=lines.map(l=>({...l,parts:l.parts.map(p=>({...p}))}));
 for(const {row,column,height} of instructions){const y=row-1,x=column-1,top=out[y]?.parts[x];if(!top||top.covered||top.span>1||top.vMerge||!top.text?.trim()||y+height>out.length)throw Error('Vertical merge must start at a nonempty unmerged cell within the table.');
  for(let i=y+1;i<y+height;i++){const p=out[i]?.parts[x];if(!p||p.covered||p.span>1||p.vMerge||p.text?.trim()||p.runs?.length)throw Error('Vertical merge would cover nonblank or already merged cells.');}
  top.vMerge='restart';for(let i=y+1;i<y+height;i++)out[i].parts[x].vMerge='continue';
 }return out;
}

// Visible crop only: underlying PDF content is deliberately retained.
export function insetPDFCropBox(box,edges){
 const {x,y,width,height}=box,{left,right,top,bottom}=edges;
 if(![x,y,width,height,left,right,top,bottom].every(Number.isFinite)||[left,right,top,bottom].some(v=>v<0)||width-left-right<12||height-top-bottom<12)throw Error('Crop margins must leave at least 12 points of visible width and height.');
 return {x:x+left,y:y+bottom,width:width-left-right,height:height-top-bottom};
}

// Map margins measured from the displayed page to PDF user-space edges.
export function insetRotatedPDFCropBox(box,edges,angle=0){
 const rotation=((angle%360)+360)%360;
 const {left:l,right:r,top:t,bottom:b}=edges;
 const mapped=rotation===0?edges:rotation===90?{left:t,right:b,top:r,bottom:l}:rotation===180?{left:r,right:l,top:b,bottom:t}:rotation===270?{left:b,right:t,top:l,bottom:r}:null;
 if(!mapped||!Number.isFinite(angle))throw Error('Unsupported PDF page rotation.');
 return insetPDFCropBox(box,mapped);
}

// Reset only the visible crop box; this is not a redaction or reconstruction.
export function restorePDFMediaBox(box){
 const {x,y,width,height}=box||{};
 if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)throw Error('Invalid PDF media box.');
 return {x,y,width,height};
}

// Local photo OCR table suggestions are deliberately editable and never inferred as formulas.
export function photoTableDraft(text){
 if(typeof text!=='string'||text.length>200000)throw Error('OCR text exceeds 200,000 characters.');
 return text.split(/\r?\n/).filter(s=>s.trim()).map(s=>(s.includes('\t')?s.split('\t'):s.trim().split(/ {2,}/)).map(c=>c.trim()).join('\t')).join('\n');
}
export function photoWorkbookPlan(tsv,column='',operation='none'){
 if(typeof tsv!=='string'||tsv.length>200000)throw Error('Table exceeds 200,000 characters.');
 const rows=tsv.replace(/\r\n?/g,'\n').split('\n').filter(s=>s.trim()).map(s=>s.split('\t'));
 if(rows.length<2||rows.length>501||rows[0].length<2||rows[0].length>30||rows.some(r=>r.length!==rows[0].length))throw Error('Review the table: use tabs between columns, one header row and 1–500 data rows; every row must have the same 2–30 columns.');
 if(!['none','sum','average','count','min','max'].includes(operation))throw Error('Unsupported calculation.');
 if(operation==='none')return {rows,summary:null};
 if(!/^\d+$/.test(String(column))||Number(column)<1||Number(column)>rows[0].length)throw Error('Choose a valid calculation column number.');
 const c=Number(column)-1,values=[];
 for(const row of rows.slice(1)){
  const s=row[c].trim();if(!s)continue;
  // Explicit numeric selection; reject ambiguous IDs, currency and locale separators.
  if(!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)||s.replace(/[-.]/g,'').length>15||!Number.isFinite(Number(s)))throw Error('Calculation column contains ambiguous or nonnumeric text. Correct it or select no calculation. Leading-zero identifiers must remain text.');
  row[c]=Number(s);values.push(row[c]);
 }
 if(!values.length)throw Error('No numbers in the chosen column.');
 let n=c+1,letter='';while(n){n--;letter=String.fromCharCode(65+n%26)+letter;n=Math.floor(n/26);}
 const total=values.reduce((a,b)=>a+b,0),result=operation==='sum'?total:operation==='average'?total/values.length:operation==='min'?Math.min(...values):operation==='max'?Math.max(...values):values.length;
 return {rows,summary:{column:c,row:rows.length+2,label:operation.toUpperCase(),formula:`${operation.toUpperCase()}(${letter}2:${letter}${rows.length})`,result}};
}
