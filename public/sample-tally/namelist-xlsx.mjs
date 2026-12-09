// Local-only compatibility reader for XLSX files ExcelJS cannot open.
// Never evaluate formulas or follow external relationships.
const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const P='http://schemas.openxmlformats.org/package/2006/relationships';
const MAX_FILE=10*1024*1024, MAX_XML=20*1024*1024;
const child=(e,name)=>[...e.children].find(c=>c.namespaceURI===NS&&c.localName===name);
const children=(e,name)=>[...(e?.children||[])].filter(c=>c.namespaceURI===NS&&c.localName===name);
function parse(text,ns,root){if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Unsupported XML declaration');const d=new DOMParser().parseFromString(text,'application/xml');if(d.documentElement.namespaceURI!==ns||d.documentElement.localName!==root||d.getElementsByTagName('parsererror').length)throw Error('Invalid workbook XML: '+root);return d.documentElement;}
function rich(e){return [...(e?.children||[])].filter(c=>c.namespaceURI===NS&&['t','r'].includes(c.localName)).map(c=>c.localName==='t'?c.textContent:child(c,'t')?.textContent||'').join('');}
function targetPath(t){if(!t||/[\\?#%\x00-\x1f]/.test(t)||t.includes(':'))throw Error('Unsupported worksheet path');const raw=t.startsWith('/')?t.slice(1):'xl/'+t;const parts=raw.split('/');if(parts.some(x=>!x||x==='..'||x==='.'))throw Error('Invalid worksheet path');return raw;}
export async function readCompatibleNamelist(data,Zip=globalThis.JSZip){
 if(!Zip?.loadAsync)throw Error('Workbook compatibility reader unavailable; try CSV');if(data.byteLength>MAX_FILE)throw Error('Excel file must be 10 MB or smaller');
 const zip=await Zip.loadAsync(data);if(Object.keys(zip.files).length>2048)throw Error('Workbook has too many components');
 async function xml(path,ns,root,optional=false){const e=zip.file(path);if(!e){if(optional)return null;throw Error('Missing workbook component: '+path)}
  if(e.unsafeOriginalName&&e.unsafeOriginalName!==path)throw Error('Invalid archive path');if(e._data?.uncompressedSize>MAX_XML)throw Error('Workbook component too large');
  const text=await new Promise((resolve,reject)=>{let size=0,parts=[];const stream=e.internalStream('string');stream.on('data',chunk=>{size+=chunk.length;if(size>MAX_XML){stream.pause();parts=[];reject(Error('Workbook component too large'));}else parts.push(chunk);});stream.on('error',reject);stream.on('end',()=>resolve(parts.join('')));stream.resume()});return parse(text,ns,root);
 }
 const book=await xml('xl/workbook.xml',NS,'workbook'), rels=await xml('xl/_rels/workbook.xml.rels',P,'Relationships');
 const first=children(child(book,'sheets'),'sheet')[0];if(!first)throw Error('No worksheet found');const id=first.getAttributeNS(R,'id');
 const rel=[...rels.children].find(r=>r.namespaceURI===P&&r.localName==='Relationship'&&r.getAttribute('Id')===id&&r.getAttribute('Type')===R+'/worksheet');if(!rel||rel.getAttribute('TargetMode')==='External')throw Error('Worksheet relationship unavailable');
 const sheet=await xml(targetPath(rel.getAttribute('Target')),NS,'worksheet');
 const sst=await xml('xl/sharedStrings.xml',NS,'sst',true),strings=children(sst,'si').map(rich);
 const styles=await xml('xl/styles.xml',NS,'styleSheet',true),formats=new Map(children(styles?child(styles,'numFmts'):null,'numFmt').map(n=>[n.getAttribute('numFmtId'),n.getAttribute('formatCode')]));const xfs=children(styles?child(styles,'cellXfs'):null,'xf');
 const rows=[];for(const row of children(child(sheet,'sheetData'),'row')){if(rows.length>=10001)throw Error('Namelist exceeds 10,000 participants');const cells=[];for(const c of children(row,'c')){const ref=/^([A-Z]{1,3})[1-9][0-9]*$/.exec(c.getAttribute('r')||'');if(!ref)throw Error('Invalid cell address');let col=0;for(const ch of ref[1])col=col*26+ch.charCodeAt(0)-64;if(col>256)throw Error('Namelist has too many columns');const t=c.getAttribute('t')||'n',v=child(c,'v')?.textContent||'';let value='';if(child(c,'f'))throw Error('Convert formulas to values before importing this namelist');if(t==='s'){if(!/^\d+$/.test(v)||strings[Number(v)]===undefined)throw Error('Invalid shared string');value=strings[Number(v)];}else if(t==='inlineStr')value=rich(child(c,'is'));else if(t==='str'||t==='n'){value=v;if(t==='n'&&v){const fmt=formats.get(xfs[Number(c.getAttribute('s')||0)]?.getAttribute('numFmtId'));if(fmt&&/^0+$/.test(fmt)&&/^\d+$/.test(v))value=v.padStart(fmt.length,'0');else if(!/^\d+(?:\.\d+)?$/.test(v))throw Error('Format numeric identifiers as text before import');}}else if(t==='b')value=v==='1'?'TRUE':'FALSE';else if(v)throw Error('Unsupported cell type; convert to text');if(value.length>32767)throw Error('Cell value too long');cells[col-1]=value;}if(cells.some(v=>v?.trim()))rows.push(Array.from(cells,v=>v||''));}
 if(!rows.length)throw Error('Worksheet is empty');return rows;
}
export async function readNamelistXlsx(file,{Excel=globalThis.ExcelJS,Zip=globalThis.JSZip}={}){
 if(file.size>MAX_FILE)throw Error('Excel file must be 10 MB or smaller');const data=await file.arrayBuffer();
 // Compatibility path is namespace-aware, including prefixed workbook XML.
 try{return await readCompatibleNamelist(data,Zip)}catch(compat){
  // Only fall back to the existing reader for missing/nonstandard workbook parts;
  // never bypass explicit size, malformed, formula or cell-type safety checks.
  if(!/^(Missing workbook component|Worksheet relationship unavailable|Workbook compatibility reader unavailable)/.test(compat.message))throw compat;
  if(!Excel?.Workbook)throw compat;try{const wb=new Excel.Workbook();await wb.xlsx.load(data);const ws=wb.worksheets[0];if(!ws)throw Error('No worksheet');const rows=[];ws.eachRow({includeEmpty:false},row=>{if(rows.length>=10001||row.cellCount>256)throw Error('Namelist too large');const cells=[];for(let c=1;c<=row.cellCount;c++){const cell=row.getCell(c);if(cell.formula)throw Error('Convert formulas to values before importing this namelist');let value=cell.text||'';if(typeof cell.value==='number'&&/^0+$/.test(cell.numFmt||''))value=String(cell.value).padStart(cell.numFmt.length,'0');cells.push(value)}rows.push(cells)});if(!rows.length)throw Error('Worksheet is empty');return rows;}catch(e){throw Error('Unable to read this workbook. Save a copy as standard .xlsx or CSV. '+e.message);}
 }
}
