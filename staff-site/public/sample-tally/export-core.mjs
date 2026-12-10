// Pure helpers: authoritative, versioned export from one server response.
export function snapshotRows(snapshot){
 if(!snapshot || typeof snapshot.v!=='string' || !snapshot.v || typeof snapshot.generation!=='string' || !Array.isArray(snapshot.people) || !Array.isArray(snapshot.got) || !snapshot.details || typeof snapshot.details!=='object')throw Error('Incomplete server snapshot; export cancelled');
 const received=new Set(snapshot.got),seen=new Set();
 if(received.size!==snapshot.got.length)throw Error('Duplicate receipt in snapshot; export cancelled');
 const rows=[['name','barcode','original_barcode','status','received_at','device','list','remark']];
 for(const p of snapshot.people){
  if(!p||typeof p.name!=='string'||typeof p.barcode!=='string')throw Error('Invalid server record; export cancelled');
  if(p.barcode){if(seen.has(p.barcode))throw Error('Duplicate barcode in snapshot; export cancelled');seen.add(p.barcode);}
  const got=received.has(p.barcode),d=got&&Object.hasOwn(snapshot.details,p.barcode)?snapshot.details[p.barcode]:null;
  if(got&&(!d||!Number.isFinite(d.t)||d.t<1||d.t>8640000000000000))throw Error('Invalid receipt in snapshot; export cancelled');
  if(got&&p.absent)throw Error('Conflicting attendance in snapshot; export cancelled');
  rows.push([p.name,p.barcode,p.was||'',p.absent?'not attended':got?'received':'missing',got&&d.t>1?new Date(d.t).toISOString():'',got?d.d||'':'',snapshot.label||'',snapshot.note||'']);
 }
 for(const bc of received)if(!bc||!seen.has(bc))throw Error('Unknown receipt in snapshot; export cancelled');
 return rows;
}
export async function confirmedExport({event,read,isCurrent,hasPending,project=snapshotRows}){
 if(!event||!isCurrent()||hasPending())throw Error('Resolve waiting scans and select an event before exporting');
 const snapshot=await read(event);
 if(!isCurrent()||hasPending())throw Error('Event or session changed during export; retry');
 return project(snapshot);
}
// CSV is a fallback for spreadsheet software: neutralize formula-like text, including leading whitespace/control characters.
export function safeCsvCell(value){const s=String(value??'');return /^[\s\u0000-\u001f\u007f]*[=+@\-]|^[\t\r\n]/u.test(s)?"'"+s:s;}
// Persist the exact post-acknowledgement state before dropping a write-ahead record.
// A failed local write leaves the original operation available for idempotent replay.
export async function settleQueuedScan({queue,blocked,record,reason='',persist}){
 if(!queue.includes(record))throw Error('Waiting scan changed; refresh before retrying');
 const next={queue:queue.filter(x=>x!==record),blocked:reason?[...blocked,{...record,reason}]:blocked};
 try{await persist(next);}catch{const e=Error('Device storage could not save scan confirmation. Original scan retained for safe retry.');e.code='QUEUE_PERSIST_FAILED';throw e;}
 return next;
}

// A successful HTTP status alone is not a valid scan acknowledgement.
export function scanAcknowledgement(value){
 if(!value||!['ok','dup','unknown','absent'].includes(value.status)||(['ok','dup'].includes(value.status)&&(!Number.isFinite(value.received_at)||value.received_at<1||typeof value.name!=='string'||typeof value.device!=='string'))){const e=Error('Invalid scan confirmation; original operation retained for retry');e.status=503;throw e;}
 return value;
}

// Current barcode mapping report; not a full historical audit log.
export function barcodeChangeRows(snapshot){
 snapshotRows(snapshot);
 return [['name','original_barcode','new_barcode','type','list','remark'],...snapshot.people.filter(p=>p.reg).map(p=>[p.name,p.was||'',p.barcode,p.add?'added person':p.was?'replaced':'registered',snapshot.label||'',snapshot.note||''])];
}

