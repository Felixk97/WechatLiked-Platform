// A bounded, in-memory collection of values-only result sheets. No source file mutation.
export function saveResultSheet(sheets,name,rows,{replace=false}={}){
 name=String(name).trim();if(!name||name.length>31||/[\\/?*\[\]:\x00-\x1f]/.test(name)||name.startsWith("'")||name.endsWith("'")||name.toLowerCase()==='history')throw Error('Use a valid Excel worksheet name (1–31 characters).');
 if(!Array.isArray(rows)||!rows.length||!rows[0]?.length||rows.length>50001||rows.some(r=>!Array.isArray(r)||r.length>500))throw Error('Invalid or oversized result sheet.');
 const i=sheets.findIndex(s=>s.name.toLowerCase()===name.toLowerCase());if(i>=0&&!replace)throw Error('Worksheet name already exists.');if(i<0&&sheets.length>=10)throw Error('Maximum 10 saved result sheets.');
 let cells=0,chars=0;for(const rs of [...sheets.filter((_,j)=>j!==i).map(s=>s.rows),rows])for(const r of rs)for(const v of r){cells++;const length=String(v??'').length;if(length>32767)throw Error('A cell exceeds the Excel 32,767 character limit.');chars+=length;if(cells>500000||chars>10000000)throw Error('Saved workbook exceeds 500,000 cells or 10 million text characters.');}
 const next=sheets.slice();const entry={name,rows:rows.map(r=>r.map(v=>typeof v==='number'&&Number.isFinite(v)||typeof v==='boolean'?v:String(v??'')))};if(i>=0)next[i]=entry;else next.push(entry);return next;
}
export async function resultWorkbook(sheets,Workbook){if(!sheets.length)throw Error('Save at least one result sheet first.');const w=new Workbook();for(const {name,rows} of sheets){const s=w.addWorksheet(name);for(const r of rows)s.addRow(r);s.views=[{state:'frozen',ySplit:1}];}return w.xlsx.writeBuffer();}

export function renameResultSheet(sheets,oldName,newName){
 const i=sheets.findIndex(s=>s.name===oldName);if(i<0)throw Error('Select a saved sheet.');
 const rest=sheets.filter((_,j)=>j!==i);const checked=saveResultSheet(rest,newName,sheets[i].rows).at(-1);
 return sheets.map((s,j)=>j===i?checked:s);
}
export function moveResultSheet(sheets,name,delta){
 const i=sheets.findIndex(s=>s.name===name);if(i<0)throw Error('Select a saved sheet.');if(![-1,1].includes(delta))throw Error('Invalid move.');
 const j=i+delta;if(j<0||j>=sheets.length)return sheets;const next=sheets.slice();[next[i],next[j]]=[next[j],next[i]];return next;
}

// Conservative XLSX round trip; not an arbitrary OOXML editor. Block advanced parts that ExcelJS can discard.
export function validateEditableParts(paths){
 const ok=/^(?:\[Content_Types\]\.xml|_rels\/\.rels|docProps\/(?:app|core)\.xml|xl\/(?:workbook\.xml|styles\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|theme\/theme\d+\.xml|worksheets\/sheet\d+\.xml))$/;
 if(!Array.isArray(paths)||!paths.includes('xl/workbook.xml')||!paths.includes('[Content_Types].xml')||paths.some(p=>!ok.test(p)))throw Error('Workbook contains unsupported advanced parts; use values-only mode instead.');
}
function preparePlainCell(sheet,address,kind,input){
 const a=String(address).trim().toUpperCase();if(!/^[A-Z]{1,3}[1-9]\d{0,5}$/.test(a))throw Error('Enter a single existing cell address (e.g. B2).');
 const col=a.match(/^[A-Z]+/)[0].split('').reduce((n,c)=>n*26+c.charCodeAt(0)-64,0),row=Number(a.match(/\d+$/)[0]);
 if(col>500||row>50000||col>sheet.columnCount||row>sheet.rowCount||sheet.sheetProtection?.sheet)throw Error('Cell outside editable range or protected sheet.');
 const cell=sheet.getCell(a);if(cell.isMerged||cell.value===null||cell.value===undefined||!['string','number','boolean'].includes(typeof cell.value))throw Error('Only existing plain text, number and boolean cells may be replaced. Formulas, merges, dates and other special cells are protected.');
 const raw=String(input);let value;if(kind==='text'){if(raw.length>32767||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(raw))throw Error('Invalid or oversized cell text.');value=raw;}else if(kind==='number'){if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())||!Number.isFinite(Number(raw)))throw Error('Enter a finite number.');value=Number(raw);}else if(kind==='boolean'){if(!/^(true|false)$/i.test(raw.trim()))throw Error('Enter TRUE or FALSE.');value=raw.trim().toLowerCase()==='true';}else throw Error('Invalid value type');
 return {cell,address:a,value};
}

export function replacePlainCell(sheet,address,kind,input){const p=preparePlainCell(sheet,address,kind,input);p.cell.value=p.value;return p.value;}
// Validate the complete edit list before changing any cell. No partial edits on invalid input.
export function replacePlainCells(sheet,edits){
 if(!Array.isArray(edits)||!edits.length||edits.length>100)throw Error('Choose 1–100 cell edits.');
 const seen=new Set(),prepared=[];let chars=0;
 for(const e of edits){if(!e||typeof e.address!=='string'||typeof e.kind!=='string'||typeof e.value!=='string')throw Error('Invalid cell edit.');chars+=e.value.length;if(chars>250000)throw Error('Edit text limit exceeded.');const p=preparePlainCell(sheet,e.address,e.kind,e.value);if(seen.has(p.address))throw Error('Duplicate cell address: '+p.address);seen.add(p.address);prepared.push(p);}
 for(const p of prepared)p.cell.value=p.value;
 return prepared.length;
}
// Tab-separated lines preserve literal identifiers and spaces, without executing formulas.
export function parseCellEdits(text){
 const lines=String(text).split(/\r?\n/).filter(l=>l.trim());if(!lines.length||lines.length>100||String(text).length>260000)throw Error('Enter 1–100 tab-separated edits.');
 return lines.map(line=>{const i=line.indexOf('\t'),j=line.indexOf('\t',i+1);if(i<1||j<=i+1)throw Error('Use address, type, value separated by tabs.');return {address:line.slice(0,i).trim(),kind:line.slice(i+1,j).trim().toLowerCase(),value:line.slice(j+1)};});
}

