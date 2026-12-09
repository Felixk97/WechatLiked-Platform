// Minimal standalone OOXML workbook with editable single-row-field SUM PivotTable.
// No imported macros, external links, formulas, or relationships are copied.
const S='http://schemas.openxmlformats.org/spreadsheetml/2006/main',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships',P='http://schemas.openxmlformats.org/package/2006/relationships';
const x=v=>String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const tag=(name,body,attrs='')=>`<${name}${attrs?' '+attrs:''}>${body}</${name}>`;
const root=(name,body,attrs='')=>`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+tag(name,body,`xmlns="${S}" xmlns:r="${R}" ${attrs}`.trim());
const rel=(id,type,target)=>`<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"/>`;
const rels=(...items)=>`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${P}">${items.join('')}</Relationships>`;
const cell=(ref,v)=>typeof v==='number'?`<c r="${ref}"><v>${v}</v></c>`:`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
const col=n=>{let out='';for(n++;n;n=Math.floor((n-1)/26))out=String.fromCharCode(65+(n-1)%26)+out;return out;};
const worksheet=(rows,extra='')=>root('worksheet',`<dimension ref="A1:${col(rows[0].length-1)}${rows.length}"/><sheetData>${rows.map((r,i)=>`<row r="${i+1}">${r.map((v,j)=>cell(col(j)+(i+1),v)).join('')}</row>`).join('')}</sheetData>${extra}`);
const aggregationLabels={sum:'Sum',average:'Average',count:'Count',min:'Min',max:'Max'};
function numericAggregator(op){if(!Object.hasOwn(aggregationLabels,op))throw Error('Unsupported aggregation');return values=>{if(!values?.length)return '';if(op==='count')return values.length;if(op==='min')return Math.min(...values);if(op==='max')return Math.max(...values);const sum=values.reduce((a,b)=>a+b,0);if(!Number.isFinite(sum))throw Error('Sum out of range');return op==='average'?sum/values.length:sum;};}
export function nativePivotParts(rows,groupCol,valueCol,aggregation='sum'){
 const labels=aggregationLabels,aggregate=numericAggregator(aggregation);
 if(!Array.isArray(rows)||rows.length<2||rows.length>10001||!Number.isInteger(groupCol)||!Number.isInteger(valueCol)||groupCol<0||valueCol<0||groupCol===valueCol||Math.max(groupCol,valueCol)>=rows[0].length)throw Error('Choose two distinct valid columns and 1–10,000 rows');
 const headers=[String(rows[0][groupCol]).trim(),String(rows[0][valueCol]).trim()];if(headers.some(h=>!h||h.length>100||/[\x00-\x1f]/.test(h))||headers[0].toLowerCase()===headers[1].toLowerCase())throw Error('Use distinct nonempty headings (up to 100 characters)');
 const groups=[],index=new Map(),values=[],data=[];
 for(const r of rows.slice(1)){const label=String(r[groupCol]??'');if(!label.trim()||label.length>200||/[\x00-\x1f]/.test(label))throw Error('Group labels must be nonempty text (up to 200 characters)');const raw=r[valueCol];if(typeof raw!=='number'&&(typeof raw!=='string'||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim())))throw Error('Value column must contain numeric values only');const n=Number(raw);if(!Number.isFinite(n))throw Error('Invalid numeric value');let i=index.get(label);if(i===undefined){i=groups.length;if(i>=1000)throw Error('At most 1,000 groups');index.set(label,i);groups.push(label);values.push([]);}values[i].push(n);data.push({i,label,n});}
 const report=[[headers[0],`${labels[aggregation]} of ${headers[1]}`],...groups.map((g,i)=>[g,aggregate(values[i])]),['Grand Total',aggregate(data.map(d=>d.n))]],source=[headers,...data.map(d=>[d.label,d.n])];
 const parts={};const put=(path,xml)=>parts[path]=xml;
 const types={'/xl/workbook.xml':'sheet.main','/xl/worksheets/sheet1.xml':'worksheet','/xl/worksheets/sheet2.xml':'worksheet','/xl/pivotTables/pivotTable1.xml':'pivotTable','/xl/pivotCache/pivotCacheDefinition1.xml':'pivotCacheDefinition','/xl/pivotCache/pivotCacheRecords1.xml':'pivotCacheRecords'};
 put('[Content_Types].xml',`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${Object.entries(types).map(([p,t])=>`<Override PartName="${p}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${t}+xml"/>`).join('')}</Types>`);
 put('_rels/.rels',rels(rel('rId1','officeDocument','xl/workbook.xml')));
 put('xl/workbook.xml',root('workbook','<sheets><sheet name="Source" sheetId="1" r:id="rId1"/><sheet name="Pivot" sheetId="2" r:id="rId2"/></sheets><pivotCaches><pivotCache cacheId="1" r:id="rId3"/></pivotCaches>'));
 put('xl/_rels/workbook.xml.rels',rels(rel('rId1','worksheet','worksheets/sheet1.xml'),rel('rId2','worksheet','worksheets/sheet2.xml'),rel('rId3','pivotCacheDefinition','pivotCache/pivotCacheDefinition1.xml')));
 put('xl/worksheets/sheet1.xml',worksheet(source));put('xl/worksheets/sheet2.xml',worksheet(report));
 put('xl/worksheets/_rels/sheet2.xml.rels',rels(rel('rId1','pivotTable','../pivotTables/pivotTable1.xml')));
 put('xl/pivotTables/_rels/pivotTable1.xml.rels',rels(rel('rId1','pivotCacheDefinition','../pivotCache/pivotCacheDefinition1.xml')));
 put('xl/pivotCache/_rels/pivotCacheDefinition1.xml.rels',rels(rel('rId1','pivotCacheRecords','pivotCacheRecords1.xml')));
 put('xl/pivotCache/pivotCacheDefinition1.xml',root('pivotCacheDefinition',`<cacheSource type="worksheet"><worksheetSource ref="A1:B${source.length}" sheet="Source"/></cacheSource><cacheFields count="2"><cacheField name="${x(headers[0])}"><sharedItems count="${groups.length}">${groups.map(g=>`<s v="${x(g)}"/>`).join('')}</sharedItems></cacheField><cacheField name="${x(headers[1])}"><sharedItems containsSemiMixedTypes="0" containsNonDate="1" containsString="0" containsNumber="1"/></cacheField></cacheFields>`,`r:id="rId1" refreshOnLoad="1" recordCount="${data.length}" createdVersion="6" refreshedVersion="6" minRefreshableVersion="3"`));
 put('xl/pivotCache/pivotCacheRecords1.xml',root('pivotCacheRecords',data.map(d=>`<r><x v="${d.i}"/><n v="${d.n}"/></r>`).join(''),`count="${data.length}"`));
 put('xl/pivotTables/pivotTable1.xml',root('pivotTableDefinition',`<location ref="A1:B${report.length}" firstHeaderRow="1" firstDataRow="1" firstDataCol="1"/><pivotFields count="2"><pivotField axis="axisRow" showAll="0"><items count="${groups.length+1}">${groups.map((_,i)=>`<item x="${i}"/>`).join('')}<item t="default"/></items></pivotField><pivotField dataField="1" showAll="0"/></pivotFields><rowFields count="1"><field x="0"/></rowFields><rowItems count="${groups.length+1}">${groups.map((_,i)=>`<i><x v="${i}"/></i>`).join('')}<i t="grand"><x/></i></rowItems><colItems count="1"><i><x/></i></colItems><dataFields count="1"><dataField name="${x(labels[aggregation]+' of '+headers[1])}" fld="1" subtotal="${aggregation}"/></dataFields><pivotTableStyleInfo name="PivotStyleMedium9" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="1"/>`,`name="LifeCarePivot" cacheId="1" dataCaption="Values" updatedVersion="6" minRefreshableVersion="3" createdVersion="6" rowGrandTotals="1" colGrandTotals="1" compact="1"`));
 return parts;
}
export async function nativePivotWorkbook(rows,groupCol,valueCol,Zip,aggregation='sum'){const zip=new Zip();for(const [name,body] of Object.entries(nativePivotParts(rows,groupCol,valueCol,aggregation)))zip.file(name,body);return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});}

// Two grouping dimensions: one row field and one column field, one numeric measure.
// Workbook is standalone; source contains only the selected three columns.
export function nativeMatrixParts(rows,rowCol,columnCol,valueCol,aggregation='sum'){
 const aggregate=numericAggregator(aggregation),caption=aggregationLabels[aggregation];
 const cols=[rowCol,columnCol,valueCol];if(!Array.isArray(rows)||rows.length<2||rows.length>10001||cols.some(c=>!Number.isInteger(c)||c<0||c>=rows[0].length)||new Set(cols).size!==3)throw Error('Choose three distinct columns and 1–10,000 rows');
 const headers=cols.map(c=>String(rows[0][c]??'').trim());if(headers.some(h=>!h||h.length>100||/[\x00-\x1f]/.test(h))||new Set(headers.map(h=>h.toLowerCase())).size!==3)throw Error('Use distinct nonempty headings');
 const labels=[[],[]],maps=[new Map(),new Map()],records=[],totals=new Map(),rowTotals=[],colTotals=[],grand=[];
 for(const r of rows.slice(1)){
  const indices=cols.slice(0,2).map((c,j)=>{const label=String(r[c]??'');if(!label.trim()||label.length>200||/[\x00-\x1f]/.test(label))throw Error('Invalid group label');const m=maps[j];if(!m.has(label)){if(m.size>=(j?100:1000))throw Error('Too many distinct grouping values');m.set(label,labels[j].length);labels[j].push(label);}return m.get(label);});
  if(labels[0].length*labels[1].length>50000)throw Error('Pivot exceeds 50,000 result cells');
  const raw=r[valueCol];if(typeof raw!=='number'&&(typeof raw!=='string'||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim())))throw Error('Value column must contain numeric values only');const n=Number(raw);if(!Number.isFinite(n))throw Error('Invalid numeric value');
  const [a,b]=indices,k=a+':'+b;if(!totals.has(k))totals.set(k,[]);totals.get(k).push(n);(rowTotals[a]??=[]).push(n);(colTotals[b]??=[]).push(n);grand.push(n);records.push({a,b,n});
 }
 const [rl,cl]=labels,source=[headers,...records.map(({a,b,n})=>[rl[a],cl[b],n])],report=[[`${caption} of ${headers[2]}`,headers[1],...Array(cl.length).fill('')],[headers[0],...cl,'Grand Total'],...rl.map((r,a)=>[r,...cl.map((_,b)=>aggregate(totals.get(a+':'+b))),aggregate(rowTotals[a])]),['Grand Total',...colTotals.map(aggregate),aggregate(grand)]];
 // Reuse the package relationships from the one-dimensional writer; replace all data-specific parts.
 const parts=nativePivotParts([[headers[0],headers[2]],['placeholder',0]],0,1);
 parts['xl/worksheets/sheet1.xml']=worksheet(source);parts['xl/worksheets/sheet2.xml']=worksheet(report);
 const shared=labels.map((list,i)=>`<cacheField name="${x(headers[i])}"><sharedItems count="${list.length}">${list.map(g=>`<s v="${x(g)}"/>`).join('')}</sharedItems></cacheField>`).join('');
 parts['xl/pivotCache/pivotCacheDefinition1.xml']=root('pivotCacheDefinition',`<cacheSource type="worksheet"><worksheetSource ref="A1:C${source.length}" sheet="Source"/></cacheSource><cacheFields count="3">${shared}<cacheField name="${x(headers[2])}"><sharedItems containsSemiMixedTypes="0" containsNonDate="1" containsString="0" containsNumber="1"/></cacheField></cacheFields>`,`r:id="rId1" refreshOnLoad="1" recordCount="${records.length}" createdVersion="6" refreshedVersion="6" minRefreshableVersion="3"`);
 parts['xl/pivotCache/pivotCacheRecords1.xml']=root('pivotCacheRecords',records.map(({a,b,n})=>`<r><x v="${a}"/><x v="${b}"/><n v="${n}"/></r>`).join(''),`count="${records.length}"`);
 const field=(axis,list)=>`<pivotField axis="${axis}" showAll="0"><items count="${list.length+1}">${list.map((_,i)=>`<item x="${i}"/>`).join('')}<item t="default"/></items></pivotField>`;
 const items=(name,list)=>`<${name} count="${list.length+1}">${list.map((_,i)=>`<i><x v="${i}"/></i>`).join('')}<i t="grand"><x/></i></${name}>`;
 parts['xl/pivotTables/pivotTable1.xml']=root('pivotTableDefinition',`<location ref="A1:${col(cl.length+1)}${report.length}" firstHeaderRow="1" firstDataRow="2" firstDataCol="1"/><pivotFields count="3">${field('axisRow',rl)}${field('axisCol',cl)}<pivotField dataField="1" showAll="0"/></pivotFields><rowFields count="1"><field x="0"/></rowFields>${items('rowItems',rl)}<colFields count="1"><field x="1"/></colFields>${items('colItems',cl)}<dataFields count="1"><dataField name="${x(caption+' of '+headers[2])}" fld="2" subtotal="${aggregation}"/></dataFields><pivotTableStyleInfo name="PivotStyleMedium9" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="1"/>`,`name="LifeCarePivot" cacheId="1" dataCaption="Values" updatedVersion="6" minRefreshableVersion="3" createdVersion="6" rowGrandTotals="1" colGrandTotals="1" compact="1"`);
 return parts;
}
export async function nativeMatrixWorkbook(rows,rowCol,columnCol,valueCol,Zip,aggregation='sum'){const zip=new Zip();for(const [name,body] of Object.entries(nativeMatrixParts(rows,rowCol,columnCol,valueCol,aggregation)))zip.file(name,body);return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});}

// A scalar keeps earlier exports compatible; an array configures each measure.
export function measureAggregations(aggregation,count){
 if(!Number.isInteger(count)||count<2||count>8)throw Error('Choose 2–8 measures');
 const ops=Array.isArray(aggregation)?aggregation.slice():Array(count).fill(aggregation);
 if(ops.length!==count||ops.some(op=>typeof op!=='string'||!Object.hasOwn(aggregationLabels,op)))throw Error('Choose one supported aggregation per measure');
 return ops;
}
export function parseMeasureAggregations(text,count,fallback='sum'){
 return measureAggregations(String(text).trim()?String(text).split(',').map(x=>x.trim().toLowerCase()):fallback,count);
}
// One row grouping, up to eight independent numeric measures. Values field (-2)
// is on the column axis, as required by OOXML for multiple data fields.
export function nativeMultiMeasureParts(rows,groupCol,valueCols,aggregation='sum'){
 if(!Array.isArray(rows)||rows.length<2||rows.length>10001||!Array.isArray(valueCols)||valueCols.length<2||valueCols.length>8)throw Error('Choose 2–8 value columns and 1–10,000 data rows');
 const ops=measureAggregations(aggregation,valueCols.length),aggregators=ops.map(numericAggregator),aggregate=(values,i)=>aggregators[i](values);
 const cols=[groupCol,...valueCols];if(new Set(cols).size!==cols.length||cols.some(c=>!Number.isInteger(c)||c<0||c>=rows[0].length))throw Error('Choose distinct valid columns');
 const headers=cols.map(c=>String(rows[0][c]??'').trim());if(headers.some(h=>!h||h.length>100||/[\x00-\x1f]/.test(h))||new Set(headers.map(h=>h.toLowerCase())).size!==headers.length)throw Error('Use distinct nonempty headings');
 const groups=[],lookup=new Map(),totals=[],grand=valueCols.map(()=>[]),records=[];
 for(const row of rows.slice(1)){
  const label=String(row[groupCol]??'');if(!label.trim()||label.length>200||/[\x00-\x1f]/.test(label))throw Error('Invalid group label');
  const key=label.toLowerCase();let index=lookup.get(key);if(index===undefined){if(groups.length>=1000)throw Error('At most 1,000 groups');index=groups.length;lookup.set(key,index);groups.push(label);totals.push(valueCols.map(()=>[]));}
  const values=valueCols.map(c=>{const raw=row[c];if(typeof raw!=='number'&&(typeof raw!=='string'||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim())))throw Error('Value columns must be numeric');const n=Number(raw);if(!Number.isFinite(n))throw Error('Invalid numeric value');return n;});
  values.forEach((v,i)=>{totals[index][i].push(v);grand[i].push(v);});records.push({index,label,values});
 }
 const captions=headers.slice(1).map((h,i)=>aggregationLabels[ops[i]]+' of '+h);if(new Set([...headers,...captions].map(h=>h.toLowerCase())).size!==headers.length+captions.length)throw Error('Value captions conflict with source headings');
 const source=[headers,...records.map(r=>[r.label,...r.values])],report=[[headers[0],...captions],...groups.map((g,i)=>[g,...totals[i].map(aggregate)]),['Grand Total',...grand.map(aggregate)]],parts=nativePivotParts([[headers[0],headers[1]],['placeholder',0]],0,1),end=col(headers.length-1);
 parts['xl/worksheets/sheet1.xml']=worksheet(source);parts['xl/worksheets/sheet2.xml']=worksheet(report);
 const shared=`<cacheField name="${x(headers[0])}"><sharedItems count="${groups.length}">${groups.map(g=>`<s v="${x(g)}"/>`).join('')}</sharedItems></cacheField>`;
 parts['xl/pivotCache/pivotCacheDefinition1.xml']=root('pivotCacheDefinition',`<cacheSource type="worksheet"><worksheetSource ref="A1:${end}${source.length}" sheet="Source"/></cacheSource><cacheFields count="${headers.length}">${shared}${headers.slice(1).map(h=>`<cacheField name="${x(h)}"><sharedItems containsSemiMixedTypes="0" containsNonDate="1" containsString="0" containsNumber="1"/></cacheField>`).join('')}</cacheFields>`,`r:id="rId1" refreshOnLoad="1" recordCount="${records.length}" createdVersion="6" refreshedVersion="6" minRefreshableVersion="3"`);
 parts['xl/pivotCache/pivotCacheRecords1.xml']=root('pivotCacheRecords',records.map(r=>`<r><x v="${r.index}"/>${r.values.map(v=>`<n v="${v}"/>`).join('')}</r>`).join(''),`count="${records.length}"`);
 const field=`<pivotField axis="axisRow" showAll="0"><items count="${groups.length+1}">${groups.map((_,i)=>`<item x="${i}"/>`).join('')}<item t="default"/></items></pivotField>`;
 parts['xl/pivotTables/pivotTable1.xml']=root('pivotTableDefinition',`<location ref="A1:${end}${report.length}" firstHeaderRow="1" firstDataRow="1" firstDataCol="1"/><pivotFields count="${headers.length}">${field}${valueCols.map(()=>'<pivotField dataField="1" showAll="0"/>').join('')}</pivotFields><rowFields count="1"><field x="0"/></rowFields><rowItems count="${groups.length+1}">${groups.map((_,i)=>`<i><x v="${i}"/></i>`).join('')}<i t="grand"><x/></i></rowItems><colFields count="1"><field x="-2"/></colFields><colItems count="${valueCols.length}">${valueCols.map((_,i)=>`<i i="${i}"><x v="${i}"/></i>`).join('')}</colItems><dataFields count="${valueCols.length}">${captions.map((h,i)=>`<dataField name="${x(h)}" fld="${i+1}" subtotal="${ops[i]}"/>`).join('')}</dataFields><pivotTableStyleInfo name="PivotStyleMedium9" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="1"/>`,`name="LifeCarePivot" cacheId="1" dataCaption="Values" updatedVersion="6" minRefreshableVersion="3" createdVersion="6" rowGrandTotals="1" colGrandTotals="1" compact="1"`);
 return parts;
}
export async function nativeMultiMeasureWorkbook(rows,groupCol,valueCols,Zip,aggregation='sum'){const zip=new Zip();for(const [name,body] of Object.entries(nativeMultiMeasureParts(rows,groupCol,valueCols,aggregation)))zip.file(name,body);return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});}

// Row dimension + column dimension + 2–8 numeric measures; bounded standalone workbook.
export function nativeMultiMatrixParts(rows,rowCol,columnCol,valueCols,aggregation='sum'){
 if(!Array.isArray(rows)||rows.length<2||rows.length>10001||!Array.isArray(valueCols)||valueCols.length<2||valueCols.length>8)throw Error('Choose two grouping columns, 2–8 numeric value columns and 1–10,000 rows');
 const cols=[rowCol,columnCol,...valueCols],n=valueCols.length;
 const ops=measureAggregations(aggregation,n),aggregators=ops.map(numericAggregator),aggregate=(values,i)=>aggregators[i](values);
 if(new Set(cols).size!==cols.length||cols.some(c=>!Number.isInteger(c)||c<0||c>=rows[0].length))throw Error('Choose distinct valid columns');
 const headers=cols.map(c=>String(rows[0][c]??'').trim()),captions=headers.slice(2).map((h,i)=>aggregationLabels[ops[i]]+' of '+h);
 if(headers.some(h=>!h||h.length>100||/[\x00-\x1f]/.test(h))||new Set([...headers,...captions].map(h=>h.toLowerCase())).size!==headers.length+captions.length)throw Error('Use distinct nonempty headings without conflicting measure captions');
 const labels=[[],[]],maps=[new Map(),new Map()],records=[],totals=new Map(),rowTotals=[],colTotals=[],grand=Array.from({length:n},()=>[]);
 const empty=()=>Array.from({length:n},()=>[]),add=(target,values)=>{values.forEach((v,i)=>target[i].push(v));};
 for(const row of rows.slice(1)){
  const [a,b]=cols.slice(0,2).map((c,i)=>{const label=String(row[c]??'');if(!label.trim()||label.length>200||/[\x00-\x1f]/.test(label))throw Error('Invalid group label');const k=label.toLowerCase(),m=maps[i];if(!m.has(k)){if(m.size>=(i?100:1000))throw Error('Too many distinct grouping values');m.set(k,labels[i].length);labels[i].push(label);}return m.get(k);});
  if((labels[0].length+2)*(labels[1].length+1)*n>50000)throw Error('Pivot exceeds 50,000 result cells');
  const values=valueCols.map(c=>{const raw=row[c];if(typeof raw!=='number'&&(typeof raw!=='string'||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim())))throw Error('Value columns must be numeric');const v=Number(raw);if(!Number.isFinite(v))throw Error('Invalid numeric value');return v;});
  const k=a+':'+b;if(!totals.has(k))totals.set(k,empty());rowTotals[a]??=empty();colTotals[b]??=empty();add(totals.get(k),values);add(rowTotals[a],values);add(colTotals[b],values);add(grand,values);records.push({a,b,values});
 }
 const [rl,cl]=labels,source=[headers,...records.map(({a,b,values})=>[rl[a],cl[b],...values])];
 const report=[[headers[1],...cl.flatMap(c=>[c,...Array(n-1).fill('')]),'Grand Total',...Array(n-1).fill('')],[headers[0],...Array(cl.length+1).fill(captions).flat()],...rl.map((r,a)=>[r,...cl.flatMap((_,b)=>totals.get(a+':'+b)?.map(aggregate)??Array(n).fill('')),...rowTotals[a].map(aggregate)]),['Grand Total',...colTotals.flatMap(v=>v.map(aggregate)),...grand.map(aggregate)]];
 const parts=nativePivotParts([[headers[0],headers[2]],['placeholder',0]],0,1);
 parts['xl/worksheets/sheet1.xml']=worksheet(source);parts['xl/worksheets/sheet2.xml']=worksheet(report);
 const shared=labels.map((list,i)=>`<cacheField name="${x(headers[i])}"><sharedItems count="${list.length}">${list.map(g=>`<s v="${x(g)}"/>`).join('')}</sharedItems></cacheField>`).join('');
 parts['xl/pivotCache/pivotCacheDefinition1.xml']=root('pivotCacheDefinition',`<cacheSource type="worksheet"><worksheetSource ref="A1:${col(headers.length-1)}${source.length}" sheet="Source"/></cacheSource><cacheFields count="${headers.length}">${shared}${headers.slice(2).map(h=>`<cacheField name="${x(h)}"><sharedItems containsSemiMixedTypes="0" containsNonDate="1" containsString="0" containsNumber="1"/></cacheField>`).join('')}</cacheFields>`,`r:id="rId1" refreshOnLoad="1" recordCount="${records.length}" createdVersion="6" refreshedVersion="6" minRefreshableVersion="3"`);
 parts['xl/pivotCache/pivotCacheRecords1.xml']=root('pivotCacheRecords',records.map(({a,b,values})=>`<r><x v="${a}"/><x v="${b}"/>${values.map(v=>`<n v="${v}"/>`).join('')}</r>`).join(''),`count="${records.length}"`);
 const field=(axis,list)=>`<pivotField axis="${axis}" showAll="0"><items count="${list.length+1}">${list.map((_,i)=>`<item x="${i}"/>`).join('')}<item t="default"/></items></pivotField>`;
 const ci=cl.flatMap((_,b)=>valueCols.map((_,i)=>`<i i="${i}"><x v="${b}"/><x v="${i}"/></i>`)).join('')+valueCols.map((_,i)=>`<i t="grand" i="${i}"><x/><x v="${i}"/></i>`).join('');
 parts['xl/pivotTables/pivotTable1.xml']=root('pivotTableDefinition',`<location ref="A1:${col(report[0].length-1)}${report.length}" firstHeaderRow="1" firstDataRow="2" firstDataCol="1"/><pivotFields count="${headers.length}">${field('axisRow',rl)}${field('axisCol',cl)}${valueCols.map(()=>'<pivotField dataField="1" showAll="0"/>').join('')}</pivotFields><rowFields count="1"><field x="0"/></rowFields><rowItems count="${rl.length+1}">${rl.map((_,i)=>`<i><x v="${i}"/></i>`).join('')}<i t="grand"><x/></i></rowItems><colFields count="2"><field x="1"/><field x="-2"/></colFields><colItems count="${(cl.length+1)*n}">${ci}</colItems><dataFields count="${n}">${captions.map((h,i)=>`<dataField name="${x(h)}" fld="${i+2}" subtotal="${ops[i]}"/>`).join('')}</dataFields><pivotTableStyleInfo name="PivotStyleMedium9" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="1"/>`,`name="LifeCarePivot" cacheId="1" dataCaption="Values" updatedVersion="6" minRefreshableVersion="3" createdVersion="6" rowGrandTotals="1" colGrandTotals="1" compact="1"`);
 return parts;
}
export async function nativeMultiMatrixWorkbook(rows,rowCol,columnCol,valueCols,Zip,aggregation='sum'){const zip=new Zip();for(const [name,body] of Object.entries(nativeMultiMatrixParts(rows,rowCol,columnCol,valueCols,aggregation)))zip.file(name,body);return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});}

// Worker entry point: select only the requested native pivot format.
export async function exportNativePivotSnapshot(kind,p,Zip){
 if(!p||typeof Zip!=='function')throw Error('Invalid PivotTable export request.');
 const {rows,groupCol,rowCol,columnCol,valueCol,valueCols,aggregation}=p;
 switch(kind){
  case 'native-pivot':return nativePivotWorkbook(rows,groupCol,valueCol,Zip,aggregation);
  case 'native-matrix':return nativeMatrixWorkbook(rows,rowCol,columnCol,valueCol,Zip,aggregation);
  case 'native-multi':return nativeMultiMeasureWorkbook(rows,groupCol,valueCols,Zip,aggregation);
  case 'native-multi-matrix':return nativeMultiMatrixWorkbook(rows,rowCol,columnCol,valueCols,Zip,aggregation);
  default:throw Error('Unsupported PivotTable export.');
 }
}
