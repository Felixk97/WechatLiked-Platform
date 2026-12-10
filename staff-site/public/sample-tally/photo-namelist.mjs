// Local OCR draft parser. Never infer a barcode from a name, or change its digits.
export function parsePhotoNamelist(text,{mode='names',skipHeader=false}={}){
 if(typeof text!=='string'||text.length>200000)throw Error('Review text exceeds the 200,000 character limit.');
 if(!['names','pairs'].includes(mode))throw Error('Choose the namelist layout.');
 const lines=text.split(/\r?\n/).map((raw,i)=>({raw,i:i+1})).filter(x=>x.raw.trim());
 if(skipHeader)lines.shift();
 if(!lines.length||lines.length>1000)throw Error('Use 1–1,000 participant rows per photo import.');
 return lines.map(({raw,i})=>{
  let name=raw.trim(),barcode='';
  if(mode==='pairs'){
   const cells=raw.includes('\t')?raw.split('\t'):raw.trim().split(/ {2,}/);
   if(cells.length!==2)throw Error(`Line ${i}: use exactly two columns separated by a tab or two spaces. For a missing barcode, add a tab at the end.`);
   [name,barcode]=cells.map(s=>s.trim());
  }
  if(!name||name.length>100||barcode.length>200||/[\x00-\x1f\x7f]/.test(name+barcode))throw Error(`Line ${i}: invalid name or barcode length/characters. Correct the line before importing.`);
  return {n:name,b:barcode};
 });
}
export const PHOTO_LANGUAGES=Object.freeze({eng:['eng'],msa:['msa','eng'],chi_sim:['chi_sim','eng'],chi_tra:['chi_tra','eng']});