// Patch only selected worksheet XML instead of serializing the entire workbook.
// XML parts outside the edited worksheet, shared string count, and calc settings are retained.
const sheetNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main',relNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkgNS='http://schemas.openxmlformats.org/package/2006/relationships';
function readXML(text){if(typeof text!=='string'||text.length>30e6||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Unsupported XML content.');const d=new DOMParser().parseFromString(text,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('Invalid workbook XML.');return d;}
const elements=(d,ns,name)=>Array.from(d.getElementsByTagNameNS(ns,name));
export async function patchWorkbookCells(zip,worksheetName,edits){
 const read=async p=>{const e=zip.file(p);if(!e)throw Error('Missing workbook part: '+p);return readXML(await e.async('string'));};
 const workbook=await read('xl/workbook.xml'),rels=await read('xl/_rels/workbook.xml.rels');
 const matches=elements(workbook,sheetNS,'sheet').filter(e=>e.getAttribute('name')===worksheetName);if(matches.length!==1)throw Error('Worksheet mapping not found.');const rid=matches[0].getAttributeNS(relNS,'id');const rel=elements(rels,pkgNS,'Relationship').filter(e=>e.getAttribute('Id')===rid);if(rel.length!==1||rel[0].getAttribute('TargetMode')==='External'||!rel[0].getAttribute('Type')?.endsWith('/worksheet'))throw Error('Invalid worksheet relationship.');const target=rel[0].getAttribute('Target');const path=target.startsWith('/xl/')?target.slice(1):'xl/'+target;if(!/^xl\/worksheets\/sheet\d+\.xml$/.test(path))throw Error('Unsupported worksheet target.');
 const doc=await read(path);if(elements(doc,sheetNS,'sheetProtection').length)throw Error('Protected worksheet.');const lookup=new Map();for(const c of elements(doc,sheetNS,'c')){const a=c.getAttribute('r');if(lookup.has(a))throw Error('Duplicate worksheet cell.');lookup.set(a,c);}
 let sharedRemoved=0;const planned=[];for(const e of edits){const a=e.address.trim().toUpperCase(),c=lookup.get(a);if(!c||elements(c,sheetNS,'f').length||!['s','inlineStr','str','n','b',''].includes(c.getAttribute('t')??''))throw Error('Unsupported XML cell: '+a);if(c.getAttribute('t')==='s')sharedRemoved++;planned.push({c,e});}
 for(const {c,e} of planned){for(const child of Array.from(c.children))if(child.namespaceURI===sheetNS&&['v','is'].includes(child.localName))child.remove();if(e.kind==='text'){c.setAttribute('t','inlineStr');const is=doc.createElementNS(sheetNS,'is'),t=doc.createElementNS(sheetNS,'t');t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');t.textContent=e.value;is.append(t);c.prepend(is);}else{c.setAttribute('t',e.kind==='boolean'?'b':'n');const v=doc.createElementNS(sheetNS,'v');v.textContent=e.kind==='boolean'?(e.value.trim().toLowerCase()==='true'?'1':'0'):String(Number(e.value));c.prepend(v);}}
 const serialize=d=>new XMLSerializer().serializeToString(d);let shared=null;if(sharedRemoved){shared=await read('xl/sharedStrings.xml');const root=shared.documentElement;if(root.hasAttribute('count')){const n=Number(root.getAttribute('count'));if(!Number.isSafeInteger(n)||n<sharedRemoved)throw Error('Invalid shared string count.');root.setAttribute('count',String(n-sharedRemoved));}}
 let calc=elements(workbook,sheetNS,'calcPr')[0];if(!calc){calc=workbook.createElementNS(sheetNS,'calcPr');const after=Array.from(workbook.documentElement.children).find(e=>['oleSize','customWorkbookViews','pivotCaches','smartTagPr','smartTagTypes','webPublishing','fileRecoveryPr','webPublishObjects','extLst'].includes(e.localName));workbook.documentElement.insertBefore(calc,after??null);}calc.setAttribute('fullCalcOnLoad','1');calc.setAttribute('forceFullCalc','1');
 zip.file(path,serialize(doc));zip.file('xl/workbook.xml',serialize(workbook));if(shared)zip.file('xl/sharedStrings.xml',serialize(shared));return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
}

// ExcelJS expects standard unprefixed spreadsheet elements. Normalize only a temporary
// read copy when a valid prefixed workbook is encountered; do not touch the source ZIP.
export async function normalizePrefixedWorkbook(bytes,Zip){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rels='http://schemas.openxmlformats.org/package/2006/relationships',ct='http://schemas.openxmlformats.org/package/2006/content-types',xmlns='http://www.w3.org/2000/xmlns/';
 if(!Zip?.loadAsync||bytes.byteLength>10e6)throw Error('Workbook exceeds compatibility limit');
 const z=await Zip.loadAsync(bytes),entries=Object.values(z.files).filter(e=>!e.dir);if(entries.length>2048||entries.reduce((n,e)=>n+(e._data?.uncompressedSize||0),0)>100e6)throw Error('Workbook archive exceeds compatibility limit');
 let changed=false;
 for(const e of entries){if(!/^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/(?:workbook\.xml|styles\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/sheet[^/]+\.xml))$/.test(e.name))continue;
  if(e.unsafeOriginalName&&e.unsafeOriginalName!==e.name)throw Error('Invalid workbook path');if(e._data?.uncompressedSize>20e6)throw Error('Workbook XML exceeds compatibility limit');const text=await e.async('string');if(text.length>20e6||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Unsupported workbook XML');
  const d=new DOMParser().parseFromString(text,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('Invalid workbook XML');const nodes=[...d.getElementsByTagName('*')].filter(n=>n.prefix&&[ns,rels,ct].includes(n.namespaceURI));if(!nodes.length)continue;
  for(const old of nodes){const fresh=d.createElementNS(old.namespaceURI,old.localName);for(const a of [...old.attributes]){if(a.namespaceURI===xmlns&&a.localName===old.prefix)continue;if(a.namespaceURI)fresh.setAttributeNS(a.namespaceURI,a.name,a.value);else fresh.setAttribute(a.name,a.value);}while(old.firstChild)fresh.append(old.firstChild);old.replaceWith(fresh);}
  z.file(e.name,new XMLSerializer().serializeToString(d));changed=true;
 }
 return changed?z.generateAsync({type:'uint8array',compression:'DEFLATE'}):null;
}

// After the caller has recorded undo, reuse an already rectangular working grid.
export function preparePasteGrid(rows,height,cols){
 if(!Number.isSafeInteger(height)||!Number.isSafeInteger(cols)||height<rows.length||height<1||height>50000||cols<1||cols>500||height*cols>500000||rows.some(r=>r.length>cols))throw Error('Invalid paste dimensions.');
 const dense=row=>{if(row?.length!==cols)return false;for(const value of row)if(value==null)return false;return true;};
 if(height===rows.length&&rows.every(dense))return rows;
 return Array.from({length:height},(_,r)=>dense(rows[r])?rows[r]:Array.from({length:cols},(_,c)=>rows[r]?.[c]??''));
}
// In-memory undo/redo, bounded by total cells and text length, not just number of entries.
export function createWorkingHistory(maxEntries=12,maxCells=500000,maxChars=5000000){
 const back=[],forward=[];
 const capture=(rows,formulas,formats=new Map(),widths=new Map(),merges=[],rowHeights=new Map())=>{let cells=0,chars=0;for(const r of rows){cells+=r.length;for(const v of r)chars+=String(v??'').length;if(cells>maxCells||chars>maxChars)return null;}for(const v of formulas.values())chars+=String(v).length;if(chars>maxChars)return null;return {rows:rows.map(r=>r.slice()),formulas:new Map(formulas),formats:new Map([...formats].map(([k,v])=>[k,{...v}])),widths:new Map(widths),rowHeights:new Map(rowHeights),merges:merges.map(x=>({...x})),cells,chars};};
 const put=(stack,state)=>{if(!state){stack.length=0;return;}stack.push(state);while(stack.length>maxEntries||stack.reduce((n,s)=>n+s.cells,0)>maxCells||stack.reduce((n,s)=>n+s.chars,0)>maxChars)stack.shift();};
 const move=(from,to,rows,formulas,formats,widths,merges,rowHeights)=>{if(!from.length)return null;const target=from.pop();put(to,capture(rows,formulas,formats,widths,merges,rowHeights));return target;};
 return {push(rows,formulas,formats,widths,merges,rowHeights){forward.length=0;put(back,capture(rows,formulas,formats,widths,merges,rowHeights));},undo:(r,f,s,w,m,h)=>move(back,forward,r,f,s,w,m,h),redo:(r,f,s,w,m,h)=>move(forward,back,r,f,s,w,m,h),clear(){back.length=forward.length=0;}};
}
// Explicit export of a restricted local formula subset. Imported cell strings never become formulas.
// Values-only export remains available for formulas outside this interoperable subset.
export function validateWorkingFormulaExpression(expr,sheetNames=[]){
 if(typeof expr!=='string'||!/^=.{1,250}$/.test(expr))throw Error('Invalid working formula.');
 const safeFns=new Set(['SUM','AVERAGE','MIN','MAX','COUNT','COUNTA','COUNTIF','SUMIF','ROUND','ROUNDUP','ROUNDDOWN','ABS','IF','AND','OR','NOT','IFERROR','PRODUCT','MOD','SQRT','LEN','LEFT','RIGHT','MID','TRIM','LOWER','UPPER','CONCATENATE','DATE','YEAR','MONTH','DAY','DAYS','EDATE','EOMONTH','LOG','LOG10','SIN','COS','TAN','RADIANS','DEGREES','PI']);
 let plain=expr.slice(1).replace(/"(?:[^"]|"")*"/g,'""');if(plain.includes('!')){plain=plain.replace(/(?:'((?:[^'\[\]!:]|'')+)'|([A-Za-z_][A-Za-z_0-9.]*))!\s*(?=\$?[A-Za-z]{1,3}\$?[1-9]\d*)/g,(m,quoted,bare)=>{const name=(quoted!==undefined?quoted.replace(/''/g,"'"):bare).toLowerCase();if(!sheetNames.some(s=>s.toLowerCase()===name))throw Error('Unknown worksheet in export formula.');return '';});}if(!/^[\w\s$.,"+*/^%&()=<>:-]+$/.test(plain)||/\b(?:[A-Z_][A-Z0-9_.]*)\s*\(/gi.test(plain)&&[...plain.matchAll(/\b([A-Z_][A-Z0-9_.]*)\s*\(/gi)].some(m=>!safeFns.has(m[1].toUpperCase())))throw Error('Formula is outside the supported Excel export subset. Use Save XLSX for values only.');
 return true;
}
// Formula activation is explicit and only copies actual formula cells, never text beginning with '='.
export function importWorkingFormulas(sheet,rows,sheetNames,budget){
 const formulas=new Map();let skipped=0;
 sheet.eachRow({includeEmpty:false},(row,i)=>row.eachCell({includeEmpty:false},(cell,j)=>{
  if(isWorkingMergeAlias(cell))return;const v=cell.value;if(!v||typeof v!=='object'||!('formula' in v||'sharedFormula' in v))return;
  if(i<=1||i>rows.length||j>(rows[i-1]?.length||0)||budget.remaining<=0||typeof v.formula!=='string'){skipped++;return;}
  const expr='='+v.formula;try{validateWorkingFormulaExpression(expr,sheetNames);}catch{skipped++;return;}
  formulas.set((i-1)+':'+(j-1),expr);budget.remaining--;
 }));return {formulas,skipped};
}
function populateWorkingFormulaSheet(w,name,rows,formulas,widths,formats,sheetNames=[],merges=[],freeze={rows:1,cols:0},rowHeights=new Map()){
 validateWorkingMerges(rows,formulas,merges);
 if(!rows.length||!(formulas instanceof Map)||formulas.size>300)throw Error('Invalid working worksheet.');

 const validated=[];
 for(const [key,expr] of formulas){const [r,c]=key.split(':').map(Number),value=rows[r]?.[c];if(!/^\d+:\d+$/.test(key)||!rows[r]||c>=rows[r].length||!/^=.{1,250}$/.test(expr)||String(value).startsWith('#ERROR:')||!['number','boolean','string'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value))throw Error('Resolve invalid formulas before exporting, or use Save XLSX for values only.');
  validateWorkingFormulaExpression(expr,sheetNames);
  validated.push([r,c,expr.slice(1),value]);}
 const s=w.addWorksheet(name);
 // Convert ordinary numeric strings only on explicit formula export; preserve identifiers with leading zeros.
 const value=v=>typeof v==='number'||typeof v==='boolean'?v:typeof v==='string'&&/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v)&&v.replace(/[-.]/g,'').length<=15&&Number.isFinite(Number(v))?Number(v):String(v??'');
 rows.forEach((r,i)=>s.addRow(r.map((v,c)=>{const fmt=formats.get(i+':'+c)?.numFmt;return i?(['yyyy-mm-dd','dd/mm/yyyy'].includes(fmt)&&!formulas.has(i+':'+c)?workingNativeDate(v)||value(v):value(v)):String(v??'');})));for(const [r,c,formula,result] of validated)s.getCell(r+1,c+1).value={formula,result};for(const [c,px] of widths)if(Number.isInteger(c)&&c>=0&&c<500&&Number.isFinite(px))s.getColumn(c+1).width=Math.min(70,Math.max(8,(px-5)/7));applyWorkingFormats(s,formats);applyWorkingMerges(s,merges);applyWorkingRowHeights(s,rowHeights,rows.length);const pane=normalizeWorkingFreeze(freeze,rows);s.views=[pane.rows||pane.cols?{state:'frozen',xSplit:pane.cols,ySplit:pane.rows}:{state:'normal'}];return s;}
export async function workingFormulaWorkbook(rows,formulas,Workbook,widths=new Map(),formats=new Map()){const w=new Workbook();populateWorkingFormulaSheet(w,'Working sheet',rows,formulas,widths,formats);w.calcProperties.fullCalcOnLoad=true;return w.xlsx.writeBuffer();}
export async function workingBookWorkbook(sheets,Workbook){if(!(sheets instanceof Map)||!sheets.size||sheets.size>10)throw Error('Invalid working workbook.');const names=[...sheets.keys()];let cells=0,formulas=0;const w=new Workbook();for(const [name,s] of sheets){cells+=s.rows.reduce((n,r)=>n+r.length,0);formulas+=s.formulas.size;if(cells>500000||formulas>300)throw Error('Working workbook size limit reached.');const sheet=populateWorkingFormulaSheet(w,name,s.rows,s.formulas,s.widths||new Map(),s.formats||new Map(),names,s.merges||[],s.freeze,s.rowHeights);const rules=s.liveMatchRules||(s.liveMatchRule?[s.liveMatchRule]:[]);if(rules.length>5)throw Error('Maximum five conditional rules per sheet.');for(const [i,item] of rules.entries()){const rule=workingNativeConditionalRule(s.rows,s.formats||new Map(),item);rule.rules[0].priority=i+1;sheet.addConditionalFormatting(rule);}}w.calcProperties.fullCalcOnLoad=true;return w.xlsx.writeBuffer();}


// Explicitly formatted ISO calendar dates become native dates on XLSX export.
// Keep other strings (including identifiers and invalid dates) unchanged.
export function workingNativeDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-03-01'||value>'9999-12-31')return null;
 const d=new Date(value+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value?d:null;
}
// A finite, whole-day Excel serial after the fictitious 1900 leap day.
export function workingSerialDateText(value){
 if(typeof value!=='number'||!Number.isInteger(value)||value<61||value>2958465)return null;
 return new Date(Date.UTC(1899,11,30)+value*86400000).toISOString().slice(0,10);
}
export function workingDateText(value){return value instanceof Date&&Number.isFinite(value.getTime())&&value.getUTCHours()===0&&value.getUTCMinutes()===0&&value.getUTCSeconds()===0&&value.getUTCMilliseconds()===0&&workingNativeDate(value.toISOString().slice(0,10))?value.toISOString().slice(0,10):null;}
// Formatting is deliberately restricted to local, non-executable cell properties.
export function normalizeWorkingFormat(value={}){
 const result={};for(const k of ['bold','italic','underline','strike'])if(value[k]===true)result[k]=true;
 for(const k of ['color','fill'])if(/^#[0-9a-f]{6}$/i.test(value[k]||''))result[k]=value[k].toUpperCase();
 if(['left','center','right'].includes(value.align))result.align=value.align;
 if(['top','middle','bottom'].includes(value.vertical))result.vertical=value.vertical;
 if(value.border===true)result.border=true;else if(Array.isArray(value.borderSides)){const sides=['top','right','bottom','left'].filter(x=>value.borderSides.includes(x));if(sides.length===4)result.border=true;else if(sides.length)result.borderSides=sides;}
 if(result.border||result.borderSides){if(['medium','thick','dashed','dotted','double'].includes(value.borderStyle))result.borderStyle=value.borderStyle;if(/^#[0-9a-f]{6}$/i.test(value.borderColor||'')&&value.borderColor.toUpperCase()!=='#64748B')result.borderColor=value.borderColor.toUpperCase();}
 if(Number.isFinite(value.fontSize)&&value.fontSize>=8&&value.fontSize<=72)result.fontSize=value.fontSize;
 if(value.wrap===true)result.wrap=true;
 if(['Arial','Calibri','Aptos','Times New Roman','Verdana','Tahoma','Courier New'].includes(value.fontFamily))result.fontFamily=value.fontFamily;
 if(['0','0.00','#,##0','#,##0.00','0%','0.00%','\"RM\" #,##0.00','yyyy-mm-dd','dd/mm/yyyy'].includes(value.numFmt))result.numFmt=value.numFmt;return result;
}
export function applyWorkingFormats(sheet,formats){
 if(!(formats instanceof Map)||formats.size>5000)throw Error('Invalid cell formatting collection.');
 for(const [key,raw] of formats){if(!/^\d+:\d+$/.test(key))continue;const [r,c]=key.split(':').map(Number);if(r>=50000||c>=500)continue;const f=normalizeWorkingFormat(raw),cell=sheet.getCell(r+1,c+1);
 if(f.bold||f.italic||f.underline||f.strike||f.color||f.fontSize||f.fontFamily)cell.font={...cell.font,bold:!!f.bold,italic:!!f.italic,underline:!!f.underline,strike:!!f.strike,...(f.fontFamily?{name:f.fontFamily}:{}),...(f.color?{color:{argb:'FF'+f.color.slice(1)}}:{}),...(f.fontSize?{size:f.fontSize}:{})};
 if(f.fill)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+f.fill.slice(1)}};if(f.align||f.wrap||f.vertical)cell.alignment={...cell.alignment,...(f.align?{horizontal:f.align}:{}),...(f.wrap?{wrapText:true}:{}),...(f.vertical?{vertical:f.vertical}:{})};if(f.border||f.borderSides){const side={style:f.borderStyle||'thin',color:{argb:'FF'+(f.borderColor||'#64748B').slice(1)}};cell.border=Object.fromEntries((f.border?['top','right','bottom','left']:f.borderSides).map(k=>[k,{...side,color:{...side.color}}]));}if(f.numFmt&&(!['yyyy-mm-dd','dd/mm/yyyy'].includes(f.numFmt)||cell.value instanceof Date||workingSerialDateText(cell.value?.result)!==null))cell.numFmt=f.numFmt;}
}

// Import only a bounded, explicitly supported subset of spreadsheet formatting.
// Never copy external links, formula objects, embedded objects or arbitrary style XML.
export function importWorkingStyles(sheet, rows, limit=5000){
 const formats=new Map(),widths=new Map();let omitted=0;
 const rgb=c=>typeof c?.argb==='string'&&/^(?:FF)?[0-9a-f]{6}$/i.test(c.argb)?'#'+c.argb.slice(-6):'';
 for(let j=0;j<(rows[0]?.length||0);j++){const w=sheet.getColumn(j+1).width;if(typeof w==='number'&&Number.isFinite(w)&&w>0)widths.set(j,Math.max(60,Math.min(480,Math.round(w*7+5))));}
 sheet.eachRow({includeEmpty:false},(row,i)=>row.eachCell({includeEmpty:true},(cell,j)=>{
  if(i>rows.length||j>(rows[i-1]?.length||0))return;
  const f=cell.font||{},fill=cell.fill||{},a=cell.alignment||{};
  const supportedSides=['top','right','bottom','left'].filter(side=>['thin','medium','thick','dashed','dotted','double'].includes(cell.border?.[side]?.style));const firstBorder=cell.border?.[supportedSides[0]];const uniform=supportedSides.every(side=>cell.border[side].style===firstBorder.style&&rgb(cell.border[side].color)===rgb(firstBorder.color));
  const fmt=normalizeWorkingFormat({bold:f.bold===true,italic:f.italic===true,underline:f.underline===true||f.underline==='single',strike:f.strike===true,fontFamily:f.name,color:rgb(f.color),fill:fill.type==='pattern'&&fill.pattern==='solid'?rgb(fill.fgColor):'',align:a.horizontal,vertical:a.vertical,borderSides:uniform?supportedSides:supportedSides.filter(side=>cell.border[side].style==='thin'),borderStyle:uniform?firstBorder?.style:'',borderColor:uniform?rgb(firstBorder?.color):'',fontSize:f.size,wrap:a.wrapText,numFmt:workingDateText(cell.value)?(cell.numFmt==='dd/mm/yyyy'?'dd/mm/yyyy':'yyyy-mm-dd'):cell.numFmt});
  if(Object.keys(fmt).length){if(formats.size<limit)formats.set((i-1)+':'+(j-1),fmt);else omitted++;}
 }));return {formats,widths,omitted};
}

// Present supported numeric formats without altering the cell's stored value or identifiers.
export function displayWorkingValue(value,format={}){
 const raw=String(value??''),fmt=normalizeWorkingFormat(format).numFmt;
 if(['yyyy-mm-dd','dd/mm/yyyy'].includes(fmt)){const iso=workingNativeDate(raw)?raw:workingSerialDateText(value);return iso?(fmt==='dd/mm/yyyy'?iso.slice(8,10)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4):iso):raw;}
 if(!fmt||!/^[-]?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)||raw.replace(/[-.]/g,'').length>15)return raw;
 const n=Number(raw);if(!Number.isFinite(n))return raw;
 const percent=fmt.endsWith('%'),currency=fmt.startsWith('"RM"'),decimals=fmt.includes('.00')?2:0;
 const text=new Intl.NumberFormat('en-US',{useGrouping:fmt.includes(','),minimumFractionDigits:decimals,maximumFractionDigits:decimals,style:percent?'percent':'decimal'}).format(n);
 return currency?'RM '+text:text;
}

// Parse a single cell address for navigation within the currently loaded worksheet.
export function workingCellAddress(value,rows,cols){
 const match=/^\$?([A-Z]{1,3})\$?([1-9]\d{0,4})$/i.exec(String(value).trim());
 if(!match||!Number.isSafeInteger(rows)||!Number.isSafeInteger(cols))throw Error('Enter a cell address, e.g. C25.');
 const c=[...match[1].toUpperCase()].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1,r=Number(match[2])-1;
 if(r>=rows||c>=cols)throw Error('Cell is outside the current worksheet.');return {r,c};
}

// Search displayed or raw cell values without changing the working sheet. Wrap once.
export function findWorkingCell(rows,query,{after=null,read=(r,c)=>rows[r]?.[c],reverse=false,exact=false}={}){
 if(typeof query!=='string'||!query.trim()||query.length>200)throw Error('Enter 1–200 search characters.');
 const height=rows.length,width=rows[0]?.length||0,total=height*width;if(!total)return null;if(total>500000)throw Error('Search exceeds the working-sheet size limit.');
 const needle=query.toLowerCase(),start=after&&Number.isInteger(after.r)&&Number.isInteger(after.c)&&after.r>=0&&after.r<height&&after.c>=0&&after.c<width?after.r*width+after.c:reverse?0:total-1,step=reverse?-1:1;
 for(let i=1;i<=total;i++){const index=(start+step*i+total)%total,r=Math.floor(index/width),c=index%width,value=String(read(r,c)??'').toLowerCase();if(exact?value===needle:value.includes(needle))return {r,c};}return null;
}

// Case-insensitive literal replacement of stored plain cell text, never formula output.
// Plan atomically before touching history. Replacement text is literal, not a regex replacement.
export function planWorkingReplace(rows,formulas,query,replacement,{exact=false,only=null}={}){
 if(typeof query!=='string'||!query.trim()||query.length>200)throw Error('Enter 1–200 search characters.');
 if(typeof replacement!=='string'||replacement.length>32767)throw Error('Replacement exceeds the cell text limit.');
 const width=rows[0]?.length||0;if(rows.length*width>500000)throw Error('Replacement exceeds the working-sheet limit.');
 const literal=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu'),changes=[];let skipped=0,totalChars=0;
 for(let r=0;r<rows.length;r++)for(let c=0;c<width;c++){
  if(only&&(only.r!==r||only.c!==c))continue;
  const old=String(rows[r]?.[c]??'');if(!old)continue;
  const match=exact?old.toLowerCase()===query.toLowerCase():literal.test(old);literal.lastIndex=0;if(!match)continue;
  if(formulas.has(r+':'+c)){skipped++;continue;}
  const value=exact?replacement:old.replace(literal,()=>replacement);literal.lastIndex=0;
  if(value===old)continue;if(value.length>32767)throw Error('A replacement exceeds the 32,767 character cell limit.');
  totalChars+=value.length;if(changes.length>=10000||totalChars>10000000)throw Error('Replace up to 10,000 cells and 10 million characters at once.');
  changes.push({r,c,value});
 }
 return {changes,skipped};
}

// Search all working sheets in tab order, starting immediately after the active cell.
export function findAcrossWorkingSheets(book,current,query,{after=null,reverse=false,exact=false,read=(s,r,c)=>s.rows[r]?.[c]}={}){
 if(typeof query!=='string'||!query.trim()||query.length>200)throw Error('Enter 1–200 search characters.');
 const sheets=[...book].map(([name,state])=>({name,state,width:state.rows[0]?.length||0,height:state.rows.length})).filter(s=>s.width&&s.height);
 const total=sheets.reduce((n,s)=>n+s.width*s.height,0);if(!total)return null;if(total>500000)throw Error('Search exceeds the working workbook limit.');
 let index=sheets.findIndex(s=>s.name===current);if(index<0)index=0;
 const start=sheets.slice(0,index).reduce((n,s)=>n+s.width*s.height,0),sheet=sheets[index];
 const valid=after&&Number.isInteger(after.r)&&Number.isInteger(after.c)&&after.r>=0&&after.r<sheet.height&&after.c>=0&&after.c<sheet.width;
 const origin=start+(valid?after.r*sheet.width+after.c:reverse?sheet.width*sheet.height:-1),step=reverse?-1:1,needle=query.toLowerCase();
 for(let i=1;i<=total;i++){let n=((origin+step*i)%total+total)%total;for(const s of sheets){const count=s.width*s.height;if(n>=count){n-=count;continue;}const r=Math.floor(n/s.width),c=n%s.width,value=String(read(s.state,r,c)??'').toLowerCase();if(exact?value===needle:value.includes(needle))return {name:s.name,r,c};break;}}
 return null;
}

// Plan an atomic formatting-only change for a bounded rectangle. Values/formulas are untouched.
export function planWorkingRangeFormat(rows,formats,address,style,patch=false){
 if(!(formats instanceof Map)||!Array.isArray(rows)||!rows.length)throw Error('Open or create a worksheet first.');
 const parts=String(address).trim().split(':');if(parts.length>2||parts.some(x=>!x.trim()))throw Error('Enter a range such as B2:D10.');
 const a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1]??parts[0],rows.length,rows[0].length);
 const r0=Math.min(a.r,b.r),r1=Math.max(a.r,b.r),c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c),count=(r1-r0+1)*(c1-c0+1);
 if(count>5000)throw Error('Select up to 5,000 cells at a time.');
 const f=normalizeWorkingFormat(style),next=new Map(formats);
 for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){if(c>=rows[r].length)throw Error('Range includes an unavailable cell.');const k=r+':'+c,applied=patch?normalizeWorkingFormat({...formats.get(k),...style}):f;if(Object.keys(applied).length)next.set(k,{...applied});else next.delete(k);}
 if(next.size>5000)throw Error('Maximum 5,000 formatted cells per sheet.');return {formats:next,count};
}