// Dedicated manager-only report, with explicit coverage. Never infer earlier edits.
export function barcodeHistoryRows(snapshot){
 if(!snapshot||!snapshot.v||!snapshot.generation||!Array.isArray(snapshot.history)||typeof snapshot.coverage!=='string'||!Number.isInteger(snapshot.limit)||snapshot.history.length>snapshot.limit)throw Error('Incomplete barcode history; export cancelled');
 const seen=new Set(),rows=[['event','recorded_at_utc','event_generation','participant_id','name','action','previous_barcode','new_barcode','actor_id','actor_name','actor_role','receipt_effect','coverage','change_id']];
 if(!snapshot.history.length)rows.push([snapshot.label||'','','','','','','','','','','','',snapshot.coverage,'']);
 for(const e of snapshot.history){
  if(!e||typeof e.id!=='string'||!e.id||seen.has(e.id)||!Number.isFinite(e.t)||e.t<1||e.t>8640000000000000||!['replaced','registered','added participant','unlinked','removed registration'].includes(e.action)||!['preserved','created','removed','none'].includes(e.receipt)||!['pic','admin'].includes(e.actorRole)||!['generation','participant','name','from','to','actor','actorName'].every(k=>typeof e[k]==='string'))throw Error('Invalid barcode history; export cancelled');
  seen.add(e.id);rows.push([snapshot.label||'',new Date(e.t).toISOString(),e.generation,e.participant,e.name,e.action,e.from,e.to,e.actor,e.actorName,e.actorRole,e.receipt,snapshot.coverage,e.id]);
 }
 return rows;
}
// Counts use the same authoritative snapshot; no local queued scans included.
export function eventReportRows(snapshot){
 const data=snapshotRows(snapshot).slice(1);
 if(!Array.isArray(snapshot.events))throw Error('Incomplete scan attempt log');
 const counts={received:0,missing:0,'not attended':0},devices=new Map();let unregistered=0;
 for(const r of data){counts[r[3]]++;if(r[3]==='missing'&&!r[1])unregistered++;if(r[3]==='received'){const k=r[5]||'(Unspecified)';devices.set(k,(devices.get(k)||0)+1);}}
 const expected=counts.received+counts.missing;
 return [['section','metric','value'],['Event','Name',snapshot.label||''],['Event','Snapshot version',snapshot.v],['Event','Archived',snapshot.archived?'Yes':'No'],['Participants','Total',data.length],['Participants','Expected',expected],['Participants','Received',counts.received],['Participants','Outstanding',counts.missing],['Participants','Outstanding without barcode',unregistered],['Participants','Not attended',counts['not attended']],['Participants','Completion',expected?(100*counts.received/expected).toFixed(1)+'%':'N/A'],['Retained scan attempts','Unknown / absent',snapshot.events.filter(e=>e.type==='u').length],['Retained scan attempts','Duplicate',snapshot.events.filter(e=>e.type==='d').length],['Coverage','Scan attempt counts','Retained log only (up to 10,000 entries); not lifetime totals'],...Array.from(devices,([d,n])=>['Received by recorded scanner',d,n]),...receiptTimeRows(data)];
}

// Manager overview contains only aggregates. Reject malformed snapshots before display/export.
export function overviewRows(snapshot,{status='all',query=''}={}){
 if(!snapshot||!Number.isFinite(snapshot.asOf)||snapshot.asOf<=0||snapshot.asOf>8640000000000000||!Array.isArray(snapshot.items)||!['all','active','archived'].includes(status))throw Error('Invalid event overview');
 const ids=new Set(),items=[];const q=String(query).trim().toLowerCase();
 for(const e of snapshot.items){if(!e||typeof e.id!=='string'||!e.id||ids.has(e.id)||typeof e.label!=='string'||typeof e.version!=='string'||typeof e.archived!=='boolean'||!['total','received','missing','absent','unregistered'].every(k=>Number.isSafeInteger(e[k])&&e[k]>=0)||e.total!==e.received+e.missing+e.absent||e.unregistered>e.missing)throw Error('Invalid event counts');ids.add(e.id);if((status==='all'||e.archived===(status==='archived'))&&(!q||`${e.label} ${e.id}`.toLowerCase().includes(q)))items.push(e);}
 const totals={total:0,received:0,missing:0,absent:0,unregistered:0};for(const e of items)for(const k of Object.keys(totals))totals[k]+=e[k];
 const rate=e=>e.received+e.missing?(100*e.received/(e.received+e.missing)).toFixed(1)+'%':'N/A';
 const row=e=>[e.label,e.id,e.archived?'Archived':'Active',e.total,e.received,e.missing,e.absent,e.unregistered,rate(e),e.version,new Date(snapshot.asOf).toISOString()];
 return {items,totals,completion:rate(totals),rows:[['Event','Event ID','Status','Total','Received','Outstanding','Not attended','Missing barcode','Completion','Version','Snapshot UTC'],...items.map(row),['TOTAL','','Filtered events',totals.total,totals.received,totals.missing,totals.absent,totals.unregistered,rate(totals),'',new Date(snapshot.asOf).toISOString()]]};
}
const participantCollator=new Intl.Collator('en',{sensitivity:'base',numeric:true});
export function filterParticipants(people,{query='',kind='all',sort='name',details={}}={}){
 const tokens=String(query).toLowerCase().trim().split(/\s+/).filter(Boolean);
 const result=people.filter(p=>{if(!(kind==='all'||(kind==='unregistered'&&!p.barcode)||(kind==='registered'&&!!p.barcode)||(kind==='changed'&&!!p.was)||(kind==='waiting'&&!!details[p.barcode]?.pending)||(kind==='confirmed'&&!details[p.barcode]?.pending)))return false;if(!tokens.length)return true;const text=[p.name,p.barcode,p.was,p.device].map(x=>String(x??'').toLowerCase()).join(' ');return tokens.every(t=>text.includes(t));});
 const cmp=participantCollator;
 return result.sort((a,b)=>sort==='recent'?(b.received_at||0)-(a.received_at||0):sort==='oldest'?(a.received_at||0)-(b.received_at||0):cmp.compare(String(a[sort==='barcode'?'barcode':'name']??''),String(b[sort==='barcode'?'barcode':'name']??'')));
}