// Conservative, deterministic field extraction from OCR text. No model inference,
// no fuzzy corrections, no treating IC/employee IDs as barcode labels.
const nameLabels=/^(?:patient\s+name|participant\s+name|employee\s+name|full\s+name|name|nama(?:\s+(?:pesakit|penuh|pekerja))?|姓名|患者姓名)$/iu;
const barcodeLabels=/^(?:sample\s+barcode|specimen\s+barcode|barcode(?:\s+(?:no\.?|number))?|kod\s+bar|条码|條碼)$/iu;
const otherLabels=/^(?:lce(?:\s+(?:no\.?|number))?|blood(?:\s+attendance)?|urine(?:\s+attendance)?|flu\s+vaccin(?:e|ation)|vit(?:amin)?\s*d|add[ -]?on(?:s)?|attendance|ic(?:\s+no\.?)?|nric|mykad|id|staff\s+id|employee\s+id|age|gender|sex|department|dept|company|date|phone|tel|email|address|dob|no\.?|number|umur|jantina|jabatan|syarikat|tarikh|身份证|身份證|年龄|年齡)$/iu;
const labelKind=s=>nameLabels.test(s)?'name':barcodeLabels.test(s)?'barcode':otherLabels.test(s)?'other':'';
const columns=s=>s.includes('\t')?s.split('\t').map(x=>x.trim()):s.includes('|')?s.split('|').map(x=>x.trim()):s.trim().split(/ {2,}/).map(x=>x.trim());
const cleanName=s=>s.length<=100&&/^[\p{L}\p{M}][\p{L}\p{M} .'’@/-]*$/u.test(s)&&!/(?:\s(?:to|ubah|corrected|cancelled)\s)|[~]/iu.test(s);
// A barcode must be a single literal token, not a pair, annotation or long IC-like string.
const cleanBarcode=s=>s.length<=200&&/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(s)&&!/^(?:\d{6}-\d{2}-\d{4}|\d{12})$/.test(s)&&!/^(?:n\/?a|none|nil|cancelled|void)$/i.test(s);
// Structured document tables already have cell boundaries. Select only explicitly
// labelled target columns, without interpreting unrelated screening columns or
// field-like text within the cells as separate participants.
export function suggestStructuredParticipants(cells){
 if(!Array.isArray(cells)||cells.length<2||cells.length>1001||!Array.isArray(cells[0])||cells[0].length<2||cells[0].length>200)throw Error('Unsupported structured table.');
 const width=cells[0].length;
 if(cells.some(r=>!Array.isArray(r)||r.length!==width||r.some(c=>typeof c!=='string'||/[\x00-\x1f\x7f]/.test(c))))throw Error('Invalid structured table cells.');
 const rows=[],issues=[];let header=null;
 const note=(line,reason)=>issues.push({line,reason});
 for(const [i,raw] of cells.entries()){
  const line=i+1,r=raw.map(s=>s.trim()),kinds=r.map(labelKind),names=kinds.filter(k=>k==='name').length,codes=kinds.filter(k=>k==='barcode').length;
  if(names||codes){
   if(names===1&&codes===1){header={n:kinds.indexOf('name'),b:kinds.indexOf('barcode')};continue;}
   if(i===0||names>1||codes>1||r.every((v,j)=>!v||kinds[j])){header=null;note(line,'Missing or conflicting target column headings; inspect the original table.');continue;}
  }
  if(!r.some(Boolean))continue;
  if(!header){note(line,'No unambiguous name and barcode headings; check manually.');continue;}
  const n=r[header.n];let b=r[header.b];
  if(!cleanName(n)||labelKind(n)==='name'||labelKind(n)==='barcode'){note(line,'Name unclear; review original and enter manually.');continue;}
  if(b&&!cleanBarcode(b)){b='';note(line,'Barcode ambiguous; left blank.');}
  if(!b)note(line,'Barcode blank; verify the original row, including cancellations.');
  rows.push({n,b,line});
 }
 return {rows,issues};
}

export function suggestPhotoParticipants(text){
 if(typeof text!=='string'||text.length>200000)throw Error('Recognition exceeds the review limit.');
 const lines=text.split(/\r?\n/);if(lines.length>5000)throw Error('Split the document into smaller photos.');
 const rows=[],issues=[];let header=null,pending=null;
 const note=(line,reason)=>issues.push({line,reason});
 const add=(name,barcode,line)=>{if(!cleanName(name)){note(line,'Name unclear; review original and enter manually.');return;}if(barcode&&!cleanBarcode(barcode)){note(line,'Barcode ambiguous, possibly an ID or correction; left blank.');barcode='';}rows.push({n:name,b:barcode,line});if(rows.length>1000)throw Error('Maximum 1,000 suggested participants.');};
 const flush=()=>{if(pending){add(pending.name,pending.barcode,pending.line);pending=null;}};
 // Explicit field labels in non-table text, including multiple labeled fields per line.
 const fields=/(?:^|[\s;|])((?:patient|participant|employee|full)\s+name|name|nama(?:\s+(?:pesakit|penuh|pekerja))?|姓名|患者姓名|(?:sample|specimen)\s+barcode|barcode(?:\s+(?:no\.?|number))?|kod\s+bar|条码|條碼|staff\s+id|employee\s+id|ic(?:\s+no\.?)?|nric|mykad|id|age|gender|sex|department|dept|company|date|phone|tel|email|address|dob|umur|jantina|jabatan|syarikat|tarikh|身份证|身份證|年龄|年齡)\s*[:：=]\s*/giu;
 for(const [i,raw] of lines.entries()){
  const line=i+1,s=raw.trim();if(!s)continue;
  const cells=columns(raw),kinds=cells.map(labelKind),ni=kinds.indexOf('name'),bi=kinds.indexOf('barcode');
  // A heading must not be consumed as a participant under a previous table layout.
  // Unknown columns are allowed only with explicit cell separators and both target headings.
  const nameCount=kinds.filter(x=>x==='name').length,barcodeCount=kinds.filter(x=>x==='barcode').length;
  if(cells.length>1&&(nameCount||barcodeCount)&&!s.match(fields)){
   const explicit=raw.includes('\t')||raw.includes('|');
   if(nameCount===1&&barcodeCount<=1&&(kinds.every(Boolean)||(explicit&&barcodeCount===1))){flush();header={n:ni,b:bi,width:cells.length};continue;}
   if(nameCount>1||barcodeCount>1||kinds.every(Boolean)||(header&&(kinds[header.n]==='name'||kinds[header.b]==='barcode'))){flush();header=null;note(line,'Missing or conflicting target column headings; check the original.');continue;}
  }
  const matches=[...s.matchAll(fields)];
  if(matches.length){header=null;for(const [j,m] of matches.entries()){
   const val=s.slice(m.index+m[0].length,matches[j+1]?.index??s.length).trim().replace(/[;|]+$/,'').trim(),kind=labelKind(m[1]);
   if(kind==='name'){flush();pending={name:val,barcode:'',barcodeSeen:false,line};}
   else if(kind==='barcode'){if(!pending)note(line,'Barcode without an explicit preceding name; not paired.');else if(pending.barcodeSeen){pending.barcode='';note(line,'Multiple barcode labels for the same name; left blank.');}else{pending.barcodeSeen=true;pending.barcode=val;if(!val)note(line,'Barcode label is blank; verify original.');}}
  }continue;}
  if(header&&cells.length===header.width){flush();add(cells[header.n],header.b<0?'':cells[header.b],line);continue;}
  // Unlabeled text may be handwriting, a cancelled row or a heading. Never silently promote it.
  if(pending){note(line,'Unlabelled text near participant; possible correction. Check original.');pending.barcode='';flush();}else note(line,'Unclassified line; check for missing participants or handwritten changes.');
  header=null;
 }
 flush();return {rows,issues};
}

// A focused reading may cover only a subset of the draft. Match exact names only;
// no positional/fuzzy assignment, no automatic edits, and no omission claims.
export function compareFocusedReading(draft, reading){
 if(!Array.isArray(draft)||!Array.isArray(reading)||draft.length>1000||reading.length>1000)throw Error('Invalid comparison rows.');
 const index=rows=>{const map=new Map();for(const r of rows){const key=String(r.n??'').trim();if(!key)continue;if(!map.has(key))map.set(key,[]);map.get(key).push(r);}return map;};
 const old=index(draft),next=index(reading),owners=new Map();
 for(const r of draft){const b=String(r.b??'').trim();if(b)owners.set(b,(owners.get(b)||0)+1);}
 const counts=new Map();for(const r of reading){const b=String(r.b??'').trim();if(b)counts.set(b,(counts.get(b)||0)+1);}
 return reading.map(r=>{const n=String(r.n??'').trim(),b=String(r.b??'').trim(),matches=old.get(n)||[],previous=matches.length===1?String(matches[0].b??'').trim():null;let status;
 if(matches.length>1||(next.get(n)||[]).length>1)status='Ambiguous name — manual review';
 else if(!matches.length)status='No exact name match — manual review';
 else if(!b)status='Recheck barcode missing — inspect original';
 else if((counts.get(b)||0)>1||(owners.get(b)||0)-(previous===b?1:0)>0)status='Barcode conflict — manual review';
 else if(previous===b)status='Same barcode — still verify';
 else status='Different barcode — verify correction';
 return {n,b,previous,status};});
}

// Exact name matching only; duplicate names, reused barcodes and missing rows always require review.
// Results are evidence, never a replacement or an identity match.
export function compareRecognitionSources(sources){
 if(!Array.isArray(sources)||sources.length<2||sources.length>3)throw Error('Run at least two recognition methods on the same photos.');
 const names=new Map(),labels=new Set();
 for(const {engine,rows} of sources){
  if(!['Printed OCR','SmolVLM','PaddleOCR-VL'].includes(engine)||labels.has(engine)||!Array.isArray(rows)||rows.length>1000)throw Error('Invalid recognition evidence.');labels.add(engine);
  const codes=new Map();for(const r of rows){if(typeof r.n!=='string'||typeof r.b!=='string'||!r.n.trim())throw Error('Invalid recognition row.');if(r.b)codes.set(r.b,(codes.get(r.b)||0)+1);}
  for(const r of rows){const name=r.n.trim(),key=name.normalize('NFC').replace(/\s+/g,' ').toLowerCase();if(!names.has(key))names.set(key,{name,by:new Map(),reused:false});const item=names.get(key);if(!item.by.has(engine))item.by.set(engine,[]);item.by.get(engine).push(r.b);if(r.b&&codes.get(r.b)>1)item.reused=true;}
 }
 return [...names.values()].map(({name,by,reused})=>{const readings=sources.map(({engine})=>({engine,values:by.get(engine)||[]}));const all=readings.flatMap(r=>r.values);const status=reused||readings.some(r=>r.values.length>1)?'Ambiguous duplicate':readings.some(r=>!r.values.length)?'Missing in one or more sources':new Set(all).size>1?'Conflicting barcode':!all[0]?'All blank — verify':'Same barcode — verify';return {name,readings,status};});
}
export function recognitionRecommendation(kind,modelSelected){
 if(kind==='printed')return 'Start with printed OCR; verify every row against the original.';
 if(kind==='handwriting')return 'Verify corrections manually. Printed OCR alone is unreliable for handwriting. SmolVLM2 is not validated for patient namelists.';
 return 'Start with printed OCR. Verify handwritten corrections manually. Optional locally produced PaddleOCR-VL results can provide another comparison; verify that they refer to the same photos.';
}

// Read-only recheck evidence: never infer a pair from an unlabeled crop or edit the draft.
export function focusedOcrEvidence(draft,text){
 const result=suggestPhotoParticipants(text),comparison=compareFocusedReading(draft,result.rows);
 const lines=['Printed OCR second reading — no draft changes made. Verify against the original. Handwriting is not reliable. Only exact name matches are compared.'];
 if(!comparison.length)lines.push('No unambiguous labeled name/barcode pairs. Inspect the text and original manually.');
 for(const r of comparison)lines.push(r.n+' — '+(r.b||'(unassigned)')+' | Draft: '+(r.previous===null?'(no unique match)':r.previous||'(unassigned)')+' | '+r.status);
 if(result.issues.length)lines.push(`${result.issues.length} parsing warnings — inspect omitted or unclear text.`);
 lines.push('\nRaw OCR text (not verified):',text);
 return lines.join('\n');
}

// Compare a complete batch in one index so duplicates spanning different photos
// are not mistaken for independent exact matches. Evidence is a snapshot only.
export function batchOcrEvidence(draft,pages){
 if(!Array.isArray(pages)||!pages.length||pages.length>5||pages.some(t=>typeof t!=='string')||pages.join('\n').length>200000)throw Error('Invalid OCR recheck batch.');
 const parsed=pages.map(suggestPhotoParticipants),rows=parsed.flatMap((p,i)=>p.rows.map(r=>({...r,page:i+1})));
 const comparison=compareFocusedReading(draft,rows);
 const lines=['Snapshot of draft at time of recheck. Re-run after edits. No draft changes made. Verify against originals; handwriting is not reliable.'];
 if(!comparison.length)lines.push('No unambiguous labeled pairs. Inspect raw text manually.');
 for(const [i,r] of comparison.entries())lines.push(`Photo ${rows[i].page}, line ${rows[i].line}: ${r.n} — ${r.b||'(unassigned)'} | Draft: ${r.previous===null?'(no unique match)':r.previous||'(unassigned)'} | ${r.status}`);
 const warnings=parsed.flatMap((p,i)=>p.issues.map(w=>`Photo ${i+1}, line ${w.line}: ${w.reason}`));
 lines.push(`${warnings.length} parsing warnings. Inspect every original, including omitted rows.`,...warnings.slice(0,100));
 if(warnings.length>100)lines.push('Additional warnings omitted from this display.');
 for(const [i,t] of pages.entries())lines.push(`\nPhoto ${i+1} raw OCR text (not verified):`,t);
 return lines.join('\n');
}