// Apply a snapshot of a condition as ordinary, exportable formatting. No formulas or values are modified.
export function planWorkingMatchingFormat(rows,formats,address,rule,target,fill,previewOnly=false){
 if(!rows?.length||!rows[0]?.length||!(formats instanceof Map))throw Error('Open or create a worksheet first.');
 if(!['gt','lt','number-equals','contains','text-equals','blank','nonblank'].includes(rule))throw Error('Choose a valid condition.');
 const color=normalizeWorkingFormat({fill}).fill;if(!color)throw Error('Choose a valid fill colour.');
 const text=String(target??'').trim(),numeric=['gt','lt','number-equals'].includes(rule),numberValue=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v.trim())&&v.trim().replace(/[-.]/g,'').length<=15&&Number.isFinite(Number(v))?Number(v):null;
 if(numeric&&numberValue(text)===null)throw Error('Enter a valid numeric comparison.');
 if(['contains','text-equals'].includes(rule)&&(!text||text.length>200))throw Error('Enter comparison text up to 200 characters.');
 const parts=String(address).trim().split(':');if(parts.length>2||parts.some(x=>!x.trim()))throw Error('Enter a range such as B2:D10.');
 const a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1]??parts[0],rows.length,rows[0].length);
 const r0=Math.min(a.r,b.r),r1=Math.max(a.r,b.r),c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c);if((r1-r0+1)*(c1-c0+1)>5000)throw Error('Select up to 5,000 cells at a time.');
 const next=new Map(formats),matched=new Set(),comparison=numberValue(text),folded=text.toLowerCase();let count=0;
 for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){
  if(c>=rows[r].length)throw Error('Range includes an unavailable cell.');const k=r+':'+c,v=rows[r][c],raw=String(v??''),n=numeric?numberValue(v):null,t=comparison;const isDate=['yyyy-mm-dd','dd/mm/yyyy'].includes(formats.get(k)?.numFmt);
  const hit=numeric?!isDate&&n!==null&&(rule==='gt'?n>t:rule==='lt'?n<t:n===t):rule==='blank'?raw.trim()==='':rule==='nonblank'?raw.trim()!=='':rule==='contains'?raw.toLowerCase().includes(folded):raw.toLowerCase()===folded;
  if(hit){matched.add(k);if(!previewOnly)next.set(k,normalizeWorkingFormat({...formats.get(k),fill:color}));count++;}
 }
 if(next.size>5000)throw Error('Maximum 5,000 formatted cells per sheet.');return {formats:next,count,matched};
}