// Confirmed receipts only; historical sentinel timestamps remain explicitly unknown.
export function receiptTimeRows(data){
 const hours=new Map();let unknown=0;const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
 for(const r of data){if(r[3]!=='received')continue;if(!r[4]){unknown++;continue;}const d=new Date(r[4]);if(!Number.isFinite(d.getTime()))throw Error('Invalid receipt time');const p=Object.fromEntries(fmt.formatToParts(d).map(x=>[x.type,x.value])),k=`${p.year}-${p.month}-${p.day} ${p.hour}:00 MYT`;hours.set(k,(hours.get(k)||0)+1);}
 return [['Coverage','Receipt times','Confirmed receipts grouped by recorded hour (Malaysia time); not scan attempts or historical event trends'],...Array.from(hours).sort(([a],[b])=>a.localeCompare(b)).map(([k,n])=>['Received by hour',k,n]),['Received by hour','Time unknown',unknown]];
}

// Export selected fields from a fresh confirmed snapshot, never from waiting local scans.
export function customReportRows(snapshot,{status='all',barcode='all',includeDevice=false,includeRemark=false}={}){
 if(!['all','received','missing','not attended'].includes(status)||!['all','registered','unregistered','changed'].includes(barcode))throw Error('Invalid report filters');
 const [header,...rows]=snapshotRows(snapshot),columns=[0,1,2,3,4,6];if(includeDevice)columns.push(5);if(includeRemark)columns.push(7);
 const project=r=>columns.map(i=>r[i]);return [project(header),...rows.filter(r=>(status==='all'||r[3]===status)&&(barcode==='all'||barcode==='registered'&&!!r[1]||barcode==='unregistered'&&!r[1]||barcode==='changed'&&!!r[2])).map(project)];
}

// Chart rows from a validated manager snapshot. No participant records or local scans.
export function overviewChartRows(projection,order='outstanding',limit=12){
 if(!projection||!Array.isArray(projection.items)||!['outstanding','completion','received','name'].includes(order)||!Number.isInteger(limit)||limit<1||limit>25)throw Error('Invalid chart settings');
 const items=projection.items.map(e=>({id:e.id,label:e.label,received:e.received,missing:e.missing,expected:e.received+e.missing,completion:e.received+e.missing?e.received/(e.received+e.missing):null}));
 const byName=(a,b)=>a.label.localeCompare(b.label)||a.id.localeCompare(b.id);
 items.sort((a,b)=>(order==='outstanding'?b.missing-a.missing:order==='received'?b.received-a.received:order==='completion'?(a.completion??2)-(b.completion??2):0)||byName(a,b));
 return {total:items.length,items:items.slice(0,limit)};
}

// A single scan keeps the existing receipt and attendance rules intact.
export function partitionParticipants(people,details={}){
 const got=[],miss=[],absent=[];let pendingCount=0;
 for(const p of people){if(p.absent)absent.push(p);if(p.received_at){got.push(p);if(details[p.barcode]?.pending)pendingCount++;}else if(!p.absent)miss.push(p);}
 return {got,miss,absent,pendingCount};
}

// Distinguish confirmed receipts from locally queued scans in every event counter.
export function eventScanCounts(people,details={}){
 const {got,miss,absent,pendingCount}=partitionParticipants(people,details);
 const expected=got.length+miss.length,received=got.length-pendingCount;
 return {total:people.length,expected,received,missing:miss.length,waiting:pendingCount,absent:absent.length,completion:expected?Math.round(received/expected*100):0};
}
// Preview the exact merge rules; original barcodes cannot be reintroduced.
export function mergeReview(existing,incoming){
 const byBarcode=new Map(),byName=new Map(),seen=new Set(),out={added:0,unchanged:0,renamed:0,reserved:0,duplicates:0};
 const index=p=>{for(const k of [p.barcode,p.was])if(k&&!byBarcode.has(k))byBarcode.set(k,p);if(!p.barcode&&!byName.has(p.name.toLowerCase()))byName.set(p.name.toLowerCase(),p);};
 existing.forEach(index);
 for(const row of incoming){const p={name:row.name.trim(),barcode:row.barcode.trim()};if(!p.name)continue;
  if(p.barcode&&seen.has(p.barcode)){out.duplicates++;continue;}if(p.barcode)seen.add(p.barcode);
  const old=p.barcode?byBarcode.get(p.barcode):byName.get(p.name.toLowerCase());
  if(!old){out.added++;index(p);}else if(old.barcode!==p.barcode)out.reserved++;else if(old.name!==p.name)out.renamed++;else out.unchanged++;
 }return out;
}
export function missingReportRows(snapshot){const [header,...rows]=snapshotRows(snapshot);const columns=[0,1,2,6,7],project=r=>columns.map(i=>r[i]);return [project(header),...rows.filter(r=>r[3]==='missing').map(project)];}
