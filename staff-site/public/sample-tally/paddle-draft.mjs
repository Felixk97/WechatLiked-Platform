import {suggestPhotoParticipants,suggestStructuredParticipants} from './photo-namelist.mjs';
// Read only locally produced PaddleOCR-VL JSON, never render HTML or execute model instructions.
function entities(s){return s.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[0-9a-f]{1,6});/gi,v=>{const n=v.slice(1,-1).toLowerCase(),named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};if(Object.hasOwn(named,n))return named[n];const code=n.startsWith('#x')?parseInt(n.slice(2),16):Number(n.slice(1));return code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):' ';});}
function htmlRows(html){
 // Simple rectangular tables only. Do not interpret merged cells, images, style or nested HTML.
 if(/\b(?:rowspan|colspan)\s*=/i.test(html))throw Error('Merged table unsupported.');
 let rows=[],row=null,cell=null,table=0,closed=false;const strike=[];
 for(const token of html.match(/<[^>]*>|[^<]+/g)||[]){if(token.startsWith('<')){const m=token.match(/^<\s*(\/?)\s*(table|thead|tbody|tfoot|tr|td|th|del|s|strike|br)\s*\/?\s*>$/i);if(!m)throw Error('Unsupported table markup.');const end=!!m[1],tag=m[2].toLowerCase();if(tag==='table'){if(end){if(!table||row||cell)throw Error('Incomplete table.');table=0;closed=true;}else{if(table||closed)throw Error('Nested tables unsupported.');table=1;}}else if(tag==='tr'){if(end){if(!row||cell)throw Error('Invalid table row.');rows.push(row);row=null;}else{if(!table||row)throw Error('Invalid table row.');row=[];}}else if(tag==='td'||tag==='th'){if(end){if(!cell||!row||strike.length)throw Error('Invalid table cell.');row.push(cell.crossed?'':cell.text.trim().replace(/\s+/g,' '));cell=null;}else{if(!row||cell)throw Error('Invalid table cell.');cell={text:'',crossed:false};}}else if(['del','s','strike'].includes(tag)){if(!cell)throw Error('Invalid strike markup.');if(end){if(strike.pop()!==tag)throw Error('Invalid strike markup.');}else{strike.push(tag);cell.crossed=true;}}else if(tag==='br'&&cell)cell.text+=' ';}else if(cell){const decoded=entities(token);if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(decoded))throw Error('Unsafe table cell characters.');cell.text+=decoded;}else if(token.trim())throw Error('Unexpected table text.');}
 if(!closed||table||row||cell||rows.length<2||rows.length>1001||rows.some(r=>r.length!==rows[0].length))throw Error('Incomplete or nonrectangular table.');return rows;
}
export function paddleNamelistDraft(raw){
 if(typeof raw!=='string'||raw.length>2e6)throw Error('Choose a local PaddleOCR-VL JSON result up to 2 MB.');const doc=JSON.parse(raw),pages=Array.isArray(doc)?doc:[doc];if(!pages.length||pages.length>5)throw Error('Choose one to five local page results.');const pageBlocks=pages.map(p=>p?.parsing_res_list??p?.res?.parsing_res_list);if(pageBlocks.some(b=>!Array.isArray(b))||pageBlocks.reduce((n,b)=>n+b.length,0)>2000)throw Error('No supported PaddleOCR-VL parsing results.');const blocks=pageBlocks.flat();
 const rows=[],issueDetails=[];let issues=0;const note=(block,line,reason)=>{issues++;if(issueDetails.length<100)issueDetails.push({block,line,reason});};for(const [index,block] of blocks.entries()){const text=block?.block_content;if(typeof text!=='string'||!text.trim())continue;try{let parsed;if(block.block_label==='table'){parsed=suggestStructuredParticipants(htmlRows(text));}else if(block.block_label==='text'){parsed=suggestPhotoParticipants(text);}else continue;rows.push(...parsed.rows.map(({n,b})=>({n,b})));for(const item of parsed.issues)note(index+1,item.line,item.reason);if(!parsed.rows.length)note(index+1,null,'No participant rows recognised in this block.');}catch{note(index+1,null,'Unsupported or incomplete recognition block; inspect the original.');}if(rows.length>1000||rows.reduce((n,r)=>n+r.n.length+r.b.length+2,0)>200000)throw Error('Too many recognised rows.');}
 return {rows,issues,issueDetails};
}

// Read one JSON per selected photo, or one array covering the entire batch.
// A failed/missing page must not silently replace an existing draft.
export function paddleNamelistBatch(inputs,expectedPages){
 if(!Number.isInteger(expectedPages)||expectedPages<1||expectedPages>5||!Array.isArray(inputs)||!inputs.length||inputs.length>5)throw Error('Choose results for one to five selected photos.');
 if(inputs.some(raw=>typeof raw!=='string')||inputs.reduce((n,raw)=>n+raw.length,0)>2e6)throw Error('Combined JSON results must be up to 2 MB.');
 const pages=[];for(const raw of inputs){const value=JSON.parse(raw);if(Array.isArray(value)){if(inputs.length!==1)throw Error('Select one combined JSON array OR separate single-page files.');pages.push(...value);}else pages.push(value);}
 if(pages.length!==expectedPages)throw Error(`Expected ${expectedPages} page results; received ${pages.length}. Match every selected photo.`);
 // Explicit PDF page numbering must agree with the supplied photo order. Standalone
 // photos commonly have null page_index; never infer their identity from a filename.
 const indices=pages.map(p=>p?.page_index??p?.res?.page_index??null);
 if(indices.some(i=>i!==null)){
  if(indices.some(i=>!Number.isInteger(i)||i<0))throw Error('Mixed or invalid page numbering. Match every selected photo manually.');
  if(indices.some((i,n)=>n>0&&i!==indices[n-1]+1))throw Error('Page numbering is repeated, missing or out of order. Select results in photo order.');
 }
 const seen=new Set(),rows=[],pageReports=[],issueDetails=[];let issues=0;
 for(const [index,page] of pages.entries()){
  const raw=JSON.stringify(page),signature=JSON.stringify(page?.parsing_res_list??page?.res?.parsing_res_list);
  if(seen.has(signature))throw Error(`Page ${index+1} duplicates a previous recognition result. Check the selected files.`);seen.add(signature);
  const result=paddleNamelistDraft(raw);if(!result.rows.length)throw Error(`Page ${index+1} has no supported participant rows. Use printed OCR or verify that page manually before replacing the draft.`);
  rows.push(...result.rows);issues+=result.issues;for(const item of result.issueDetails){if(issueDetails.length<100)issueDetails.push({page:index+1,...item});}pageReports.push({page:index+1,rows:result.rows.length,issues:result.issues});
  if(rows.length>1000||rows.reduce((n,r)=>n+r.n.length+r.b.length+2,0)>200000)throw Error('Too many recognised rows. Split the batch.');
 }
 return {rows,issues,pageReports,issueDetails};
}