// Native Excel expression rule: relative anchor, literal-only comparison text.
// Excel uses native cell types (not the workspace's textual representation).
export function workingNativeConditionalRule(rows,formats,rule){
 const {address,rule:kind,target,fill}=rule;
 planWorkingMatchingFormat(rows,formats,address,kind,target,fill,true);
 const [a,b=a]=String(address).trim().split(':').map(x=>workingCellAddress(x,rows.length,rows[0].length));
 const r0=Math.min(a.r,b.r),c0=Math.min(a.c,b.c),r1=Math.max(a.r,b.r),c1=Math.max(a.c,b.c);
 const ref=workingMergeAddress({r0,c0,r1,c1}),cell=ref.split(':')[0],text=String(target??'').trim();
 if(/[\x00-\x1f\x7f]/.test(text))throw Error('Remove control characters from the conditional rule text before exporting.');const literal='"'+text.replace(/"/g,'""')+'"';let formula;
 if(['gt','lt','number-equals'].includes(kind)){
  // Dates are numeric in Excel. Refuse ambiguous native export rather than silently match dates.
  for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++)if(['yyyy-mm-dd','dd/mm/yyyy'].includes(formats.get(r+':'+c)?.numFmt))throw Error('Native numeric conditional rule includes date-formatted cells. Clear the live rule or choose a range without dates.');
  formula=`AND(ISNUMBER(${cell}),${cell}${{gt:'>',lt:'<','number-equals':'='}[kind]}${Number(text)})`;
 }else if(kind==='blank'||kind==='nonblank')formula=`LEN(TRIM(${cell}&""))${kind==='blank'?'=':'>'}0`;
 else if(kind==='contains')formula=`ISNUMBER(FIND(LOWER(${literal}),LOWER(${cell}&"")))`;
 else formula=`LOWER(${cell}&"")=LOWER(${literal})`;
 return {ref,rules:[{type:'expression',formulae:[`IFERROR(${formula},FALSE)`],style:{fill:{type:'pattern',pattern:'solid',fgColor:{argb:'FF'+fill.slice(1).toUpperCase()}}}}]};
}

// Fill a rectangular range with literal values from its first row/column.
// Reject live formula sources or destinations rather than silently overwrite or copy them.
export function planWorkingFill(rows,formulas,address,direction){
 if(!rows?.length||!rows[0]?.length||!(formulas instanceof Map))throw Error('Open or create a worksheet first.');
 if(!['down','right'].includes(direction))throw Error('Invalid fill direction.');
 const parts=String(address).trim().split(':');if(parts.length!==2||parts.some(p=>!p.trim()))throw Error('Enter a range such as B2:D10.');
 const a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1],rows.length,rows[0].length),r0=Math.min(a.r,b.r),r1=Math.max(a.r,b.r),c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c);
 if((r1-r0+1)*(c1-c0+1)>5000)throw Error('Select up to 5,000 cells at a time.');
 if(direction==='down'?r0===r1:c0===c1)throw Error('Select at least two '+(direction==='down'?'rows':'columns')+'.');
 const changes=[];let addedChars=0;
 for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){
  if(!rows[r]||c>=rows[r].length)throw Error('Range includes an unavailable cell.');
  if(formulas.has(r+':'+c))throw Error('Fill values cannot include live formulas. Choose a literal-only range.');
  if(direction==='down'?r===r0:c===c0)continue;
  const v=String((direction==='down'?rows[r0][c]:rows[r][c0])??'');
  if(v.length>32767)throw Error('Source exceeds the cell text limit.');
  if(v!==String(rows[r][c]??'')){addedChars+=v.length;if(addedChars>5000000)throw Error('Fill exceeds the history text limit.');changes.push({r,c,value:v});}
 }
 return {changes};
}

// Translate only tokens recognized by the bounded calculator. Quoted text, sheet
// names, numeric exponents and function names are never treated as references.
export function translateWorkingFormula(formula,dr,dc){
 if(typeof formula!=='string'||!formula.startsWith('=')||formula.length>251||![dr,dc].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=50000))throw Error('Invalid formula fill source.');
 const source=formula.slice(1),re=/\s*(?:((?:'(?:[^'\[\]!:]|'')+'|[A-Za-z_][A-Za-z_0-9.]*)!)(\$?[A-Za-z]{1,3}\$?[1-9]\d*)(?![A-Za-z0-9_.(])|((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)|("(?:[^"]|"")*")|(\$?[A-Za-z]{1,3}\$?[1-9]\d*)(?![A-Za-z0-9_.(])|([A-Za-z_][A-Za-z_0-9.]*)|(<=|>=|<>|[=<>+*/^%&(),:-]))/y;
 const shift=ref=>{const m=/^(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d*)$/.exec(ref);let col=[...m[2].toUpperCase()].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)+(m[1]?0:dc),row=Number(m[4])+(m[3]?0:dr);if(col<1||col>500||row<1||row>50000)throw Error('Shifted reference exceeds supported worksheet bounds.');let letters='';while(col){col--;letters=String.fromCharCode(65+col%26)+letters;col=Math.floor(col/26);}return m[1]+letters+m[3]+row;};
 let result='=',pos=0;while(pos<source.length){if(!source.slice(pos).trim()){result+=source.slice(pos);break;}re.lastIndex=pos;const m=re.exec(source);if(!m)throw Error('Unsupported formula syntax in fill source.');const prefix=m[0].match(/^\s*/)[0];result+=m[1]?prefix+m[1]+shift(m[2]):m[5]?prefix+shift(m[5]):m[0];pos=re.lastIndex;}
 if(result.length>251)throw Error('Shifted formula exceeds 250 characters.');return result;
}

// Explicit formula-only fill into blank destinations; plan before mutating.
export function planWorkingFormulaFill(rows,formulas,address,direction,available=300-formulas.size){
 if(!rows?.length||!rows[0]?.length||!(formulas instanceof Map)||!['down','right'].includes(direction))throw Error('Open a worksheet and choose a fill direction.');
 const parts=String(address).trim().split(':');if(parts.length!==2)throw Error('Enter a range such as C2:C10.');
 const a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1],rows.length,rows[0].length),r0=Math.min(a.r,b.r),r1=Math.max(a.r,b.r),c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c);
 const count=(r1-r0+1)*(c1-c0+1);if(r0===0||count>5000|| (direction==='down'?r0===r1:c0===c1))throw Error('Choose a data-cell range with at least two rows or columns in the fill direction.');
 const changes=[];for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){
 if(!rows[r]||c>=rows[r].length)throw Error('Range includes an unavailable cell.');
 const sr=direction==='down'?r0:r,sc=direction==='right'?c0:c,source=formulas.get(sr+':'+sc);if(!source)throw Error('Every source cell must contain a live formula.');
 if(r===sr&&c===sc)continue;
 if(formulas.has(r+':'+c)||String(rows[r][c]??'')!=='')throw Error('Formula fill requires blank destination cells; existing values and formulas are protected.');
 changes.push({r,c,formula:translateWorkingFormula(source,r-sr,c-sc)});if(changes.length>available)throw Error('Maximum 300 live formulas per workbook.');
 }return {changes};
}

// Fill one-dimensional integer sequences using two explicitly entered seeds.
// Reject identifier-like leading zeroes, formulas and nonblank destinations.
export function planWorkingNumberSeries(rows,formulas,address,direction){
 if(!rows?.length||!rows[0]?.length||!(formulas instanceof Map)||!['down','right'].includes(direction))throw Error('Open a worksheet and choose a series direction.');
 const parts=String(address).trim().split(':');if(parts.length!==2)throw Error('Enter a range such as B2:B10.');
 const a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1],rows.length,rows[0].length),r0=Math.min(a.r,b.r),r1=Math.max(a.r,b.r),c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c),down=direction==='down',count=down?r1-r0+1:c1-c0+1;
 if(r0===0||count<3||count>5000||(down?c0!==c1:r0!==r1))throw Error('Select one data column or row with 3–5,000 cells, including two starting integers.');
 const cell=i=>({r:r0+(down?i:0),c:c0+(down?0:i)}),values=[];
 for(let i=0;i<count;i++){const {r,c}=cell(i);if(!rows[r]||c>=rows[r].length)throw Error('Range includes an unavailable cell.');if(formulas.has(r+':'+c))throw Error('Number series cannot include live formulas.');const value=String(rows[r][c]??'');if(i<2){if(!/^(?:0|-?[1-9]\d*)$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error('First two cells must contain ordinary whole numbers (no leading zeroes).');values.push(BigInt(value));}else if(value!=='')throw Error('Number series requires blank destination cells.');}
 const step=values[1]-values[0],max=BigInt(Number.MAX_SAFE_INTEGER),changes=[];
 for(let i=2;i<count;i++){const v=values[0]+BigInt(i)*step;if(v>max||v< -max)throw Error('Number series exceeds the safe integer range.');changes.push({...cell(i),value:String(v)});}
 return {changes};
}

// Exact fixed-point decimals and ISO calendar dates, using the same blank-only policy.
export function planWorkingExtendedSeries(rows,formulas,address,direction,kind){
 if(!rows?.length||!rows[0]?.length||!(formulas instanceof Map)||!['down','right'].includes(direction)||!['decimal','date'].includes(kind))throw Error('Open a worksheet and choose a series type.');
 const parts=String(address).trim().split(':');if(parts.length!==2)throw Error('Enter a range such as B2:B10.');
 const a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1],rows.length,rows[0].length),r0=Math.min(a.r,b.r),r1=Math.max(a.r,b.r),c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c),down=direction==='down',count=down?r1-r0+1:c1-c0+1;
 if(r0===0||count<3||count>5000||(down?c0!==c1:r0!==r1))throw Error('Select one data column or row with 3–5,000 cells.');
 const cell=i=>({r:r0+(down?i:0),c:c0+(down?0:i)}),seeds=[];
 for(let i=0;i<count;i++){const {r,c}=cell(i);if(!rows[r]||c>=rows[r].length)throw Error('Range includes an unavailable cell.');if(formulas.has(r+':'+c))throw Error('Series cannot include live formulas.');const v=String(rows[r][c]??'');if(i<2)seeds.push(v);else if(v!=='')throw Error('Series requires blank destination cells.');}
 let values,format;
 if(kind==='decimal'){
  if(seeds.some(v=>! /^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(v)))throw Error('Enter ordinary decimals, up to 12 integer and 6 decimal digits, without leading zeroes.');
  const precision=Math.max(...seeds.map(v=>v.split('.')[1]?.length||0)),scale=10n**BigInt(precision);
  values=seeds.map(v=>{const [whole,fraction='']=v.replace(/^-/,'').split('.');return (BigInt(whole)*scale+BigInt(fraction.padEnd(precision,'0')||'0'))*(v.startsWith('-')?-1n:1n);});
  format=v=>{const n=v<0n?-v:v;if(n>BigInt(Number.MAX_SAFE_INTEGER)||n/scale>=1000000000000n)throw Error('Decimal series exceeds supported precision or magnitude.');return (v<0n?'-':'')+String(n/scale)+(precision?'.'+String(n%scale).padStart(precision,'0'):'');};
 }else{
  values=seeds.map(v=>{if(!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(v))throw Error('Enter dates as YYYY-MM-DD.');const n=Date.parse(v+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==v)throw Error('Enter valid calendar dates.');return BigInt(n/86400000);});
  format=v=>{const date=new Date(Number(v)*86400000),year=date.getUTCFullYear();if(!Number.isFinite(year)||year<1000||year>9999)throw Error('Date series exceeds supported years 1000–9999.');return date.toISOString().slice(0,10);};
 }
 const step=values[1]-values[0],changes=[];for(let i=2;i<count;i++)changes.push({...cell(i),value:format(values[0]+BigInt(i)*step)});return {changes};
}

// A bounded rectangular snapshot for local range export and atomic content clearing.
export function workingRangeContents(rows,formulas,address){
 if(!rows?.length||!rows[0]?.length||!(formulas instanceof Map))throw Error('Open or create a worksheet first.');
 const parts=String(address).trim().split(':');if(parts.length>2||parts.some(p=>!p.trim()))throw Error('Enter a range such as B2:D10.');
 const a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1]??parts[0],rows.length,rows[0].length);
 const r0=Math.min(a.r,b.r),r1=Math.max(a.r,b.r),c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c);
 if((r1-r0+1)*(c1-c0+1)>5000)throw Error('Select up to 5,000 cells at a time.');
 let chars=0,formulaCount=0;const values=[],changes=[];
 for(let r=r0;r<=r1;r++){const line=[];for(let c=c0;c<=c1;c++){
  if(c>=rows[r]?.length||!rows[r])throw Error('Range includes an unavailable cell.');
  const value=String(rows[r][c]??''),formula=formulas.has(r+':'+c);chars+=value.length;if(chars>250000)throw Error('Range exceeds 250,000 characters.');line.push(value);
  if(formula)formulaCount++;if(value||formula)changes.push({r,c});
 }values.push(line);}
 return {values,changes,formulaCount};
}

// Export only the selected rectangle as values; formulas are not relocated or executed.
export async function workingRangeWorkbook(rows,formulas,address,Workbook,widths=new Map(),formats=new Map(),merges=[],rowHeights=new Map()){
 const plan=workingRangeContents(rows,formulas,address),parts=String(address).trim().split(':'),a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1]??parts[0],rows.length,rows[0].length),r0=Math.min(a.r,b.r),c0=Math.min(a.c,b.c);
 const layout=workingRangeMerges(rows,formulas,address,merges);const w=new Workbook(),s=w.addWorksheet('Selected range'),styles=new Map();
 for(let r=0;r<plan.values.length;r++){
  const line=plan.values[r].map((v,c)=>{const raw=rows[r0+r][c0+c],f=normalizeWorkingFormat(formats.get((r0+r)+':'+(c0+c)));if(Object.keys(f).length)styles.set(r+':'+c,f);
   if(['yyyy-mm-dd','dd/mm/yyyy'].includes(f.numFmt)){const d=workingNativeDate(v)??(formulas.has((r0+r)+':'+(c0+c))?workingNativeDate(workingSerialDateText(raw)):null);if(d)return d;}
   if(typeof raw==='number'&&Number.isFinite(raw)||typeof raw==='boolean')return raw;
   // Only explicitly numeric-formatted literal values are converted. Identifier text stays text.
   if(f.numFmt&&!['yyyy-mm-dd','dd/mm/yyyy'].includes(f.numFmt)&&/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v)&&v.replace(/[-.]/g,'').length<=15&&Number.isFinite(Number(v)))return Number(v);
   return v;
  });s.addRow(line);
 }
 for(let c=0;c<plan.values[0].length;c++){const px=widths.get(c0+c);if(Number.isFinite(px))s.getColumn(c+1).width=Math.min(70,Math.max(8,(px-5)/7));}applyWorkingFormats(s,styles);applyWorkingMerges(s,layout.merges);applyWorkingRowHeights(s,new Map([...rowHeights].filter(([r])=>r>=r0&&r<r0+plan.values.length).map(([r,h])=>[r-r0,h])),plan.values.length);return w.xlsx.writeBuffer();
}

// Local selection summary. Numeric text with leading zeros or over 15 digits is treated as an identifier, not a number.
export function workingRangeStatistics(rows,formulas,address){
 const {values}=workingRangeContents(rows,formulas,address);let count=0,numeric=0,sum=0,min=null,max=null;
 for(const row of values)for(const value of row){if(value.trim()!=='')count++;if(!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)||value.replace(/[-.]/g,'').length>15)continue;const n=Number(value);if(!Number.isFinite(n))continue;numeric++;sum+=n;min=min===null?n:Math.min(min,n);max=max===null?n:Math.max(max,n);}
 return {count,numeric,sum,average:numeric?sum/numeric:null,min,max};
}

// Copy a working sheet without sharing mutable rows, formatting, or undo history.
export function duplicateWorkingSheet(book,name){
 const source=book.get(name);if(!source)throw Error('Select a worksheet first.');if(book.size>=10)throw Error('Maximum 10 working worksheets.');
 const cells=s=>s.rows.length*(s.rows[0]?.length||0);if([...book.values()].reduce((n,s)=>n+cells(s),0)+cells(source)>500000)throw Error('Working workbook size limit reached.');
 if([...book.values()].reduce((n,s)=>n+s.formulas.size,0)+source.formulas.size>300)throw Error('Maximum 300 live formulas per workbook.');
 const names=new Set([...book.keys()].map(n=>n.toLowerCase()));let i=1,newName;do{const suffix=' Copy'+(i===1?'':' '+i);newName=name.slice(0,31-suffix.length)+suffix;i++;}while(names.has(newName.toLowerCase()));
 return {name:newName,state:{rows:source.rows.map(r=>r.slice()),formulas:new Map(source.formulas),formats:new Map([...source.formats].map(([k,v])=>[k,{...v}])),widths:new Map(source.widths),rowHeights:new Map(source.rowHeights),merges:(source.merges||[]).map(x=>({...x})),freeze:{...(source.freeze||{rows:0,cols:0})},...(source.liveMatchRule?{liveMatchRule:{...source.liveMatchRule}}:{}),...(source.liveMatchRules?{liveMatchRules:source.liveMatchRules.map(r=>({...r}))}:{}),history:createWorkingHistory()}};
}

// Rename working-sheet references without touching quoted text literals or inactive cell values.
export function renameWorkingSheet(book,oldName,newName){
 if(!(book instanceof Map)||!book.has(oldName))throw Error('Select a working worksheet.');
 newName=String(newName).trim();
 if(!newName||newName.length>31||/[\\/?*\[\]:!\x00-\x1f]/.test(newName)||newName.startsWith("'")||newName.endsWith("'")||newName.toLowerCase()==='history')throw Error('Use a valid supported worksheet name (1–31 characters; no !).');
 if([...book.keys()].some(n=>n!==oldName&&n.toLowerCase()===newName.toLowerCase()))throw Error('Worksheet name already exists.');
 if(oldName===newName)return book;
 const refName=/^[A-Za-z_][A-Za-z_0-9.]*$/.test(newName)?newName:"'"+newName.replace(/'/g,"''")+"'";
 const rewrite=expr=>{
  const result=expr.replace(/"(?:[^"]|"")*"|(?:'((?:[^'\[\]!:]|'')+)'|\b([A-Za-z_][A-Za-z_0-9.]*))!(?=\$?[A-Za-z]{1,3}\$?[1-9]\d*(?![A-Za-z0-9_.(]))/g,(token,quoted,bare)=>{
   if(token.startsWith('"'))return token;
   const name=quoted!==undefined?quoted.replace(/''/g,"'"):bare;
   return name.toLowerCase()===oldName.toLowerCase()?refName+'!':token;
  });
  if(result.length>251)throw Error('Renaming would exceed the live formula length limit. Choose a shorter name.');
  return result;
 };
 // Plan the whole rename before changing any state. Old undo snapshots use the old sheet names.
 return new Map([...book].map(([name,state])=>[name===oldName?newName:name,{...state,formulas:new Map([...state.formulas].map(([k,v])=>[k,rewrite(v)])),history:createWorkingHistory()}]));
}
export function moveWorkingSheet(book,name,delta){
 if(!(book instanceof Map)||!book.has(name)||![-1,1].includes(delta))throw Error('Invalid worksheet move.');
 const entries=[...book],i=entries.findIndex(([key])=>key===name),j=i+delta;
 if(j<0||j>=entries.length)return book;
 [entries[i],entries[j]]=[entries[j],entries[i]];return new Map(entries);
}

// Keep leading frozen indices visible while paging, without duplicates.
export function frozenWindowIndices(total,start,size,frozen){
 const indexes=[];for(let i=0;i<Math.min(total,start,frozen);i++)indexes.push(i);for(let i=start;i<Math.min(total,start+size);i++)indexes.push(i);return indexes;
}
// An explicit range crossing a hidden gap must not be inferred from a drag.
export function rangeCrossesWindow(a,b,frozen,start){return start>frozen&&Math.min(a,b)<frozen&&Math.max(a,b)>=start;}
// Reject deletion if another live formula explicitly refers to the sheet.
export function deleteWorkingSheet(book,name){
 if(!(book instanceof Map)||!book.has(name))throw Error('Select a working worksheet.');
 if(book.size<=1)throw Error('Keep at least one working worksheet.');
 for(const [other,state] of book){if(other===name)continue;for(const expr of state.formulas.values()){
 const tokens=expr.matchAll(/"(?:[^"]|"")*"|(?:'((?:[^'\[\]!:]|'')+)'|\b([A-Za-z_][A-Za-z_0-9.]*))!(?=\$?[A-Za-z]{1,3}\$?[1-9]\d*(?![A-Za-z0-9_.(]))/g);
 for(const token of tokens){if(token[0].startsWith('"'))continue;const ref=token[1]!==undefined?token[1].replace(/''/g,"'"):token[2];if(ref.toLowerCase()===name.toLowerCase())throw Error('Cannot delete: a live formula in '+other+' references this worksheet.');}
 }}
 return new Map([...book].filter(([key])=>key!==name).map(([key,state])=>[key,{...state,history:createWorkingHistory()}]));
}

// Private in-memory clipboard: calculated values and supported styles, never formula objects.
export function copyWorkingRange(rows,formulas,formats,address){
 const plan=workingRangeContents(rows,formulas,address),parts=String(address).trim().split(':'),a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1]??parts[0],rows.length,rows[0].length),r0=Math.min(a.r,b.r),c0=Math.min(a.c,b.c);
 return {values:plan.values,styles:plan.values.map((row,r)=>row.map((_,c)=>normalizeWorkingFormat(formats.get((r+r0)+':'+(c+c0))||{})))};
}
export function planWorkingRangePaste(rows,formulas,formats,address,clip,withStyles=true){
 if(!clip?.values?.length)throw Error('Copy a range first.');
 const a=workingCellAddress(address,rows.length,rows[0].length),height=clip.values.length,width=clip.values[0].length;
 if(!width||height*width>5000||a.r+height>rows.length||a.c+width>rows[0].length)throw Error('Copied range does not fit the current worksheet. Add rows or columns first.');
 const changes=[],next=new Map(formats);let chars=0;
 for(let r=0;r<height;r++)for(let c=0;c<width;c++){
  const ri=a.r+r,ci=a.c+c,k=ri+':'+ci;
  if(ci>=rows[ri].length||String(rows[ri][ci]??'')!==''||formulas.has(k))throw Error('Paste requires empty destination cells; no values were changed.');
  const value=String(clip.values[r][c]??'');chars+=value.length;changes.push({r:ri,c:ci,value});
  if(withStyles){const style=normalizeWorkingFormat(clip.styles?.[r]?.[c]||{});if(Object.keys(style).length)next.set(k,style);else next.delete(k);}
 }
 if(next.size>5000||chars>250000)throw Error('Paste exceeds the worksheet limit.');
 return {changes,formats:next,chars};
}

// Transpose a private range snapshot, including its styles; never mutate the source.
export function transposeWorkingClipboard(clip){
 if(!clip?.values?.length)throw Error('Copy a range first.');
 const h=clip.values.length,w=clip.values[0]?.length;
 if(!w||h*w>5000||clip.values.some(row=>!Array.isArray(row)||row.length!==w))throw Error('Invalid copied range.');
 return {values:Array.from({length:w},(_,c)=>Array.from({length:h},(_,r)=>clip.values[r][c])),styles:Array.from({length:w},(_,c)=>Array.from({length:h},(_,r)=>normalizeWorkingFormat(clip.styles?.[r]?.[c]||{})))};
}

// Opt-in formula clipboard; ordinary paste remains values-only. References shift
// from the original rectangle, including negative offsets, and validate atomically.
export function copyWorkingFormulaRange(rows,formulas,formats,address){
 const clip=copyWorkingRange(rows,formulas,formats,address),parts=String(address).trim().split(':'),a=workingCellAddress(parts[0],rows.length,rows[0].length),b=workingCellAddress(parts[1]??parts[0],rows.length,rows[0].length),r=Math.min(a.r,b.r),c=Math.min(a.c,b.c);
 return {...clip,origin:{r,c},expressions:clip.values.map((line,i)=>line.map((_,j)=>formulas.get((r+i)+':'+(c+j))||null))};
}
export function planWorkingFormulaPaste(rows,formulas,formats,address,clip,sheetNames,available){
 if(!clip?.origin||!clip.expressions)throw Error('Copy a range first.');
 const plan=planWorkingRangePaste(rows,formulas,formats,address,clip,true),dest=workingCellAddress(address,rows.length,rows[0].length),expressions=[];
 for(let r=0;r<clip.values.length;r++)for(let c=0;c<clip.values[r].length;c++){
  const source=clip.expressions[r]?.[c];if(!source)continue;
  if(dest.r+r===0)throw Error('Live formulas cannot be pasted into the heading row.');
  const formula=translateWorkingFormula(source,dest.r-clip.origin.r,dest.c-clip.origin.c);validateWorkingFormulaExpression(formula,sheetNames);
  expressions.push({r:dest.r+r,c:dest.c+c,formula});if(expressions.length>available)throw Error('Maximum 300 live formulas per workbook.');
 }
 return {...plan,expressions,chars:plan.chars+expressions.reduce((n,x)=>n+x.formula.length,0)};
}

// Non-destructive export layout: covered cells must remain empty. Do not silently
// discard working values or formulas when ExcelJS creates native merged cells.
export function workingMergeAddress(m){
 const letters=n=>{let a='';for(n++;n;n=Math.floor((n-1)/26))a=String.fromCharCode(65+(n-1)%26)+a;return a;};
 return letters(m.c0)+(m.r0+1)+':'+letters(m.c1)+(m.r1+1);
}
export function validateWorkingMerges(rows,formulas,merges){
 if(!Array.isArray(merges)||merges.length>100)throw Error('Maximum 100 merged ranges per sheet.');
 const seen=new Set();let total=0;
 for(const m of merges){
  if(!m||![m.r0,m.c0,m.r1,m.c1].every(Number.isSafeInteger)||m.r0<0||m.c0<0||m.r1<m.r0||m.c1<m.c0||m.r1>=rows.length||m.c1>=rows[0]?.length)throw Error('Merged range outside the worksheet.');
  const area=(m.r1-m.r0+1)*(m.c1-m.c0+1);total+=area;if(area<2||total>5000)throw Error('Merge layout must cover 2–5,000 cells in total.');
  for(let r=m.r0;r<=m.r1;r++)for(let c=m.c0;c<=m.c1;c++){
   const k=r+':'+c;if(seen.has(k))throw Error('Merged ranges cannot overlap.');seen.add(k);
   if((r!==m.r0||c!==m.c0)&&(String(rows[r]?.[c]??'')!==''||formulas.has(k)))throw Error('Cannot merge '+workingMergeAddress(m)+': every cell except the top-left must be empty and contain no formula. Clear the conflict or remove the merge layout.');
  }
 }
 return true;
}
export function planWorkingMerge(rows,formulas,merges,address){
 const parts=String(address).trim().split(':');if(parts.length!==2)throw Error('Enter a range such as A2:C2.');
 const a=workingCellAddress(parts[0],rows.length,rows[0]?.length||0),b=workingCellAddress(parts[1],rows.length,rows[0]?.length||0);
 const m={r0:Math.min(a.r,b.r),c0:Math.min(a.c,b.c),r1:Math.max(a.r,b.r),c1:Math.max(a.c,b.c)};
 const next=[...merges,m];validateWorkingMerges(rows,formulas,next);return next;
}
export function applyWorkingMerges(sheet,merges){for(const m of merges)sheet.mergeCells(m.r0+1,m.c0+1,m.r1+1,m.c1+1);}

// ExcelJS exposes a covered merge cell as an alias of the anchor, including its
// text and formula. Never interpret that alias as a second independent value.
export function isWorkingMergeAlias(cell){return !!(cell?.isMerged&&cell.master&&cell.master!==cell&&cell.master.address!==cell.address);}
export function readWorkingCellText(cell){return isWorkingMergeAlias(cell)?'':typeof cell.value==='boolean'?cell.value:workingDateText(cell.value)??cell.text;}
// Retain only validated, bounded native layout metadata, without copying arbitrary XML.
export function importWorkingMerges(sheet,rows){
 const ranges=sheet.model?.merges;if(!Array.isArray(ranges))return {merges:[],omittedMerges:0};
 let merges=[],omittedMerges=0;const formulas=new Map();
 for(const range of ranges){
  if(merges.length>=100||typeof range!=='string'){omittedMerges++;continue;}
  try{merges=planWorkingMerge(rows,formulas,merges,range);}catch{omittedMerges++;}
 }
 return {merges,omittedMerges};
}

// Clip-free selected-range export: translate whole contained merges only. Partial
// intersections are omitted with a visible warning, never extended or truncated.
export function workingRangeMerges(rows,formulas,address,merges=[]){
 const parts=String(address).trim().split(':'),a=workingCellAddress(parts[0],rows.length,rows[0]?.length||0),b=workingCellAddress(parts[1]??parts[0],rows.length,rows[0]?.length||0);
 const r0=Math.min(a.r,b.r),r1=Math.max(a.r,b.r),c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c),contained=[];let partial=0;
 for(const m of merges){if(m.r1<r0||m.r0>r1||m.c1<c0||m.c0>c1)continue;if(m.r0>=r0&&m.r1<=r1&&m.c0>=c0&&m.c1<=c1)contained.push(m);else partial++;}
 validateWorkingMerges(rows,formulas,contained);
 return {merges:contained.map(m=>({r0:m.r0-r0,r1:m.r1-r0,c0:m.c0-c0,c1:m.c1-c0})),partial};
}

// Index only visible cells (including partial and frozen-boundary spans) for
// merge labels. Keep first-range precedence, matching the former per-cell find.
export function visibleMergeMetadata(merges,visibleRows,visibleCols){
 const result=new Map();
 for(const m of merges){
  const rs=visibleRows.filter(r=>r>=m.r0&&r<=m.r1);if(!rs.length)continue;
  const cs=visibleCols.filter(c=>c>=m.c0&&c<=m.c1);
  for(const r of rs)for(const c of cs){const k=r+':'+c;if(!result.has(k))result.set(k,m);}
 }
 return result;
}

// Display complete, conflict-free spans within a single freeze quadrant.
// A span crossing a frozen boundary remains regular cells to avoid sticky overlap.
export function visibleWorkingMergeMap(rows,formulas,merges,visibleRows,visibleCols,freezeRows=0,freezeCols=0){
 const result=new Map(),rs=new Set(visibleRows),cs=new Set(visibleCols);
 try{validateWorkingMerges(rows,formulas,merges);}catch{return result;}
 for(const m of merges){
  if((m.r0<freezeRows&&m.r1>=freezeRows)||(m.c0<freezeCols&&m.c1>=freezeCols))continue;
  let visible=true;for(let r=m.r0;r<=m.r1;r++)if(!rs.has(r))visible=false;
  for(let c=m.c0;c<=m.c1;c++)if(!cs.has(c))visible=false;
  if(!visible)continue;
  for(let r=m.r0;r<=m.r1;r++)for(let c=m.c0;c<=m.c1;c++)result.set(r+':'+c,m);
 }
 return result;
}

// Supported leading frozen panes: keep an editable row and column whenever possible.
export function normalizeWorkingFreeze(freeze,rows){
 const clamp=(value,limit)=>Number.isSafeInteger(value)?Math.max(0,Math.min(3,Math.max(0,limit-1),value)):0;
 return {rows:clamp(freeze?.rows,rows.length),cols:clamp(freeze?.cols,rows[0]?.length||0)};
}
export function importWorkingFreeze(sheet,rows){
 const view=sheet.views?.find(v=>v.state==='frozen');
 const requested={rows:view?.ySplit??0,cols:view?.xSplit??0};
 const freeze=normalizeWorkingFreeze(requested,rows);
 return {freeze,limitedFreeze:freeze.rows!==requested.rows||freeze.cols!==requested.cols};
}

// Row heights use native Excel points; CSS renders them as minimum heights.
export function planWorkingRowHeights(rows,heights,first,last,points){
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>rows.length||last-first>=5000)throw Error('Select 1–5,000 valid worksheet rows.');
 if(points!==null&&(!Number.isFinite(points)||points<12||points>300))throw Error('Enter a row height from 12 to 300 points.');
 const result=new Map(heights);for(let r=first-1;r<last;r++){if(points===null)result.delete(r);else result.set(r,points);}return result;
}
export function importWorkingRowHeights(sheet,rows){
 const rowHeights=new Map();if(typeof sheet.getRow!=='function'&&typeof sheet.findRow!=='function')return {rowHeights};
 for(let r=0;r<rows.length;r++){const h=(typeof sheet.findRow==='function'?sheet.findRow(r+1):sheet.getRow(r+1))?.height;if(Number.isFinite(h)&&h>0)rowHeights.set(r,Math.min(300,Math.max(12,h)));}return {rowHeights};
}
export function applyWorkingRowHeights(sheet,heights,length){
 for(const [r,h] of heights)if(Number.isInteger(r)&&r>=0&&r<length&&Number.isFinite(h)&&h>=12&&h<=300)sheet.getRow(r+1).height=h;
}

// Import only the literal-only expression rules produced by this workspace.
// Never evaluate an imported Excel formula. Reconstruct and compare the expression.
export function importWorkingConditionalRules(sheet,rows,formats){
 const groups=sheet?.conditionalFormattings;if(!Array.isArray(groups))return {liveMatchRules:[],omittedConditionalRules:0};
 const candidates=[];let omitted=0;
 for(const group of groups){if(!Array.isArray(group?.rules))continue;for(const item of group.rules){if(candidates.length>=1000){omitted++;continue;}candidates.push({ref:group.ref,item});}}
 candidates.sort((a,b)=>(Number.isSafeInteger(a.item?.priority)?a.item.priority:Infinity)-(Number.isSafeInteger(b.item?.priority)?b.item.priority:Infinity));
 const liveMatchRules=[];
 for(const {ref,item} of candidates){try{
  if(liveMatchRules.length>=5||typeof ref!=='string'||!/^([A-Z]{1,3}[1-9]\d{0,4})(:[A-Z]{1,3}[1-9]\d{0,4})?$/.test(ref)||!['expression','cellIs'].includes(item?.type)||item.formulae?.length!==1)throw Error('Unsupported rule');
  const formula=item.formulae[0],style=item.style,fill=style?.fill;
  if((typeof formula!=='string'&&typeof formula!=='number')||String(formula).length>1000||!fill||fill.type!=='pattern'||fill.pattern!=='solid'||!/^FF[0-9A-F]{6}$/i.test(fill.fgColor?.argb||'')||Object.keys(style).some(k=>k!=='fill'&&style[k]!=null))throw Error('Unsupported style');
  let kind,target='',m;
  if(item.type==='cellIs'){
   kind={greaterThan:'gt',lessThan:'lt',equal:'number-equals'}[item.operator];
   if(!kind||!/^[-+]?\d+(?:\.\d+)?$/.test(String(formula))||!Number.isFinite(Number(formula)))throw Error('Unsupported numeric cell condition');
   target=String(Number(formula));
  }else if((m=/^IFERROR\(AND\(ISNUMBER\([A-Z]+\d+\),[A-Z]+\d+([<>=])(-?\d+(?:\.\d+)?)\),FALSE\)$/.exec(formula))){kind={'>':'gt','<':'lt','=':'number-equals'}[m[1]];target=m[2];}
  else if((m=/^IFERROR\(LEN\(TRIM\([A-Z]+\d+&""\)\)([=>])0,FALSE\)$/.exec(formula)))kind=m[1]==='='?'blank':'nonblank';
  else if((m=/^IFERROR\(ISNUMBER\(FIND\(LOWER\("((?:[^"]|"")*)"\),LOWER\([A-Z]+\d+&""\)\)\),FALSE\)$/.exec(formula))){kind='contains';target=m[1].replace(/""/g,'"');}
  else if((m=/^IFERROR\(LOWER\([A-Z]+\d+&""\)=LOWER\("((?:[^"]|"")*)"\),FALSE\)$/.exec(formula))){kind='text-equals';target=m[1].replace(/""/g,'"');}
  else throw Error('Unsupported expression');
  const rule={address:ref,rule:kind,target,fill:'#'+fill.fgColor.argb.slice(2).toLowerCase()},canonical=workingNativeConditionalRule(rows,formats,rule);
  if((item.type==='expression'&&canonical.rules[0].formulae[0]!==formula)||canonical.ref!==ref)throw Error('Noncanonical expression');
  liveMatchRules.push(rule);
 }catch{omitted++;}}
 return {liveMatchRules,omittedConditionalRules:omitted};
}

// Serialize only the supported in-memory Excel working state, not imported files or undo history.
const excelRecoveryMaxCells=500000,excelRecoveryMaxChars=10000000;
function checkExcelRecoveryBudget(sheets,saved){
 function* rowGroups(){for(const s of sheets.values())yield s.rows;for(const s of saved)yield s.rows;}
 const over=()=>{throw Error('Combined Excel recovery exceeds 500,000 cells or 10 million text characters.');};
 let cells=0;
 for(const rows of rowGroups())for(const row of rows){cells+=row.length;if(cells>excelRecoveryMaxCells)over();}
 let chars=0;
 for(const rows of rowGroups())for(const row of rows)for(const value of row){
  chars+=(typeof value==='string'?value:String(value)).length;
  if(chars>excelRecoveryMaxChars)over();
 }
}
export function excelRecoverySnapshot(sheets,current,saved=[]){
 checkExcelRecoveryBudget(sheets,saved);
 return JSON.stringify({version:1,current,sheets:[...sheets].map(([name,s])=>({name,rows:s.rows,formulas:[...s.formulas],formats:[...s.formats],widths:[...s.widths],rowHeights:[...(s.rowHeights||new Map())],merges:s.merges||[],freeze:s.freeze,liveMatchRules:s.liveMatchRules||[]})),saved});
}
export function readExcelRecovery(text,{allowFormulas=true}={}){
 if(typeof text!=='string'||text.length>24000000)throw Error('Invalid Excel recovery snapshot.');const d=JSON.parse(text),bad=()=>{throw Error('Invalid Excel recovery snapshot.');};
 if(!d||d.version!==1||!Array.isArray(d.sheets)||!d.sheets.length||d.sheets.length>10||!Array.isArray(d.saved)||d.saved.length>10)bad();
 let cells=0,chars=0,formulaCount=0;const sheets=new Map(),seen=new Set();
 const nameCheck=n=>typeof n==='string'&&n.trim()===n&&n.length>0&&n.length<=31&&!/[\\/?*\[\]:\x00-\x1f]/.test(n)&&!n.startsWith("'")&&!n.endsWith("'")&&n.toLowerCase()!=='history';
 const validateRows=rows=>{if(!Array.isArray(rows)||!rows.length||rows.length>50000||!Array.isArray(rows[0])||!rows[0].length||rows[0].length>500)bad();const width=rows[0].length;for(const r of rows){if(!Array.isArray(r)||r.length!==width)bad();cells+=r.length;if(cells>excelRecoveryMaxCells)bad();for(const v of r){if(!['string','boolean','number'].includes(typeof v)||typeof v==='number'&&!Number.isFinite(v)||String(v).length>32767)bad();chars+=String(v).length;if(chars>excelRecoveryMaxChars)bad();}}return rows;};
 const map=(entries,max,validKey,validValue)=>{if(!Array.isArray(entries)||entries.length>max)bad();const m=new Map();for(const e of entries){if(!Array.isArray(e)||e.length!==2||!validKey(e[0])||m.has(e[0])||!validValue(e[1]))bad();m.set(e[0],e[1]);}return m;};
 for(const s of d.sheets){if(!s||!nameCheck(s.name)||seen.has(s.name.toLowerCase()))bad();seen.add(s.name.toLowerCase());const rows=validateRows(s.rows),r=rows.length,c=rows[0].length,cellKey=k=>typeof k==='string'&&/^\d+:\d+$/.test(k)&&k.split(':').map(Number).every((v,i)=>Number.isSafeInteger(v)&&v<(i?c:r));
 const formulas=map(s.formulas,300,cellKey,v=>typeof v==='string'&&/^=.{1,500}$/.test(v));formulaCount+=formulas.size;if(formulaCount>300||(!allowFormulas&&formulas.size))throw Error('Recovery contains unsupported or disabled formulas.');
 const formats=map(s.formats,5000,cellKey,v=>v&&typeof v==='object'&&!Array.isArray(v));for(const [k,v] of formats)formats.set(k,normalizeWorkingFormat(v));
 const widths=map(s.widths,500,k=>Number.isInteger(k)&&k>=0&&k<c,v=>Number.isFinite(v)&&v>0&&v<=480),rowHeights=map(s.rowHeights,50000,k=>Number.isInteger(k)&&k>=0&&k<r,v=>Number.isFinite(v)&&v>=12&&v<=300);
 validateWorkingMerges(rows,formulas,s.merges);if(!Array.isArray(s.liveMatchRules)||s.liveMatchRules.length>5)bad();const liveMatchRules=s.liveMatchRules.map(rule=>{if(!rule||!['address','rule','target','fill'].every(k=>typeof rule[k]==='string'))bad();planWorkingMatchingFormat(rows,formats,rule.address,rule.rule,rule.target,rule.fill,true);return {address:rule.address,rule:rule.rule,target:rule.target,fill:rule.fill};});
 sheets.set(s.name,{rows,formulas,formats,widths,rowHeights,merges:s.merges.map(({r0,c0,r1,c1})=>({r0,c0,r1,c1})),freeze:normalizeWorkingFreeze(s.freeze,rows),liveMatchRules,history:createWorkingHistory()});}
 if(!sheets.has(d.current))bad();let saved=[];for(const s of d.saved){if(!s||!nameCheck(s.name))bad();validateRows(s.rows);saved=saveResultSheet(saved,s.name,s.rows);}
 return {sheets,current:d.current,saved};
}
export function planDeletedWorkingRowLayout(row, rowHeights, merges, formats=new Map()){
 const heights=new Map(), ranges=[];let removed=0;
 for(const [r,h] of rowHeights)if(r!==row)heights.set(r>row?r-1:r,h);
 for(const m of merges){
  if(m.r0<=row&&row<=m.r1){removed++;continue;}
  ranges.push(m.r0>row?{...m,r0:m.r0-1,r1:m.r1-1}:m);
 }
 const styled=new Map();
 for(const [key,style] of formats){
  const colon=key.indexOf(':'),r=Number(key.slice(0,colon));
  if(r!==row)styled.set(r>row?String(r-1)+key.slice(colon):key,style);
 }
 return {rowHeights:heights,merges:ranges,formats:styled,removed};
}
