import {watchTallyUpdate} from './update-check.mjs';
import {modelFiles} from './vision-core.mjs';
import {parsePhotoNamelist,suggestPhotoParticipants,focusedOcrEvidence,batchOcrEvidence,compareRecognitionSources,recognitionRecommendation} from './photo-namelist.mjs';
import {partitionParticipants,filterParticipants,overviewRows,overviewChartRows,eventScanCounts,mergeReview} from './export-core.mjs';
import {createVaultWriter} from './vault-lock.mjs';
import {VAULT_PREFIX,credentialSlots,chooseStaffVault,mergeWaiting,adoptAbandonedVaults} from './vault-recovery.mjs';
const vaultWriter=createVaultWriter();
let signingIn=false, unknownChoice=null, searchTimer=null;
const staffSite=document.querySelector('meta[name=lc-staff-only]')!==null;
let issuedAccess=null, issuingAccess=false, accessEpoch=0;
const $ = s => document.querySelector(s);
let labels = {}, notes = {}, noteDirty = false;
let busy = false, pend = false, lastSync = 0, ev = [], ac = null;
let queue = [], blocked = [], caches = {}, role = '', generation = '', archived = false, audit = [], queueJob = null, cryptoKey = null, cacheSlot = '', saveJob = Promise.resolve(), scanBusy = false;
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'main';
const manager=()=>role==='admin'||role==='pic';
let eventVersions={}, previewVersion='', previewTarget='', createOp='', sessionExpires=null;
let photoState=null;
let importSequence=0,creatingEvent=false,uploadBusy=false,emptyCreateOp='',emptyCreateKey='';
let eventChoices=[],rateUntil=0,overview=null,overviewSequence=0,overviewPage=0;
const pages={l1:0,l2:0,absentList:0,rv:0}, PAGE_SIZE=100;
function pageSlice(items,page,size=PAGE_SIZE){const last=Math.max(0,Math.ceil(items.length/size)-1),index=Math.max(0,Math.min(last,page));return {index,last,start:index*size,items:items.slice(index*size,(index+1)*size)};}
function paged(id,items,rerender){const page=pageSlice(items,pages[id]);pages[id]=page.index;let bar=document.getElementById(id+'Pager');if(!bar){bar=document.createElement('div');bar.id=id+'Pager';bar.className='row';bar.style.cssText='align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:8px 0';document.getElementById(id).after(bar);}bar.hidden=items.length<=PAGE_SIZE;bar.replaceChildren();if(!bar.hidden){const button=(label,delta,disabled)=>{const b=document.createElement('button');b.type='button';b.className='btn alt';b.textContent=label;b.disabled=disabled;b.onclick=()=>{pages[id]+=delta;rerender()};return b};const status=document.createElement('span');status.setAttribute('aria-live','polite');status.textContent=(page.start+1)+'–'+(page.start+page.items.length)+' of '+items.length;bar.append(button('Previous',-1,page.index===0),status,button('Next',1,page.index===page.last));}return page;}
function resetPages(){Object.keys(pages).forEach(k=>pages[k]=0);}

let accountToken='',accountFactor='',accountCode='',picBinding='';
let code = sessionStorage.getItem('lc-tally:code') || '', batch = localStorage.getItem('lc-tally:batch') || '';
let people = [], scanner = null, last = '', lastT = 0, wl = null, cur = 'scan', pr = [], sel = new Set(), shown = [];
let v = 0, base = [], det = {}, gotSet = new Set();
let dev = localStorage.getItem('lc-tally:dev');
if (!dev) { dev = 'D' + Math.random().toString(36).slice(2, 5).toUpperCase(); localStorage.setItem('lc-tally:dev', dev); }

async function api(path, body, list) {
  if (!code) throw new Error('Sign in first');
  if(Date.now()<rateUntil){const e=new Error('Rate limit; waiting scans retained. Retry shortly.');e.status=429;throw e;}
  if (body) body = {...body, device: body.device || dev, op: body.op || crypto.randomUUID()};
  const r = await fetch('/api/sample-tally/' + path, {
    method: body ? 'POST' : 'GET', cache:'no-store', credentials:'same-origin', redirect:'error',
    headers: { 'x-code': code, ...(picBinding?{'x-lc-pic-binding':picBinding}:{}), ...(accountToken?{authorization:'Bearer '+accountToken}:{}), 'x-list': encodeURIComponent(list || batch), 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
  });
  const d = await r.json().catch(() => ({}));
  if(r.status===429)rateUntil=Date.now()+Math.max(1000,Math.min(60000,(Number(r.headers.get('retry-after'))||60)*1000));
  if (!r.ok) { const ref=r.headers.get('x-support-reference');const e = new Error((d.error || 'Error ' + r.status)+(ref?' (Support ref: '+ref+')':'')); e.status = r.status; throw e; }
  return d;
}
const isNet = e => e instanceof TypeError || e.name === 'TimeoutError' || e.name === 'AbortError' || e.status >= 500 || e.status === 429;
const bytes = a => typeof a==='string'?Uint8Array.from(atob(a),c=>c.charCodeAt(0)):Uint8Array.from(a), b64=a=>{let out='';for(let i=0;i<a.length;i+=8192)out+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(out)}, enc = new TextEncoder(), dec = new TextDecoder();
async function vaultScope(pass){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode('sample-tally:'+pass))),b=>b.toString(16).padStart(2,'0')).join('');}
async function deriveVaultKey(pass,salt){const material=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:210000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function readVault(pass,scope){const stored=JSON.parse(localStorage.getItem(VAULT_PREFIX+scope)||'null');if(!stored)return null;const key=await deriveVaultKey(pass,bytes(stored.salt));return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(stored.iv)},key,bytes(stored.data))));}
async function openVault(pass,scope,staff=false,credential=null) {
  if(!vaultWriter.holds(scope))throw Error('Offline writer lock unavailable');
  if (!crypto.subtle) throw Error('Secure HTTPS is required for offline storage');
  cacheSlot = VAULT_PREFIX+scope;
  const stored = JSON.parse(localStorage.getItem(cacheSlot)||'null'), salt = stored?bytes(stored.salt):crypto.getRandomValues(new Uint8Array(16));
  cryptoKey = await deriveVaultKey(pass,salt);
  queue=[];blocked=[];caches={};
  if(stored){const data=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(stored.iv)},cryptoKey,bytes(stored.data))));queue=data.queue||[];blocked=data.blocked||[];caches=data.caches||{}}
  window.vaultSalt=Array.from(salt);
  if(staff){const recovered=await adoptAbandonedVaults({storage:localStorage,writer:vaultWriter,credential:credential||await vaultScope(pass),active:scope,read:s=>readVault(pass,s),persist:saveQ,state:{queue,blocked}});queue=recovered.queue;blocked=recovered.blocked;}
  // Old queued scans lack event generation: never replay against a potentially replaced list.
  if(localStorage.getItem('lc-tally:q')) { await vaultWriter.acquire(); const old=JSON.parse(localStorage.getItem('lc-tally:q')||'[]'); if(old.length){blocked.push(...old.map(q=>({...q,reason:'Legacy scan: verify against the original event before rescanning'})));await saveQ()}localStorage.removeItem('lc-tally:q') }
  localStorage.removeItem('lc-tally:code'); showQueue();
}
function saveQ(state={queue,blocked}){ if(!cryptoKey||!vaultWriter.holds(cacheSlot.slice(VAULT_PREFIX.length)))return Promise.reject(Error('Offline storage not initialized or writer lock unavailable'));const key=cryptoKey,slot=cacheSlot,salt=window.vaultSalt,payload=JSON.stringify({...state,caches});saveJob=saveJob.catch(()=>{}).then(async()=>{const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(payload));localStorage.setItem(slot,JSON.stringify({salt,iv:Array.from(iv),data:b64(new Uint8Array(data))}))});return saveJob; }
function showQueue(){ $('#queuePanel').textContent=queue.length+' waiting · '+blocked.length+' needs review'+(blocked.length?'\n'+blocked.slice(0,20).map(q=>q.l+' / '+q.b+' — '+q.reason).join('\n'):''); }
function restoreCache(){const c=caches[batch];v=c?.v||0;generation=c?.generation||'';base=c?.people||[];det=structuredClone(c?.details||{});gotSet=new Set(c?.got||[]);ev=c?.events||[];archived=!!c?.archived;audit=c?.audit||[];if(c){labels[batch]=c.label;notes[batch]=c.note;/* role is established only by server sign-in */}applyQueue();merge();render();applyRole();}
function applyQueue(){const index=new Map();for(const p of base){if(p.absent||!p.barcode)continue;if(p.barcode&&!index.has(p.barcode))index.set(p.barcode,p.barcode);if(p.was&&!index.has(p.was))index.set(p.was,p.barcode);}queue.filter(q=>q.l===batch&&q.g===generation).forEach(q=>{const k=index.get(q.b);if(!k||gotSet.has(k)&&det[k]&&!det[k].pending)return;gotSet.add(k);det[k]={t:q.t,d:q.d,pending:true}})}
function setLoginStatus(text,state='info'){const el=$('#signInStatus');el.hidden=!text;el.textContent=text;el.dataset.state=state;}
function setSync(k,msg){ const t=lastSync?new Date(lastSync).toLocaleTimeString():'never';$('#st').textContent=(archived?'Archived · ':'')+(k==='ok'?'Online · '+t:k==='sync'?'Syncing…':k==='off'?'Offline · '+t:'Sync failed: '+(msg||''))+(queue.length?' · '+queue.length+' waiting':'')+(blocked.length?' · '+blocked.length+' review':'');showQueue() }
async function scanRequest(body,list){const {scanAcknowledgement}=await import('./export-core.mjs');return scanAcknowledgement(await api('scan',body,list));}
async function settleScan(q,reason=''){const {settleQueuedScan}=await import('./export-core.mjs');const key=cryptoKey,slot=cacheSlot;const result=await settleQueuedScan({queue,blocked,record:q,reason,persist:saveQ});if(!key||cryptoKey!==key||cacheSlot!==slot)throw Error('Access changed; recover waiting scans with authorized access');queue=result.queue;blocked=result.blocked;}
async function flushQueue(){if(queueJob)return queueJob;const key=cryptoKey,slot=cacheSlot,credential=code,token=accountToken;const current=()=>!!key&&cryptoKey===key&&cacheSlot===slot&&code===credential&&accountToken===token;queueJob=(async()=>{while(queue.length){if(!current())throw Error('Access changed; waiting scans retained.');if(!navigator.onLine)throw Error('Connection lost; waiting scans retained.');const q=queue[0];let reason='';try{const r=await scanRequest({barcode:q.b,device:q.d,t:q.t,generation:q.g,op:q.op},q.l);if(!['ok','dup'].includes(r.status))reason='Server rejected: '+r.status;}catch(e){if(e.status===409||e.status===400)reason=e.message;else throw e;}if(!current())throw Error('Access changed; waiting scans retained.');await settleScan(q,reason);}if(current())showQueue()})().finally(()=>queueJob=null);return queueJob;}
function applyRole(){const admin=manager();const signedIn=!!role;$('.tally-toolbar').hidden=!signedIn;$('#signOut').hidden=!signedIn;$('#rememberCurrent').hidden=!(staffSite&&role==='pic');$('#saveCode').hidden=signedIn;$('#code').hidden=signedIn;$('#loginCodeLabel').hidden=signedIn;$('#showCodeLabel').hidden=signedIn;$('#rememberArea').hidden=!staffSite||signedIn;$('#rf').hidden=!signedIn;for(const id of ['ex1','exa','exa2'])$('#'+id).hidden=!admin;if(photoState&&!photoCurrent())clearPhoto();$('#handoffTab').hidden=$('#handoffHint').hidden=role!=='staff';$('#roleInfo').textContent=role?role==='admin'?'Administrator':role==='pic'?'PIC':'Scanner staff':'Sign in to access your event.';$('#issuePic').hidden=role!=='admin';$('#picCodeArea').hidden=role!=='admin';$('#transferArea').hidden=role!=='admin'||!batch||!archived;$('#clr').hidden=role!=='admin';$('#deleteEvent').hidden=role!=='admin'||!batch||!archived;$('#accessArea').hidden=!admin;$('#inviteStaff').disabled=!admin||!batch||archived||issuingAccess;$('#inviteHint').textContent=!batch?'Select an active screening event first.':archived?'Archived events cannot issue staff links.':'';$('#issuePic').disabled=role!=='admin'||issuingAccess;if(role){$('#accountAccess').hidden=true;$('#accountAccess').open=false;}else if(!admin){clearIssuedAccess();}$('#adminArea').hidden=!admin;$('#exc').hidden=$('#exHistory').hidden=$('#exReport').hidden=$('#overviewPanel').hidden=$('#customReport').hidden=!admin;$('#selAll').hidden=$('#rmSel').hidden=!admin||archived;renderUnknownChoice();$('#manBtn').disabled=$('#camBtn').disabled=!role||!batch||archived;document.querySelectorAll('[data-unl],[data-undo],[data-s],[data-attend],[data-replace]').forEach(x=>x.hidden=!admin||archived);}

function merge() {
  people = base.map(p => ({ ...p, received_at: gotSet.has(p.barcode) ? ((det[p.barcode] || {}).t || 1) : null, device: (det[p.barcode] || {}).d || '' }));
}
let offlineCacheDirty=false;
async function load(){
 if(!code||!cryptoKey||!batch)return;if(!navigator.onLine){setSync('off');return;}if(scanBusy){pend=true;return}if(busy){pend=true;return}busy=true;setSync('sync');const b0=batch, c0=code, key0=cryptoKey;const current=()=>batch===b0&&code===c0&&cryptoKey===key0;
 try{let cacheSaved=true;await flushQueue();if(!current()){pend=true;return;}const r=await api('list?v='+encodeURIComponent(v),undefined,b0);if(!current()){pend=true;return}role=r.role;eventVersions[batch]=r.v;generation=r.generation;archived=r.archived;if(regContext&&(regContext.version!==r.v||regContext.generation!==generation||archived||!manager())){closeReg();flash('err','Event updated. Reopen the barcode dialog to continue.');}
 if(!r.people&&caches[batch]){gotSet=new Set(caches[batch].got);det=structuredClone(caches[batch].details||{});}
 if(r.people){base=r.people;v=r.v;gotSet=new Set(r.got||[]);det=r.details||{};ev=r.events||[];labels[batch]=r.label;notes[batch]=r.note}audit=r.audit||[];
 if(r.people||!caches[batch]||offlineCacheDirty){caches[batch]={v,generation,people:base,got:[...gotSet],details:structuredClone(det),events:ev,label:labels[batch],note:notes[batch],archived,role,audit};try{await saveQ();if(current())offlineCacheDirty=false;}catch{cacheSaved=false;if(current())offlineCacheDirty=true;}}
 if(!current()){pend=true;return;}
 applyQueue();lastSync=Date.now();merge();render();setSync(!navigator.onLine?'off':cacheSaved?'ok':'fail',cacheSaved?'':'Online data loaded; offline cache not saved. Keep this tab open and refresh.');
 }catch(e){if(!current()){pend=true;return;}if(e.status===401||e.status===403){lockAccess(e.message)}setSync(isNet(e)?'off':'fail',e.message)}finally{busy=false;if(pend){pend=false;load()}}
}

const pk = p => p.barcode || p.id;
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function hit(p, q) { q = q.toLowerCase(); return !q || p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q); }

function render() {
  const {got,miss,absent,pendingCount}=partitionParticipants(people,det);
  $('#n').textContent = got.length-pendingCount;
  const o = $('#bq').selectedOptions[0]; if (o) o.textContent = '📋 ' + (labels[batch] || batch) + ' · '+batch.slice(0,8) + (archived?' · Archived':'') + ' (' + people.length + ')';
  $('#bnote').textContent = notes[batch] || '';
  $('#of').textContent = 'of ' + (got.length+miss.length) + ' expected · ' + miss.length + ' missing · '+pendingCount+' waiting · ' + absent.length + ' not attended';
  $('#pb').style.width = (got.length+miss.length) ? ((got.length-pendingCount) / (got.length+miss.length) * 100) + '%' : '0';
  document.querySelector('[data-t=pending]').innerHTML = '⏳<br>Missing (' + miss.length + ')';
  document.querySelector('[data-t=done]').innerHTML = '✅<br>Received (' + (got.length-pendingCount) + ')';
  shown=filterParticipants(miss,{query:$('#q1').value,kind:$('#missingFilter').value,sort:$('#missingSort').value,details:det});
  const d=filterParticipants(got,{query:$('#q2').value,kind:$('#receivedFilter').value,sort:$('#receivedSort').value,details:det});
  $('#missingMatches').textContent=shown.length+' of '+miss.length+' missing';$('#receivedMatches').textContent=d.length+' of '+got.length+' scanned ('+pendingCount+' waiting)';
  const ms = new Set(shown.map(pk)); sel.forEach(b => { if (!ms.has(b)) sel.delete(b); });
  const missingPage=paged('l1',shown,render);const receivedPage=paged('l2',d,render);
  $('#l1').innerHTML = shown.length ? missingPage.items.map(p => `<li><label style="display:flex;gap:12px;align-items:center;flex:1;cursor:pointer"><input type="checkbox" data-s="${esc(pk(p))}"${sel.has(pk(p)) ? ' checked' : ''}><div>${esc(p.name)}<small>${esc(p.barcode || 'No barcode yet')}${p.was ? ' · original ' + esc(p.was) : ''}</small></div></label><div class="participant-actions"><button class="btn alt" data-replace="${esc(p.id)}">${p.barcode?'Replace barcode':'Register barcode'}</button>${p.reg ? '<button class="btn alt" data-unl="' + esc(p.barcode) + '">Unlink</button>' : ''}</div></li>`).join('')
    : `<li class="empty">${miss.length ? 'No matching participants.' : people.length ? '🎉 Everyone is in!' : '👋 No namelist yet. Add one in Setup.'}</li>`;
  $('#rmSel').textContent = 'Mark not attended (' + sel.size + ')'; $('#rmSel').disabled = !sel.size||archived||!manager();
  $('#l2').innerHTML = d.length ? receivedPage.items.map(p => `<li><div>${esc(p.name)}<small>${esc(p.barcode)}${p.was ? ' (original ' + esc(p.was) + ')' : ''} · ${((det[p.barcode]||{}).pending?'Waiting for sync':new Date(p.received_at).toLocaleTimeString())} · ${esc(p.device || '')}</small></div><div class="participant-actions"><button class="btn alt" data-replace="${esc(p.id)}">Replace barcode</button>${p.reg ? '<button class="btn alt" data-unl="' + esc(p.barcode) + '">Unlink</button>' : ''}<button class="btn alt" data-undo="${esc(p.barcode)}">Undo</button></div></li>`).join('')
    : '<li class="empty">'+(got.length?'No matching participants.':'Nothing yet. Time to scan! 📷')+'</li>';
  $('#absentPanel').hidden=!absent.length;$('#absentList').innerHTML=paged('absentList',absent,render).items.map(p=>`<li>${esc(p.name)} <button class="btn alt" data-attend="${esc(pk(p))}">Restore</button></li>`).join('');applyRole();if (cur === 'stats') renderStats();
}
function renderStats() {
  $('#statsEvent').textContent=batch?(labels[batch]||batch):'No event selected';
  const counts=eventScanCounts(people,det),tot=counts.expected,got=counts.received,pct=counts.completion;
  const un = ev.filter(e => e.type === 'u').length, du = ev.filter(e => e.type === 'd').length;
  $('#sg').innerHTML = [['Total', people.length], ['Expected', tot], ['Received', got], ['Missing', counts.missing], ['Waiting for sync', counts.waiting], ['Not attended', counts.absent], ['Completed', pct + '%'], ['Unknown scans', un], ['Duplicate attempts', du]].map(([k, x]) => `<div class="stat"><b>${x}</b><span>${k}</span></div>`).join('');
  const recent = [...ev].sort((a, b) => b.t - a.t).slice(0, 10);
  $('#se').innerHTML = recent.length ? recent.map(e => `<li><div>${e.type === 'u' ? '🤔 Unknown' : '⚠️ Duplicate'} · ${esc(e.b)}<small>${new Date(e.t).toLocaleTimeString()} · ${esc(e.d || '')}</small></div></li>`).join('') : '<li class="empty">No problems so far 🎉</li>';
  $('#se').innerHTML += audit.slice().reverse().map(a=>`<li><div>${esc(a.action)} · ${esc(a.detail)}<small>${new Date(a.t).toLocaleString()} · ${esc(a.d)}</small></div></li>`).join('');
}

function beep(seq) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.resume) ac.resume();
    let t = ac.currentTime;
    seq.forEach(([f, d, ty]) => { const o = ac.createOscillator(); o.type = ty || 'sine'; o.frequency.value = f; o.connect(ac.destination); o.start(t); o.stop(t + d); t += d + 0.07; });
  } catch (e) {}
}
function flash(cls, title, sub, bc) {
  const f = $('#flash'); f.className = cls;
  f.innerHTML = esc(title) + (bc ? '<span class="fc">' + esc(bc) + '</span>' : '') + (sub ? '<small>' + esc(sub) + '</small>' : '');
  clearTimeout(f._t); f._t = setTimeout(() => { f.className = ''; }, cls === 'ok' ? 3000 : 6000); f.onclick = () => { f.className = ''; };
  if (navigator.vibrate) navigator.vibrate(cls === 'ok' ? 60 : cls === 'dup' ? [80, 60, 80] : [300]);
  if (cls === 'ok') beep([[880, 0.12]]);
  else if (cls === 'dup') beep([[520, 0.12], [520, 0.12]]);
}

// An unknown scan is never an instruction to change a participant's barcode.
// Keep only the latest confirmed unknown in this tab, scoped to the active access/event.
function clearUnknownChoice(){unknownChoice=null;$('#unknownAction').hidden=true;$('#unknownBarcode').textContent='';}
function renderUnknownChoice(){
 const q=unknownChoice;
 if(!q||!manager()||archived||cur!=='scan'||q.event!==batch||q.generation!==generation||q.credential!==code||(sessionExpires&&Date.now()>=sessionExpires)||base.some(p=>p.barcode===q.barcode||p.was===q.barcode)){clearUnknownChoice();return;}
 $('#unknownBarcode').textContent=q.barcode;$('#unknownAction').hidden=false;
}
async function submit(bc){
 bc=String(bc).trim();const now=Date.now();if(!bc||scanBusy||!role||archived||!generation||(bc===last&&now-lastT<2500)||!$('#reg').hidden)return;clearUnknownChoice();scanBusy=true;last=bc;lastT=now;const l=batch,g=generation,c0=code;let unknownScan=false;
 try{while(busy)await new Promise(r=>setTimeout(r,40));if(l!==batch||g!==generation)throw Error('Event changed; scan again');const p=base.find(x=>x.barcode===bc||x.was===bc),k=p?.barcode||bc;const q={b:bc,t:now,d:dev,l,g,op:crypto.randomUUID()};
 // Write ahead before submitting; the same operation ID is replayed after timeouts.
 queue.push(q);try{await saveQ()}catch(e){queue=queue.filter(x=>x!==q);throw Error('Device storage unavailable; scan not saved')}
 if(queueJob)await queueJob; if(!queue.includes(q)){load();return}
 try{const r=await scanRequest({barcode:bc,device:dev,t:now,generation:g,op:q.op},l);await settleScan(q);if(l!==batch)return;
 if(r.status==='ok'){gotSet.add(r.via||bc);det[r.via||bc]={t:r.received_at,d:r.device};merge();render();flash('ok',r.name,'Sample received',bc)}else if(r.status==='dup'){flash('dup',r.name,'Already received',bc)}else{flash('err',r.status==='absent'?'Marked not attended':'Not on namelist','Check the barcode or ask an administrator',bc);if(r.status==='unknown'&&manager())unknownScan=true}load();
 }catch(e){if(e.code==='QUEUE_PERSIST_FAILED'){flash('err',e.message);setSync('fail',e.message);}else if(isNet(e)){if(p&&!p.absent&&l===batch){gotSet.add(k);det[k]={t:now,d:dev,pending:true};merge();render()}flash('dup','Waiting for sync',e.status===429?'Server busy; scan retained':'Not confirmed by server yet',bc);setSync(e.status===429?'fail':'off',e.message)}else{await settleScan(q,e.message);flash('err',e.message);setSync('fail',e.message)}}
 }catch(e){flash('err',e.message)}finally{scanBusy=false;showQueue();if(pend||unknownScan){pend=false;await load();}if(unknownScan&&!scanBusy&&last===bc&&lastT===now&&batch===l&&generation===g&&code===c0&&cur==='scan'&&$('#reg').hidden){unknownChoice={barcode:bc,event:l,generation:g,credential:c0};renderUnknownChoice();}}
}

let cameraVersion=0;
async function toggleCam() {
  const token=++cameraVersion;
  const stop=async active=>{try{await active?.stop()}catch{}try{active?.clear()}catch{}};
  if (scanner) { const active=scanner;scanner=null;await stop(active);$('#camBtn').textContent='Start camera';$('#torch').hidden=true;try{await wl?.release()}catch{}wl=null;return; }
  if(!role||!batch||archived||document.hidden||cur!=='scan'||!$('#reg').hidden||regCamera)return;
  let active;
  try {
    if(!navigator.mediaDevices?.getUserMedia||!window.Html5Qrcode)throw Error('Camera requires HTTPS and scanner library');
    active=new Html5Qrcode('cam',{verbose:false,experimentalFeatures:{useBarCodeDetectorIfSupported:false}});scanner=active;
    const config={fps:12,qrbox:(w,h)=>({width:Math.max(50,Math.floor(w*.85)),height:Math.max(50,Math.floor(Math.min(h*.6,220)))})};
    const valid=()=>token===cameraVersion&&scanner===active&&!document.hidden&&cur==='scan';
    const onCode=t=>{if(valid())submit(t)};
    try{await active.start({facingMode:{ideal:'environment'}},config,onCode,()=>{})}catch(first){if(!valid()){await stop(active);return}const cameras=await Html5Qrcode.getCameras();const rear=cameras.find(c=>/back|rear|environment/i.test(c.label))||cameras[cameras.length-1];if(!rear)throw first;if(!valid()){await stop(active);return}await active.start(rear.id,config,onCode,()=>{})}
    if(!valid()){await stop(active);return}
    $('#camBtn').textContent='Stop camera';
    try{const lock=await navigator.wakeLock.request('screen');if(!valid())await lock.release();else{wl=lock;lock.addEventListener('release',()=>{if(wl===lock)wl=null})}}catch{}
    if(!valid()){await stop(active);return}
    try{await active.applyVideoConstraints({width:{ideal:1920},height:{ideal:1080},advanced:[{focusMode:'continuous'}]})}catch{}
    try{if(valid()&&active.getRunningTrackCameraCapabilities().torchFeature().isSupported())$('#torch').hidden=false}catch{}
  }catch(e){await stop(active);if(token===cameraVersion){scanner=null;$('#camBtn').textContent='Start camera';$('#openDirect').hidden=window.top===window.self;flash('err','Camera unavailable','Allow camera access or use manual/hardware scanning.')}}
}

function showTab(t) {
  if(!role)t='setup';
  window.scrollTo(0, 0); if(regContext)closeReg(); if(t!=='scan')clearUnknownChoice();cur = t;
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === t));
  ['scan', 'pending', 'done', 'stats', 'setup'].forEach(id => $('#' + id).hidden = id !== t);
  if(t!=='setup')clearOverview();
  if (t !== 'scan' && scanner) toggleCam();
  if (t === 'stats') renderStats();
  if (t === 'done' || t === 'stats') load();
  if (t === 'scan') hwApply();
  if (t === 'setup'&&!signingIn) loadBatches();
}

function parseCSV(t) {
  t = t.replace(/^\uFEFF/, ''); const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { r.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; r.push(c); rows.push(r); r = []; c = ''; }
    else c += ch;
  }
  if (c || r.length) { r.push(c); rows.push(r); }
  return rows.filter(r => r.some(x => x.trim()));
}
function toCSV(rows) { return rows.map(r => r.map(x => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n'); }
const lazyScripts=new Map();function lazyScript(name,global){if(window[global])return Promise.resolve();if(!lazyScripts.has(name)){lazyScripts.set(name,new Promise((resolve,reject)=>{const el=document.createElement('script');el.src='/sample-tally/vendor/'+name;el.onload=()=>window[global]?resolve():reject(Error('Software unavailable'));el.onerror=()=>reject(Error('Connect online to load '+name));document.head.append(el);}).catch(e=>{lazyScripts.delete(name);throw e}));}return lazyScripts.get(name);}
async function download(name, rows, allowed=()=>true) {try{await lazyScript('exceljs.js','ExcelJS')}catch{}
  if(!allowed())throw Error('Access or export context changed');
  if(window.ExcelJS){try{const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Sample tally');ws.addRows(rows.map(r=>r.map(x=>String(x??''))));const bytes=await wb.xlsx.writeBuffer();if(!allowed())throw Error('Access or export context changed');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));a.download=name.replace(/\.csv$/,'.xlsx');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return;}catch(e){if(!allowed())throw Error('Access or export context changed');flash('err','Excel export failed; using CSV');}}
  const {safeCsvCell}=await import('./export-core.mjs');rows=rows.map(r=>r.map(safeCsvCell));
  if(!allowed())throw Error('Access or export context changed');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + toCSV(rows)], { type: 'text/csv' }));
  a.download = name; a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

// ---- namelist upload with duplicate check ----
// OCR drafts are memory-only, scoped to a particular signed-in manager and event.
function photoCurrent(state=photoState){return !!state&&state===photoState&&manager()&&code===state.credential&&accessEpoch===state.epoch&&accountToken===state.auth&&targetList()===state.target&&(!sessionExpires||Date.now()<sessionExpires);}
function renderEngineEvidence(state=photoState){
 const panel=$('#photoComparePanel'),output=$('#photoEngineCompare');const entries=Object.entries(state?.engineEvidence||{});panel.hidden=entries.length<2;output.textContent='';
 if(entries.length<2)return;
 try{const rows=compareRecognitionSources(entries.map(([engine,rows])=>({engine,rows})));const flagged=rows.filter(r=>r.status!=='Same barcode — verify');output.textContent=`${rows.length} distinct name labels; ${flagged.length} require special attention. All rows still require original-photo review.\n`+flagged.concat(rows.filter(r=>r.status==='Same barcode — verify')).slice(0,100).map(r=>`${r.name}: ${r.status}\n  ${r.readings.map(x=>x.engine+': '+(x.values.map(v=>v||'(blank)').join(', ')||'(not found)')).join(' | ')}`).join('\n')+(rows.length>100?'\nFirst 100 name labels shown; review all original rows.':'');}catch(e){output.textContent=e.message;}
}
function recordEngineEvidence(state,engine,rows){state.engineEvidence??={};state.engineEvidence[engine]=rows.map(r=>({n:r.n,b:r.b}));renderEngineEvidence(state);}
function clearEngineEvidence(state){if(state)state.engineEvidence={};renderEngineEvidence(state);}
function clearPhoto({keepRows=false}={}){
 const previous=photoState;photoState=null;clearEngineEvidence(previous);if(previous){previous.controller?.abort();for(const item of previous.photos)URL.revokeObjectURL(item.url);if(previous.reviewed&&!keepRows){pr=[];previewTarget='';previewVersion='';pages.rv=0;renderRv();}}
 for(const id of ['photoCamera','photoFile','photoAppend','photoText','photoVisionFiles','photoPaddleResult'])$('#'+id).value='';$('#photoBatchControls').hidden=true;$('#photoPage').replaceChildren();$('#photoPreview').removeAttribute('src');$('#photoPreview').hidden=true;$('#photoPreviewBox').hidden=true;$('#photoZoomControls').hidden=true;$('#photoCorrectionEvidence').textContent='';$('#photoCropPanel').hidden=true;$('#photoCropOutline').hidden=true;$('#photoCropPanel').open=false;$('#photoZoom').value='1';$('#photoPreview').style.transform='';$('#photoStickerResult').textContent='';$('#photoDraft').hidden=true;$('#photoConfirmArea').hidden=true;$('#photoConfirmed').checked=false;$('#photoStatus').textContent='';$('#photoHeader').checked=false;$('#photoMode').value='names';$('#photoSuggestions').textContent='';$('#photoOriginal').textContent='';$('#photoSource').hidden=true;$('#photoVisionInfo').textContent='No model folder selected.';$('#photoPaddleStatus').textContent='';$('#photoPaddleIssues').textContent='';$('#photoPaddleIssuePanel').hidden=true;$('#photoPaddleCompareOnly').checked=false;$('#photoReadEvidence').textContent='';$('#photoReadEvidencePanel').hidden=true;$('#photoVisionRotation').value='0';syncCreateControls();
}
function photoControls(){const current=photoCurrent(),blocked=creatingEvent||uploadBusy||!manager(),reading=!!photoState?.reading;$('#photoVisionRelease').disabled=blocked||reading||!current||!photoState?.visionFiles;$('#photoDocumentKind').disabled=blocked||reading||!current;$('#photoEngineAdvice').textContent=current?recognitionRecommendation($('#photoDocumentKind').value,!!photoState?.visionFiles):'';$('#photoCamera').disabled=$('#photoFile').disabled=blocked||reading;$('#photoAppend').disabled=blocked||reading||!current||photoState.photos.length>=5;$('#photoPage').disabled=blocked||reading||!current;$('#photoRemovePage').disabled=blocked||reading||!current;$('#photoLanguage').disabled=blocked||reading;$('#photoRead').disabled=$('#photoReadCompare').disabled=blocked||reading||!current||!photoState?.photos.length;$('#photoClear').disabled=uploadBusy||!photoState;$('#photoOcrCancel').disabled=!current||!photoState?.ocrRunning||!photoState?.controller||photoState.controller.signal.aborted;$('#photoReview').disabled=blocked||reading||!current;$('#photoText').disabled=$('#photoMode').disabled=$('#photoHeader').disabled=blocked||reading;$('#photoConfirmed').disabled=blocked||reading||!photoState?.reviewed;$('#photoSuggest').disabled=blocked||reading||!current||!$('#photoOriginal').textContent;$('#photoVisionFiles').disabled=$('#photoPaddleResult').disabled=$('#photoPaddleCompareOnly').disabled=blocked||reading||!current;$('#photoVisionRotation').disabled=$('#photoAutoRotate').disabled=$('#photoStickerRead').disabled=blocked||reading||!current;$('#photoVisionTest').disabled=blocked||reading||!current||!photoState?.visionFiles;$('#photoVisionRead').disabled=true;$('#photoVisionSave').disabled=blocked||reading||!current||!photoState?.visionTested;$('#photoVisionLoad').disabled=blocked||reading||!current;$('#photoVisionRemove').disabled=blocked||reading||!current;$('#photoVisionCancel').disabled=!current||!photoState?.controller||(!photoState?.visionStorageBusy&&!photoState?.visionRunning);for(const id of ['photoCropTop','photoCropRight','photoCropBottom','photoCropLeft','photoCropApply','photoCropReset','photoRegionSuggest'])$('#'+id).disabled=blocked||reading||!current;$('#photoCorrectionCheck').disabled=blocked||reading||!current;}
function invalidatePhotoReview(){if(!photoState)return;$('#photoReadEvidence').textContent='';$('#photoReadEvidencePanel').hidden=true;$('#photoCorrectionEvidence').textContent='';if(photoState.reviewed){pr=[];pages.rv=0;previewTarget='';previewVersion='';photoState.reviewed=false;renderRv();}$('#photoConfirmArea').hidden=true;$('#photoConfirmed').checked=false;syncCreateControls();}
function renderPhotoPage(){const state=photoState;if(!state)return;const page=state.photos[state.index];$('#photoBatchControls').hidden=false;const select=$('#photoPage');select.replaceChildren(...state.photos.map((_,i)=>new Option(`Photo ${i+1} of ${state.photos.length}`,String(i))));select.value=String(state.index);$('#photoPreview').src=page.url;$('#photoPreview').hidden=false;$('#photoPreviewBox').hidden=false;$('#photoZoomControls').hidden=false;$('#photoZoom').value=String(page.zoom||1);$('#photoPreviewBox').scrollLeft=0;$('#photoPreviewBox').scrollTop=0;$('#photoVisionRotation').value=String(page.rotation);$('#photoStickerResult').textContent=page.stickerMessage||'';renderPhotoCrop(page);layoutPhotoPreview();}
function layoutPhotoPreview(){const img=$('#photoPreview'),box=$('#photoPreviewBox'),stage=$('#photoPreviewStage'),page=photoState?.photos[photoState.index];if(!page||!img.naturalWidth||!img.naturalHeight||box.hidden)return;const side=page.rotation%180!==0,w=img.naturalWidth,h=img.naturalHeight,base=Math.min(1,(box.clientWidth||320)/(side?h:w),380/(side?w:h)),scale=base*(page.zoom||1);img.style.maxWidth='none';img.style.maxHeight='none';img.style.width=Math.round(w*scale)+'px';img.style.height=Math.round(h*scale)+'px';box.style.height=Math.round(Math.min(380,(side?w:h)*scale)+((page.zoom||1)>1?16:0))+'px';stage.style.width=Math.round(Math.max(box.clientWidth||320,(side?h:w)*scale))+'px';stage.style.height=Math.round((side?w:h)*scale)+'px';img.style.position='absolute';img.style.left='50%';img.style.top='50%';img.style.transform=`translate(-50%,-50%) rotate(${page.rotation}deg)`;const m=page.crop,outline=$('#photoCropOutline'),rw=(side?h:w)*scale,rh=(side?w:h)*scale;outline.hidden=!m||!Object.values(m).some(Boolean);if(!outline.hidden){outline.style.left=((stage.clientWidth-rw)/2+rw*m.left/100)+'px';outline.style.top=(rh*m.top/100)+'px';outline.style.width=(rw*(100-m.left-m.right)/100)+'px';outline.style.height=(rh*(100-m.top-m.bottom)/100)+'px';}}
const cropKeys=['Top','Right','Bottom','Left'];
function renderPhotoCrop(page){$('#photoCorrectionEvidence').textContent='';$('#photoCropPanel').hidden=false;for(const k of cropKeys)$('#photoCrop'+k).value=String(page.crop?.[k.toLowerCase()]||0);$('#photoCropStatus').textContent=page.crop?'Focus area applied. Review the whole original for omitted patients.':'Full photo used for recognition.';}
function changePhotoCrop(reset=false){const state=photoState;if(!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;const page=state.photos[state.index];try{const m=Object.fromEntries(cropKeys.map(k=>[k.toLowerCase(),reset?0:$('#photoCrop'+k).value.trim()===''?NaN:Number($('#photoCrop'+k).value)]));if(Object.values(m).some(n=>!Number.isInteger(n)||n<0||n>85)||m.left+m.right>90||m.top+m.bottom>90)throw Error('Use whole margins from 0 to 85%, keeping at least 10% in each direction.');if(cropKeys.every(k=>m[k.toLowerCase()]===(page.crop?.[k.toLowerCase()]||0)))return renderPhotoCrop(page);if((state.reviewed||$('#photoText').value||state.ocrPages)&&!confirm('Changing the focus area clears the recognition draft. Continue?'))return renderPhotoCrop(page);discardPhotoDraft(state);page.crop=Object.values(m).some(Boolean)?m:null;renderPhotoCrop(page);layoutPhotoPreview();syncCreateControls();$('#photoStatus').textContent='Recognition area updated. Recognise the photos again.';}catch(e){$('#photoCropStatus').textContent=e.message;}}
for(const k of cropKeys)$('#photoCrop'+k).oninput=()=>{$('#photoCorrectionEvidence').textContent='';};
$('#photoCropApply').onclick=()=>changePhotoCrop();$('#photoCropReset').onclick=()=>changePhotoCrop(true);
// Suggestions do not change the crop or the participant draft until explicitly applied.
$('#photoRegionSuggest').onclick=async()=>{const state=photoState;if(!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;const page=state.photos[state.index];state.reading=true;state.controller=new AbortController();syncCreateControls();try{const {recognizeNamelistPhoto}=await import('./photo-ocr.mjs');const m=await recognizeNamelistPhoto(page.file,$('#photoLanguage').value,{rotation:page.rotation,regionOnly:true,signal:state.controller.signal,report:t=>{if(photoCurrent(state))$('#photoCropStatus').textContent=t;}});if(!photoCurrent(state))return;if(!m){$('#photoCropStatus').textContent='Name/barcode headings uncertain. Keep full photo or choose margins manually.';return;}for(const k of cropKeys)$('#photoCrop'+k).value=String(m[k.toLowerCase()]);$('#photoCropStatus').textContent='Suggested margins filled in. Check that all names and corrections are retained; select Apply focus area to confirm.';}catch(e){if(photoCurrent(state))$('#photoCropStatus').textContent=e.message||'Field detection failed.';}finally{if(state===photoState){state.reading=false;state.controller=null;syncCreateControls();}}};
// Recheck a small region without replacing any previously reviewed values.
$('#photoCorrectionCheck').onclick=async()=>{const state=photoState;if(!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;const page=state.photos[state.index];const m=Object.fromEntries(cropKeys.map(k=>[k.toLowerCase(),$('#photoCrop'+k).value.trim()===''?NaN:Number($('#photoCrop'+k).value)]));if(Object.values(m).some(n=>!Number.isInteger(n)||n<0||n>85)||m.left+m.right>90||m.top+m.bottom>90||!Object.values(m).some(Boolean)){$('#photoCorrectionEvidence').textContent='Enter valid margins for a smaller recheck area. Include headings and both fields if possible. Do not apply the crop if you want to retain the draft.';return;}state.reading=true;state.ocrRunning=true;state.controller=new AbortController();syncCreateControls();$('#photoCorrectionEvidence').textContent='Preparing local printed OCR recheck…';try{const {recognizeNamelistPhoto}=await import('./photo-ocr.mjs');const input=await recognitionInput({...page,crop:m},state);const text=await recognizeNamelistPhoto(input.file,$('#photoLanguage').value,{rotation:input.rotation,signal:state.controller.signal,report:t=>{if(photoCurrent(state))$('#photoCorrectionEvidence').textContent=t;}});if(!photoCurrent(state)||state.controller.signal.aborted)return;let current=[];try{current=state.reviewed?pr:parsePhotoNamelist($('#photoText').value,{mode:$('#photoMode').value,skipHeader:$('#photoHeader').checked});}catch{}const evidence=focusedOcrEvidence(current,text);$('#photoCorrectionEvidence').textContent=evidence;}catch(e){if(photoCurrent(state))$('#photoCorrectionEvidence').textContent=(state.controller.signal.aborted?'OCR recheck cancelled.':(e.message||'OCR recheck failed.'))+' Previous draft kept.';}finally{if(state===photoState){state.reading=false;state.ocrRunning=false;state.controller=null;syncCreateControls();}}};

async function recognitionInput(page,state){if(!page.crop)return {file:page.file,rotation:page.rotation};const {prepareRecognitionPhoto}=await import('./photo-evidence.mjs');if(!photoCurrent(state))throw Error('Recognition cancelled.');const result=await prepareRecognitionPhoto(page,{signal:state.controller.signal});if(!photoCurrent(state))throw Error('Recognition cancelled.');return result;}
$('#photoZoom').onchange=()=>{if(!photoCurrent())return;const page=photoState.photos[photoState.index],zoom=Number($('#photoZoom').value);if(![1,1.5,2,3].includes(zoom))return;page.zoom=zoom;layoutPhotoPreview();$('#photoPreviewBox').scrollLeft=0;$('#photoPreviewBox').scrollTop=0;};
$('#photoPreview').onload=layoutPhotoPreview;window.addEventListener('resize',layoutPhotoPreview);
function discardPhotoDraft(state,{keepEvidence=false}={}){if(!keepEvidence){clearEngineEvidence(state);$('#photoPaddleStatus').textContent='';$('#photoPaddleIssues').textContent='';$('#photoPaddleIssuePanel').hidden=true;}$('#photoCorrectionEvidence').textContent='';invalidatePhotoReview();state.ocrPages=null;$('#photoText').value='';$('#photoOriginal').textContent='';$('#photoSuggestions').textContent='';$('#photoSource').hidden=true;$('#photoDraft').hidden=true;}
function choosePhoto(e){const selected=Array.from(e.target.files);const append=e.target.id==='photoAppend';e.target.value='';if(!selected.length||!manager()||creatingEvent||uploadBusy||photoState?.reading)return;if(!targetList()){flash('err','Choose or create a screening event first');return;}const previous=append&&photoCurrent()?photoState:null;const combined=[...(previous?.photos.map(p=>p.file)||[]),...selected];if(combined.length>5||combined.reduce((n,f)=>n+f.size,0)>45e6||selected.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||!f.size||f.size>15e6)){$('#photoStatus').textContent='Choose up to five JPEG, PNG or WebP photos, 15 MB each and 45 MB total.';return;}if(previous){if((previous.reviewed||$('#photoText').value)&&!confirm('Adding a photo clears the current recognition draft. Continue?'))return;discardPhotoDraft(previous);previous.photos.push(...selected.map(file=>({file,url:URL.createObjectURL(file),rotation:0})));previous.index=previous.photos.length-1;}else{if((pr.length||photoState)&&!confirm('Discard the current namelist preview and start a new photo draft?'))return;clearPhoto();importSequence++;pr=[];pages.rv=0;renderRv();previewTarget='';previewVersion='';photoState={photos:selected.map(file=>({file,url:URL.createObjectURL(file),rotation:0})),index:0,target:targetList(),credential:code,epoch:accessEpoch,auth:accountToken,version:eventVersions[targetList()]||'',reviewed:false,reading:false};}renderPhotoPage();$('#photoStatus').textContent=`${photoState.photos.length} photo(s) selected. Recognise and review every page.`;syncCreateControls();}
$('#photoCamera').onchange=$('#photoFile').onchange=$('#photoAppend').onchange=choosePhoto;
$('#photoPage').onchange=()=>{if(photoCurrent()&&!photoState.reading){photoState.index=Number($('#photoPage').value);renderPhotoPage();}};
$('#photoVisionRotation').onchange=()=>{if(photoCurrent()&&!photoState.reading){const state=photoState;const page=state.photos[state.index];const value=Number($('#photoVisionRotation').value);if(value!==page.rotation){if((state.reviewed||$('#photoText').value||state.ocrPages)&&!confirm('Changing rotation clears recognition results. Continue?')){$('#photoVisionRotation').value=String(page.rotation);return;}discardPhotoDraft(state);page.rotation=value;page.crop=null;page.stickerMessage='';renderPhotoPage();}}};
// Orientation checks and sticker candidates never publish or change participant records.
async function inspectSelectedPhoto(kind){const state=photoState;if(!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;const page=state.photos[state.index];state.reading=true;state.controller=new AbortController();syncCreateControls();try{if(kind==='rotation'){$('#photoStatus').textContent='Checking four orientations locally…';const {recognizeNamelistPhoto}=await import('./photo-ocr.mjs');if(!photoCurrent(state))return;const angle=await recognizeNamelistPhoto(page.file,$('#photoLanguage').value,{orientationOnly:true,signal:state.controller.signal,report:t=>{if(photoCurrent(state))$('#photoStatus').textContent=t;}});if(!photoCurrent(state))return;if(![0,90,180,270].includes(angle)){$('#photoStatus').textContent='Orientation uncertain. Rotate the photo manually.';return;}if(angle===page.rotation){$('#photoStatus').textContent='Current orientation appears best. Check the preview.';return;}if(confirm(`Suggested rotation: ${angle}°. Apply to this photo? Existing recognition draft will be cleared.`)){discardPhotoDraft(state);page.rotation=angle;page.crop=null;page.stickerMessage='';renderPhotoPage();$('#photoStatus').textContent='Suggested orientation applied. Check the preview before recognition.';}else $('#photoStatus').textContent='Orientation unchanged.';}else{page.stickerMessage='';$('#photoStickerResult').textContent='Detecting linear barcode stickers locally…';const {detectPhotoStickers}=await import('./photo-evidence.mjs');if(!photoCurrent(state))return;const values=await detectPhotoStickers(page.file,page.rotation,{signal:state.controller.signal});if(!photoCurrent(state))return;page.stickerMessage=values.length?`Barcode candidates (not assigned to patients):\n${values.join('\n')}\nCompare with the printed names and handwritten corrections.`:'No supported barcode stickers detected. Check the printed barcode numbers manually.';$('#photoStickerResult').textContent=page.stickerMessage;}}catch(e){if(photoCurrent(state))$(kind==='rotation'?'#photoStatus':'#photoStickerResult').textContent=e.message||'Local photo check failed.';}finally{if(state===photoState){state.reading=false;state.controller=null;syncCreateControls();}}}
$('#photoAutoRotate').onclick=()=>inspectSelectedPhoto('rotation');$('#photoStickerRead').onclick=()=>inspectSelectedPhoto('stickers');
$('#photoRemovePage').onclick=()=>{const state=photoState;if(!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;if(!confirm('Remove selected photo and clear its recognition draft?'))return;if(state.photos.length===1){clearPhoto();return;}discardPhotoDraft(state);URL.revokeObjectURL(state.photos.splice(state.index,1)[0].url);state.index=Math.min(state.index,state.photos.length-1);renderPhotoPage();$('#photoStatus').textContent='Photo removed. Recognise remaining photos again.';syncCreateControls();};
$('#photoClear').onclick=()=>{if(!uploadBusy)clearPhoto();};
// Only send software management messages; no photo, filename, draft or record data.
let ocrStorageBusy=false;
async function manageOfflineOCR(type){if(!manager()||ocrStorageBusy||photoState?.reading||uploadBusy||creatingEvent)return;const status=$('#photoOcrStorageInfo'),language=$('#photoLanguage').value;
 const controller=navigator.serviceWorker?.controller;if(!controller||!new URL(controller.scriptURL).pathname.startsWith('/sample-tally/')){status.textContent='Open Sample Tally directly online and reload after saving your work to enable software preparation.';return;}
 if(type==='TALLY_OCR_REMOVE'&&!confirm('Remove the prepared OCR software from this device? Other tabs using OCR may need to prepare again. Photos, drafts and records are not deleted.'))return;
 ocrStorageBusy=true;const buttons=['photoOcrPrepare','photoOcrStorageStatus','photoOcrRemove'].map(id=>$('#'+id));buttons.forEach(b=>b.disabled=true);status.textContent='Checking software…';const channel=new MessageChannel();let timer;
 try{const ready=await new Promise((resolve,reject)=>{const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>reject(Error('No software response. Reopen Sample Tally online after saving your work, then check again.')),180000);};arm();channel.port1.onmessage=e=>{const m=e.data||{};if(m.error)reject(Error(m.error));else if(m.ready)resolve(m.ready);else if(Number.isInteger(m.progress)&&Number.isInteger(m.total)){status.textContent=`Preparing software: ${m.progress}/${m.total} files verified.`;arm();}};controller.postMessage({type,...(type==='TALLY_OCR_PREPARE'?{language}:{})},[channel.port2]);});status.textContent=Object.entries({eng:'English',msa:'Malay + English',chi_sim:'Simplified Chinese + English',chi_tra:'Traditional Chinese + English'}).map(([k,v])=>`${v}: ${ready[k]?'software verified':'not prepared'}`).join(' | ')+' — recognition accuracy and offline session access are separate checks.';}catch(e){status.textContent=e.message||'Software preparation failed.';}finally{clearTimeout(timer);channel.port1.close();ocrStorageBusy=false;buttons.forEach(b=>b.disabled=false);}}
$('#photoOcrPrepare').onclick=()=>manageOfflineOCR('TALLY_OCR_PREPARE');$('#photoOcrStorageStatus').onclick=()=>manageOfflineOCR('TALLY_OCR_STATUS');$('#photoOcrRemove').onclick=()=>manageOfflineOCR('TALLY_OCR_REMOVE');
$('#photoOcrCancel').onclick=()=>{if(photoCurrent()&&photoState.ocrRunning){photoState.controller?.abort();syncCreateControls();}};
async function readPhotos(compareOnly=false){const state=photoState;if(!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;if(!compareOnly&&(state.reviewed||$('#photoText').value)&&!confirm('Replace the recognised draft?'))return;state.reading=true;state.ocrRunning=true;state.controller=new AbortController();syncCreateControls();$('#photoStatus').textContent='Preparing local OCR…';try{const {recognizeNamelistPhoto}=await import('./photo-ocr.mjs');if(!photoCurrent(state))return;const results=[];for(const [i,page] of state.photos.entries()){const input=await recognitionInput(page,state);const text=await recognizeNamelistPhoto(input.file,$('#photoLanguage').value,{rotation:input.rotation,signal:state.controller.signal,report:t=>{if(photoCurrent(state))$('#photoStatus').textContent=state.photos.length>1?`Photo ${i+1}/${state.photos.length}: ${t}`:t;}});if(!photoCurrent(state))return;if(state.controller.signal.aborted)throw Error('Recognition cancelled.');results.push(text);if(results.join('\n').length>200000)throw Error('Combined OCR exceeds the review limit.');}if(!results.length||results.some(t=>typeof t!=='string'||!t.trim()))throw Error('No readable text on one or more photos.');if(compareOnly){const draft=state.reviewed?pr:($('#photoText').value.trim()?parsePhotoNamelist($('#photoText').value,{mode:$('#photoMode').value,skipHeader:$('#photoHeader').checked}):[]);const evidence=batchOcrEvidence(draft,results);$('#photoReadEvidence').textContent=evidence;$('#photoReadEvidencePanel').hidden=false;$('#photoReadEvidencePanel').open=true;$('#photoStatus').textContent='Read-only OCR recheck ready. Previous draft and confirmation kept.';return;}invalidatePhotoReview();state.ocrPages=results;try{recordEngineEvidence(state,'Printed OCR',results.flatMap(t=>suggestPhotoParticipants(t).rows));}catch{if(state.engineEvidence)delete state.engineEvidence['Printed OCR'];renderEngineEvidence(state);}const text=results.length===1?results[0]:results.map((t,i)=>`--- Photo ${i+1} ---\n${t}`).join('\n\n');$('#photoText').value=results.length===1?text:'';$('#photoOriginal').textContent=text;$('#photoSource').hidden=false;$('#photoSuggestions').textContent='';$('#photoDraft').hidden=false;$('#photoStatus').textContent=results.length===1?'Recognition ready. Correct the text, choose the layout, then review participant rows.':'All photos recognised. Suggest name and barcode fields or enter verified rows manually from the originals.';}catch(e){if(photoCurrent(state))$('#photoStatus').textContent=(state.controller.signal.aborted?'Recognition cancelled.':(e.message||'Local recognition failed.'))+' Previous draft kept.';}finally{if(state===photoState){state.reading=false;state.ocrRunning=false;state.controller=null;syncCreateControls();}}}
$('#photoRead').onclick=()=>readPhotos();$('#photoReadCompare').onclick=()=>readPhotos(true);
$('#photoVisionFiles').onchange=e=>{const state=photoState;if(!photoCurrent(state)||state.reading||uploadBusy)return;state.visionFiles=null;state.visionSnapshot=null;state.visionTested=false;try{const info=modelFiles(e.target.files);state.visionFiles=info.files;$('#photoVisionInfo').textContent=`Model folder selected (${Math.round(info.total/1048576)} MiB). Not yet tested.`;}catch(err){$('#photoVisionInfo').textContent=err.message;}finally{e.target.value='';syncCreateControls();}};
async function usePhotoVision(testOnly){const state=photoState;if(!photoCurrent(state)||state.reading||uploadBusy||creatingEvent||!state.visionFiles)return;if(testOnly!==true){$('#photoVisionInfo').textContent='Experimental model restricted to the built-in fictional test. Use printed OCR or optional local PaddleOCR JSON.';return;}state.reading=true;state.visionRunning=true;state.controller=new AbortController();syncCreateControls();try{const {runPhotoVision}=await import('./photo-vision.mjs');if(!photoCurrent(state))return;await runPhotoVision(state.visionFiles,{signal:state.controller.signal,report:t=>{if(photoCurrent(state))$('#photoVisionInfo').textContent=t;}});if(!photoCurrent(state)||state.controller.signal.aborted)return;state.visionTested=true;$('#photoVisionInfo').textContent='Fictional name and barcode test passed. This does not establish real-photo accuracy.';}catch(err){if(photoCurrent(state))$('#photoVisionInfo').textContent=err.message||'Local vision failed.';}finally{if(state===photoState){state.reading=false;state.visionRunning=false;state.controller=null;syncCreateControls();}}}
$('#photoPaddleResult').onchange=async e=>{const state=photoState,files=Array.from(e.target.files),compareOnly=$('#photoPaddleCompareOnly').checked,status=$('#photoPaddleStatus');e.target.value='';if(!files.length||!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;if(files.length>5||files.reduce((n,f)=>n+f.size,0)>2e6){status.textContent='Choose up to five JSON files, 2 MB combined.';return;}state.reading=true;syncCreateControls();try{const {paddleNamelistBatch}=await import('./paddle-draft.mjs');const result=paddleNamelistBatch(await Promise.all(files.map(f=>f.text())),state.photos.length);if(!photoCurrent(state))return;const summary=result.pageReports.map(p=>`Page ${p.page}: ${p.rows} suggested rows, ${p.issues} issues`).join(' | ');if(!confirm(`Confirm these local PaddleOCR-VL results correspond to all selected photos in order. ${compareOnly?'Compare only, keeping the current draft?':'Replace the draft?'} Check every row and omitted text.`)){status.textContent='Import cancelled. Previous draft kept.';return;}if(!compareOnly)discardPhotoDraft(state,{keepEvidence:true});recordEngineEvidence(state,'PaddleOCR-VL',result.rows);if(!compareOnly){$('#photoText').value=result.rows.map(r=>r.n+'\t'+r.b).join('\n');$('#photoMode').value='pairs';$('#photoHeader').checked=false;$('#photoDraft').hidden=false;}$('#photoPaddleIssues').textContent=result.issueDetails.map(x=>`Page ${x.page}, block ${x.block}${x.line?`, row ${x.line}`:''}: ${x.reason}`).join('\n')+(result.issues>result.issueDetails.length?`\n${result.issues-result.issueDetails.length} additional warnings — inspect all photos.`:'');$('#photoPaddleIssuePanel').hidden=!result.issues;$('#photoPaddleIssuePanel').open=!!result.issues;status.textContent=`${summary}. ${compareOnly?'Comparison evidence saved for this session; draft unchanged. Run printed OCR for comparison if needed.':'Review the full source before import.'}`;}catch(err){if(photoCurrent(state))status.textContent=(err instanceof SyntaxError?'Invalid JSON result.':err.message||'Unsupported local PaddleOCR-VL result.')+' Previous draft kept.';}finally{if(state===photoState){state.reading=false;syncCreateControls();}}};
$('#photoDocumentKind').onchange=photoControls;$('#photoVisionRelease').onclick=()=>{const state=photoState;if(!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;state.visionFiles=null;state.visionSnapshot=null;state.visionTested=false;$('#photoVisionInfo').textContent='Selected model released. Saved software weights, photos and draft unchanged.';syncCreateControls();};
$('#photoVisionTest').onclick=()=>usePhotoVision(true);$('#photoVisionRead').onclick=()=>usePhotoVision(false);
// Cache actions are explicit and scoped to the current manager/photo draft; only model files are passed.
async function manageVisionCache(action){
 const state=photoState;if(!photoCurrent(state)||state.reading||uploadBusy||creatingEvent)return;
 if(action==='save'&&(!state.visionTested||!state.visionFiles))return;
 if(action==='remove'&&!confirm('Remove the saved AI model from this device? Patient records are not affected.'))return;
 state.reading=true;state.visionStorageBusy=action!=='remove';state.controller=new AbortController();const signal=state.controller.signal;syncCreateControls();
 const report=p=>{if(photoCurrent(state))$('#photoVisionInfo').textContent=`Checking model file ${p.index}/${p.count}: ${p.path}`;};
 try{
  const cache=await import('./vision-cache.mjs');if(!photoCurrent(state))return;let message;
  if(action==='save'){
   const record=await cache.modelSaveRecord(state.visionFiles,state.visionSnapshot,{signal,report});
   if(!photoCurrent(state))return;signal.throwIfAborted();state.visionStorageBusy=false;syncCreateControls();
   $('#photoVisionInfo').textContent='Saving verified model files locally…';
   const total=await cache.saveVisionCache(record.files,record.revision,record.checksums);
   if(!photoCurrent(state))return;
   state.visionFiles=record.files;state.visionSnapshot={...record,integrity:'match'};
   message=`Model saved on this device (${Math.round(total/1048576)} MiB) with local SHA-256 baseline. No photos saved.`;
  }else if(action==='load'){
   // Do not leave a previously selected model enabled after a failed saved-model load.
   state.visionFiles=null;state.visionSnapshot=null;state.visionTested=false;syncCreateControls();
   const data=await cache.verifiedVisionSnapshot(await cache.loadVisionCache(),{signal,report});
   if(!photoCurrent(state))return;signal.throwIfAborted();
   if(data.integrity==='no-baseline'&&!confirm('This older saved model has no checksum baseline. Continue with the required fictional recognition test?'))throw Error('Saved model not selected.');
   state.visionFiles=data.files;state.visionSnapshot=data;
   message=`Saved model loaded (${Math.round(data.total/1048576)} MiB). ${data.integrity==='match'?'Local SHA-256 checks passed.':'No checksum baseline.'} Not yet tested for this draft.`;
  }else{
   await cache.removeVisionCache();if(!photoCurrent(state))return;
   state.visionFiles=null;state.visionSnapshot=null;state.visionTested=false;message='Saved model removed. Select a model folder to use vision again.';
  }
  if(photoCurrent(state))$('#photoVisionInfo').textContent=message;
 }catch(e){if(photoCurrent(state))$('#photoVisionInfo').textContent=signal.aborted?'Model verification cancelled. Namelist unchanged.':e.message||'Model storage unavailable.';}
 finally{if(state===photoState){state.reading=false;state.visionStorageBusy=false;state.controller=null;syncCreateControls();}}
}
$('#photoVisionCancel').onclick=()=>{if(photoState?.visionStorageBusy||photoState?.visionRunning)photoState.controller?.abort();};
$('#photoVisionSave').onclick=()=>manageVisionCache('save');$('#photoVisionLoad').onclick=()=>manageVisionCache('load');$('#photoVisionRemove').onclick=()=>manageVisionCache('remove');

$('#photoText').oninput=$('#photoMode').onchange=$('#photoHeader').onchange=()=>{$('#photoCorrectionEvidence').textContent='';invalidatePhotoReview();};
$('#photoSuggest').onclick=()=>{const state=photoState;if(!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;try{const raw=$('#photoOriginal').textContent;if(!raw.trim())throw Error('Recognise a photo first.');const parsed=(state.ocrPages||[raw]).map((t,i)=>{const r=suggestPhotoParticipants(t);return {rows:r.rows,issues:r.issues.map(x=>({...x,line:state.photos.length>1?`${i+1}:${x.line}`:x.line}))};});const result={rows:parsed.flatMap(p=>p.rows),issues:parsed.flatMap(p=>p.issues)};if(result.rows.length>1000||result.rows.map(r=>r.n+'\t'+r.b).join('\n').length>200000)throw Error('Combined suggestions exceed the review limit.');const message=`${result.rows.length} suggested participants; ${result.issues.length} unclassified or ambiguous lines. Compare every row and omitted line against the photo. Cross-outs and handwriting are not visually understood.`;$('#photoSuggestions').textContent=[message,...result.issues.slice(0,100).map(x=>`Line ${x.line}: ${x.reason}`),...(result.issues.length>100?['Further lines require manual review.']:[])].join('\n');if(!result.rows.length){$('#photoStatus').textContent='No reliable field labels detected. Review the raw OCR text manually.';return;}if(!confirm('Replace the editable draft with suggested name/barcode pairs? Unclassified lines are not imported. The original OCR text remains available.'))return;invalidatePhotoReview();$('#photoText').value=result.rows.map(r=>r.n+'\t'+r.b).join('\n');$('#photoMode').value='pairs';$('#photoHeader').checked=false;$('#photoStatus').textContent='Suggested fields ready. Review omitted lines, corrections and exact barcode digits before reviewing participant rows.';syncCreateControls();}catch(e){$('#photoStatus').textContent=e.message;}};

$('#photoReview').onclick=()=>{const state=photoState;if(!photoCurrent(state)||state.reading||creatingEvent||uploadBusy)return;try{const rows=parsePhotoNamelist($('#photoText').value,{mode:$('#photoMode').value,skipHeader:$('#photoHeader').checked});if(state.target!=='__new'&&(!state.version||state.version!==eventVersions[state.target]))throw Error('Event changed. Clear photo and start again with the current event.');pr=rows;previewTarget=state.target;previewVersion=state.version;createOp=crypto.randomUUID();state.reviewed=true;pages.rv=0;flagDups();pr.sort((a,c)=>(c.m?1:0)-(a.m?1:0));renderRv();$('#photoConfirmed').checked=false;$('#photoConfirmArea').hidden=false;$('#photoStatus').textContent='Review '+rows.length+' participant rows below. Verify each name and barcode against the original photo.';syncCreateControls();}catch(e){$('#photoStatus').textContent=e.message;}};
$('#photoConfirmed').onchange=syncCreateControls;

function flagDups() {
  const bc = Object.create(null), nm = Object.create(null), have = new Map(targetList() === batch ? people.filter(p=>p.barcode).map(p => [p.barcode, p.name]) : []), reserved=new Set(targetList()===batch?people.map(p=>p.was).filter(Boolean):[]);
  pr.forEach(r => { const b = r.b.trim(), n = r.n.trim().toLowerCase(); (bc[b] = bc[b] || []).push(r); (nm[n] = nm[n] || []).push(r); });
  pr.forEach(r => {
    const b = r.b.trim(), n = r.n.trim().toLowerCase(), m = [];
    if (b && bc[b].length > 1) m.push('Same barcode: '+bc[b].length+' rows');
    if (nm[n].length > 1) m.push('Same name appears '+nm[n].length+' times');
    if (b && have.has(b)) m.push('Barcode already in the current list (' + have.get(b) + ')');
    if(b&&reserved.has(b)&&!have.has(b))m.push('Original barcode was replaced; use the current barcode');
    r.m = m.join('. ');
  });
}
function renderRv() {
  const page=paged('rv',pr,renderRv);
  $('#rv').innerHTML = page.items.map((r, j) => {const i=page.start+j;return `<div class="rv${r.m ? ' f' : ''}"><input type="text" data-i="${i}" data-k="n" value="${esc(r.n)}"><input type="text" data-i="${i}" data-k="b" value="${esc(r.b)}"><button class="btn alt" data-x="${i}" aria-label="Remove row">✕</button><small class="rvWarning" ${r.m?'':'hidden'}>${r.m?'⚠️ '+esc(r.m):''}</small></div>`}).join('');
  $('#rvb').style.display = pr.length ? 'flex' : 'none';
  updateReviewSummary();
}
function updateReviewSummary(){const dn=pr.filter(r=>r.m).length;
  $('#pv').textContent = pr.length ? pr.length + ' people ready.' + (dn ? ' ⚠️ ' + dn + ' need checking (highlighted). Use ✕ to delete extras.' : ' No duplicates found.') + (pr.some(r => !r.b.trim()) ? ' ' + pr.filter(r => !r.b.trim()).length + ' have no barcode yet (register them by scanning).' : '') : '';
}
$('#file').onchange = async e => {
  const f = e.target.files[0]; if (!f||!manager()||uploadBusy||creatingEvent) return;if(photoState&&!confirm('Discard the photo draft and import the spreadsheet instead?')){e.target.value='';return;}clearPhoto();
  previewTarget=targetList();previewVersion=eventVersions[previewTarget]||'';createOp=crypto.randomUUID();
  pr=[];pages.rv=0;renderRv();
  const seq=++importSequence, credential=code, target=previewTarget;let rows;try{if(/\.xlsx$/i.test(f.name)){await Promise.all([lazyScript('exceljs.js','ExcelJS'),lazyScript('zip.js','JSZip')]);const {readNamelistXlsx}=await import('./namelist-xlsx.mjs');rows=await readNamelistXlsx(f);}else rows=parseCSV(await f.text());}catch(err){if(seq===importSequence&&code===credential){$('#pv').textContent=err.message;flash('err',err.message);}return}finally{e.target.value=''} if(seq!==importSequence||code!==credential||!manager()||targetList()!==target)return;if(!rows.length){$('#pv').textContent='No rows found in file.';return;}
  const h = rows[0].map(x => x.trim().toLowerCase()), ni = h.indexOf('name'), bi = h.indexOf('barcode'), hasH = ni > -1;
  const n = hasH ? ni : 0, b = hasH ? bi : 1;
  pr = rows.slice(hasH ? 1 : 0).map(r => ({ n: (r[n] || '').trim(), b: (r[b] || '').trim() })).filter(p => p.n);
  flagDups(); pr.sort((a, c) => (c.m ? 1 : 0) - (a.m ? 1 : 0)); renderRv();
  const dn = pr.filter(r => r.m).length;
  if (dn) flash('dup', '⚠️ ' + dn + ' rows need checking', 'Duplicates are highlighted at the top');
};
$('#rv').oninput = e => { if(uploadBusy||creatingEvent)return;const d = e.target.dataset; if (d.i !== undefined) {pr[d.i][d.k] = e.target.value;flagDups();updateReviewSummary();for(const el of $('#rv').querySelectorAll('.rv')){const row=pr[Number(el.querySelector('input[data-i]').dataset.i)],warning=el.querySelector('.rvWarning');el.classList.toggle('f',!!row.m);warning.hidden=!row.m;warning.textContent=row.m?'⚠️ '+row.m:'';}if(photoState?.reviewed){$('#photoCorrectionEvidence').textContent='';$('#photoConfirmed').checked=false;syncCreateControls();}} };
$('#rv').onclick = e => { if(uploadBusy||creatingEvent)return;const x = e.target.dataset.x; if (x !== undefined) { pr.splice(+x, 1); flagDups(); renderRv();if(photoState?.reviewed){$('#photoCorrectionEvidence').textContent='';$('#photoConfirmed').checked=false;syncCreateControls();} } };
async function send(merge) {
  if(creatingEvent||uploadBusy||!manager())return;
  if(photoState&&(!photoCurrent()||photoState.reading||!photoState.reviewed||!$('#photoConfirmed').checked)){flash('err','Review and confirm the photo namelist first');return;}
  if(pr.some(r=>!r.n.trim()||r.n.trim().length>100||r.b.trim().length>200||/[\x00-\x1f\x7f]/.test(r.n.trim()+r.b.trim()))){flash('err','Correct every participant name and barcode before uploading');return;}
  const nm = cname(), target = targetList();
  if(previewTarget!==target){flash('err','Choose the event and select the file again.');return;}
  if(target!=='__new'&&!previewVersion){flash('err','Refresh the event and select the file again.');return;}
  if ($('#cs').value === '__new' && !nm) { flash('err', 'Type a name first'); return; }
  flagDups();
  const list = pr.filter(r => r.n.trim()).map(r => ({ name: r.n.trim(), barcode: r.b.trim() }));
  if (!list.length) return;
  if (pr.some(r => /Same barcode/.test(r.m || ''))) { pr.sort((a,c)=>(/Same barcode/.test(c.m)?1:0)-(/Same barcode/.test(a.m)?1:0));pages.rv=0;renderRv(); flash('err','Resolve duplicate barcodes before uploading'); return; }
  if (target!=='__new'&&!merge && !confirm('Replace the unscanned namelist for this event? Existing scan history blocks replacement.')) return;
  if(queue.length||blocked.length){flash('err','Resolve waiting scans before changing the namelist');return;}
  const credential=code,epoch=accessEpoch,version=previewVersion,seq=importSequence;
  const current=()=>manager()&&code===credential&&accessEpoch===epoch&&targetList()===target&&importSequence===seq;
  uploadBusy=true;syncCreateControls();
  try {
    if(target!=='__new'&&merge){const snapshot=await api('list',undefined,target);if(!current())return;if(snapshot.v!==version||!Array.isArray(snapshot.people))throw Error('Event changed. Refresh and select the file again.');const review=mergeReview(snapshot.people,list);if(review.reserved||review.duplicates)throw Error('Resolve replaced original barcodes or duplicates before adding. No changes saved.');if(!confirm('Add to '+nm+'?\nNew: '+review.added+' · Existing: '+review.unchanged+' · Name updates: '+review.renamed+'\nExisting received samples are preserved.'))return;}
    if(!current()||queue.length||blocked.length||scanBusy||queueJob)throw Error('Access or scans changed. Review the namelist again.');
    const label = nm || labels[target] || '';
    const tx = $('#note').value.trim(), r = await api(target==='__new'?'create':'upload', { people: list, merge, label, ...(target==='__new'&&role==='admin'?{ownerId:$('#assignPic').value||'master'}:{}), expectedVersion:version, op:target==='__new'?createOp:undefined, note: (noteDirty || tx) ? tx : undefined },target);
    if(!current())return;
    batch=r.event||target;
    if (tx || noteDirty) notes[batch] = tx; noteDirty = false;
    labels[batch] = label; localStorage.setItem('lc-tally:batch', batch);
    v=0;generation='';base=[];det={};gotSet=new Set();people=[];sel.clear();
    clearPhoto();pr = []; renderRv(); $('#pv').textContent = 'Uploaded to "' + (label || batch) + '". The list now has ' + r.count + ' people.';
    await loadBatches(); if(target==='__new'&&eventChoices.some(x=>x.name===batch)){$('#cs').value=batch;$('#cs').onchange();$('#pv').textContent='Uploaded to "'+(label||batch)+'". The list now has '+r.count+' people.';} await load();
  } catch (e) { if(current()){ $('#pv').textContent = e.message; flash('err',e.message); } }finally{uploadBusy=false;syncCreateControls();}
}
$('#pAdd').onclick = () => send(true);
$('#pRep').onclick = () => send(false);

// ---- barcode scanner (keyboard-style hardware scanners) ----
function hwApply() { $('#man').inputMode = $('#hw').checked ? 'none' : 'text'; if ($('#hw').checked && cur === 'scan') $('#man').focus(); }
$('#hw').checked = localStorage.getItem('lc-tally:hw') === '1';
$('#hw').onchange = () => { localStorage.setItem('lc-tally:hw', $('#hw').checked ? '1' : '0'); hwApply(); };
let buf = '', bt = 0;
document.addEventListener('keydown', e => {
  if (cur !== 'scan' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const t = Date.now(); if (t - bt > 100) buf = ''; bt = t;
  if (e.key === 'Enter') { if (buf.length > 3) submit(buf); buf = ''; }
  else if (e.key.length === 1) buf += e.key;
});

// ---- wiring ----
document.querySelectorAll('nav button').forEach(b => b.onclick = () => showTab(b.dataset.t));
$('#camBtn').onclick = toggleCam;
$('#rf').onclick = async()=>{if(!role){setLoginStatus('Sign in before refreshing.');return;}if(!await loadBatches())return;await load();};
$('#torch').onclick = async () => { try { const t = scanner.getRunningTrackCameraCapabilities().torchFeature(); await t.apply(!t.value()); } catch (e) {} };
$('#manBtn').onclick = () => { submit($('#man').value); $('#man').value = ''; if ($('#hw').checked) $('#man').focus(); };
$('#man').onkeydown = e => { if (e.key === 'Enter') $('#manBtn').click(); };
function missingFilterChanged(){pages.l1=0;sel.clear();render();}
function receivedFilterChanged(){pages.l2=0;render();}
function cancelSearchRefresh(){clearTimeout(searchTimer);searchTimer=null;}function scheduleSearchRefresh(){pages.l2=0;cancelSearchRefresh();searchTimer=setTimeout(()=>{searchTimer=null;render();},120);}
$('#q1').oninput=()=>{cancelSearchRefresh();missingFilterChanged();};$('#missingFilter').onchange=$('#missingSort').onchange=()=>{cancelSearchRefresh();missingFilterChanged();};
$('#q2').oninput=scheduleSearchRefresh;$('#receivedFilter').onchange=$('#receivedSort').onchange=()=>{cancelSearchRefresh();receivedFilterChanged();};
$('#code').value = code;
$('#openDirect').onclick=()=>window.open(location.origin+location.pathname,'_blank','noopener');
function setCodeVisibility(inputId,buttonId,label,visible){const input=$('#'+inputId),button=$('#'+buttonId);input.type=visible?'text':'password';button.setAttribute('aria-pressed',String(visible));button.setAttribute('aria-label',(visible?'Hide ':'Show ')+label);button.title=(visible?'Hide ':'Show ')+label;button.querySelector('.eye-slash').toggleAttribute('hidden',!visible);}
function resetLoginVisibility(){setCodeVisibility('code','showCode','access code',false);}
function resetPicVisibility(){setCodeVisibility('picCustomCode','showPicCode','PIC access code',false);}
function resetAccountVisibility(){setCodeVisibility('accountPassword','showAccountPassword','password',false);}
$('#showCode').onclick=()=>setCodeVisibility('code','showCode','access code',$('#code').type==='password');
$('#showPicCode').onclick=()=>setCodeVisibility('picCustomCode','showPicCode','PIC access code',$('#picCustomCode').type==='password');
$('#showAccountPassword').onclick=()=>setCodeVisibility('accountPassword','showAccountPassword','password',$('#accountPassword').type==='password');


$('#back-platform').onclick=e=>{if(queue.length||blocked.length||busy||scanBusy||queueJob){if(!confirm('Waiting or active scans exist. Return to platform? Reopen this module with the same code to resolve them.'))e.preventDefault();}};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
window.addEventListener('pagehide',()=>{cancelSearchRefresh();clearPhoto();accountToken='';accountCode='';accountFactor='';picBinding='';if(scanner)toggleCam();sessionStorage.removeItem('lc-tally:code')});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&scanner)toggleCam()});
function buildPickers(bs) {
  eventChoices=bs;const all=bs;
  for(const b of all){labels[b.name]=b.label||b.name;notes[b.name]=b.note||'';eventVersions[b.name]=b.version;}
  if(!all.some(b=>b.name===batch)){clearUnknownChoice();batch=all[0]?.name||'';}
  $('#bq').innerHTML=all.map(b=>`<option value="${esc(b.name)}">${esc(b.label)} · ${esc(b.ownerName||b.name.slice(0,8))}${b.archived?' · Archived':''} (${b.count})</option>`).join('');if(!all.length){$('#bq').add(new Option(role?'No screening events yet':'Sign in to choose an event',''));}$('#bq').disabled=!all.length;$('#bq').value=batch;
  if(document.activeElement!==$('#cs')){const keep=$('#cs').value;$('#cs').innerHTML=all.map(b=>`<option value="${esc(b.name)}">${esc(b.label)} · ${esc(b.ownerName||b.name.slice(0,8))}</option>`).join('')+(manager()?'<option value="__new">➕ New screening event…</option>':'');$('#cs').value=[...$('#cs').options].some(o=>o.value===keep)?keep:(batch||'__new');}
  $('#company').style.display=$('#cs').value==='__new'?'block':'none';if(photoState&&!photoCurrent())clearPhoto();syncCreateControls();if(!noteDirty&&document.activeElement!==$('#note'))$('#note').value=notes[$('#cs').value]||'';
}
async function loadBatches(loadEvent=true){if(!code||!cryptoKey)return false;const prev=batch,c0=code,k0=cryptoKey,epoch=accessEpoch,current=()=>code===c0&&cryptoKey===k0&&accessEpoch===epoch;try{const result=await api('batches');if(!current())return false;buildPickers(result.batches);if(loadEvent&&batch!==prev){restoreCache();await load()}if(!current()||!role)return false;applyRole();if(!batch){lastSync=Date.now();setSync('ok');$('#st').textContent='Online · No events yet';}return true;}catch(e){if(!current())return false;if(e.status===401||e.status===403)lockAccess(e.message);else setSync('fail',e.message);return false;}}
function cname() { const o = $('#cs').selectedOptions[0]; return !o ? '' : o.value === '__new' ? $('#company').value.trim() : (labels[o.value]||o.value); }
$('#cs').onchange = () => {clearPhoto();importSequence++;pr=[];renderRv();previewVersion='';previewTarget=''; $('#company').style.display = $('#cs').value === '__new' ? 'block' : 'none'; noteDirty = false; $('#note').value = $('#cs').value === '__new' ? '' : (notes[$('#cs').value] || ''); syncCreateControls(); };
$('#note').oninput = () => { noteDirty = true; };
const targetList=()=>$('#cs').value;
function syncCreateControls(){const isNew=$('#cs').value==='__new';$('#assignPicArea').hidden=role!=='admin'||!isNew;$('#assignPic').disabled=creatingEvent||uploadBusy||!!pr.length;$('#cs').disabled=creatingEvent||uploadBusy;$('#rv').querySelectorAll('input,button').forEach(el=>el.disabled=creatingEvent||uploadBusy);$('#createEvent').hidden=!isNew;$('#createEvent').disabled=creatingEvent||uploadBusy||!manager()||!!photoState;$('#saveNote').disabled=isNew||creatingEvent||uploadBusy||!manager();$('#file').disabled=creatingEvent||uploadBusy;const photoBlocked=!!photoState&&(!photoCurrent()||photoState.reading||!photoState.reviewed||!$('#photoConfirmed').checked);$('#pAdd').disabled=creatingEvent||uploadBusy||photoBlocked;$('#pRep').disabled=creatingEvent||uploadBusy||photoBlocked;$('#pAdd').textContent=isNew?'Create event with namelist':'Add to current list';$('#pRep').hidden=isNew;photoControls();}
$('#createEvent').onclick=async()=>{if(creatingEvent||uploadBusy||photoState||!manager()||targetList()!=='__new')return;const label=cname(),note=$('#note').value.trim(),c0=code;if(!label){flash('err','Enter a screening event name');$('#company').focus();return;}if(queue.length||blocked.length||busy||scanBusy||queueJob){flash('err','Finish waiting scans and synchronization first');return;}if(pr.length){flash('err','Use Create event with namelist to include the previewed rows.');return;}const key=JSON.stringify([label,note,$('#assignPic').value]);if(key!==emptyCreateKey||!emptyCreateOp){emptyCreateKey=key;emptyCreateOp=crypto.randomUUID();}creatingEvent=true;syncCreateControls();try{const r=await api('create',{label,note,people:[],emptyEvent:true,op:emptyCreateOp,...(role==='admin'?{ownerId:$('#assignPic').value||'master'}:{})},'__new');if(code!==c0||!manager())return;emptyCreateOp='';emptyCreateKey='';importSequence++;batch=r.event;noteDirty=false;notes[batch]=note;labels[batch]=label;localStorage.setItem('lc-tally:batch',batch);restoreCache();await loadBatches();if(code!==c0||!manager())return;$('#cs').value=batch;$('#cs').onchange();$('#pv').textContent='Event created. Upload a namelist to begin.';await load();flash('ok','Event created');}catch(e){if(code===c0){$('#pv').textContent=e.message;flash('err',e.message);}}finally{creatingEvent=false;syncCreateControls();}};

$('#saveNote').onclick=async()=>{if(!manager()||targetList()==='__new'){flash('err','Create the event first');return;}try{await api('note',{note:$('#note').value,label:cname()},targetList());noteDirty=false;load();loadBatches()}catch(e){flash('err',e.message)}};
buildPickers([]);
async function eventAction(action){if(queue.length||blocked.length){flash('err','Resolve waiting scans first');return}const target=targetList(),c0=code,k0=cryptoKey,epoch=accessEpoch,current=()=>code===c0&&cryptoKey===k0&&accessEpoch===epoch;if(!c0||!k0||!target||!confirm(action+' event '+cname()+'?'))return;try{await api(action,{expectedVersion:eventVersions[target]},target);if(!current())return;delete caches[target];await saveQ();if(!current())return;if(target===batch){v=0;generation='';base=[];det={};gotSet=new Set();people=[]}load();loadBatches();flash('ok','Event '+action+' complete')}catch(e){if(current())flash('err',e.message)}}
$('#deleteEvent').onclick=async()=>{if(role!=='admin'||!archived||!batch||queue.length||blocked.length||busy||scanBusy||queueJob)return;const target=batch,epoch=accessEpoch,label=labels[target],version=eventVersions[target];if(!confirm('Export and verify your records before deletion. Delete this archived event permanently?'))return;const typed=prompt('Type the exact event name: '+label);if(typed!==label)return;try{await api('delete-event',{confirm:typed,expectedVersion:version,exportAcknowledged:true},target);if(epoch!==accessEpoch)return;delete caches[target];await saveQ();batch='';base=[];people=[];det={};gotSet=new Set();generation='';v=0;ev=[];audit=[];sel.clear();await loadBatches();if(!batch)restoreCache();render();flash('ok','Event deleted');}catch(e){flash('err',e.message)}};$('#clr').onclick=()=>eventAction('clear');$('#archive').onclick=()=>eventAction('archive');$('#restore').onclick=()=>eventAction('restore');
$('#bq').onchange=()=>{if(!eventChoices.some(e=>e.name===$('#bq').value))return;clearUnknownChoice();closeReg();batch=$('#bq').value;resetPages();localStorage.setItem('lc-tally:batch',batch);sel.clear();last='';restoreCache();load()};
function lockAccess(message){accessEpoch++;resetPicVisibility();resetLoginVisibility();resetAccountVisibility();$('#accountPassword').value='';const toast=$('#flash');clearTimeout(toast._t);toast.className='';toast.replaceChildren();for(const id of ['sg','se','pv'])$('#'+id).replaceChildren();$('#statsEvent').textContent='No event selected';$('#queuePanel').textContent='';$('#cs').blur();for(const id of ['man','company','note','accessName','picCustomCode','file'])$('#'+id).value='';noteDirty=false;last='';lastT=0;lastSync=0;sessionStorage.removeItem('lc-tally:code');cancelSearchRefresh();clearPhoto();issuingAccess=false;clearUnknownChoice();importSequence++;emptyCreateOp='';emptyCreateKey='';clearOverview();$('#q1').value=$('#q2').value='';$('#missingFilter').value=$('#receivedFilter').value='all';sel.clear();accountToken='';accountCode='';accountFactor='';picBinding='';$('#accountFactor').hidden=true;$('#accountEnroll').textContent='';$('#accountOTP').value='';resetPages();if(scanner)toggleCam();role='';code='';cryptoKey=null;sessionExpires=null;batch='';v=0;generation='';archived=false;audit=[];ev=[];base=[];people=[];det={};gotSet=new Set();queue=[];blocked=[];caches={};labels={};notes={};eventVersions={};pr=[];renderRv();closeReg();clearIssuedAccess();$('#accessList').replaceChildren();$('#transferPic').replaceChildren(new Option('Master administrator','master'));buildPickers([]);render();applyRole();showTab('setup');$('#st').textContent='Not signed in';setLoginStatus(message,message?'error':'info');if(message)flash('err',message);}
async function signIn(pass,verifiedToken='',resume=false,entry='manual'){if(signingIn||busy||scanBusy||queueJob){flash('err','Synchronization is running; retry shortly');return}if(queue.length||blocked.length){flash('err','Resolve or export waiting scans before changing access code');return}signingIn=true;$('#saveCode').disabled=true;try{if(!pass)throw Error('Enter your access code');lockAccess('');setLoginStatus('Signing in…');$('#st').textContent='Signing in…';accountToken=verifiedToken;rateUntil=0;code=pass;let auth;if(staffSite&&!resume){
   if(entry==='staff'){if(!/^[A-Za-z0-9_-]{43}$/.test(pass))throw Error('Old PIC link. Ask the master for a new private link, or enter your PIC code manually.');auth=await api('session?bootstrap=1');}
   else if(entry==='manual'&&/^[A-Za-z0-9_-]{43}$/.test(pass)){try{auth=await api('session?bootstrap=1');}catch(e){if(e.status!==401&&e.status!==403)throw e;}}
   if(!auth){const login=await api('pic-login',{remember:$('#rememberPic').checked,invitation:entry==='pic',bootstrap:true});picBinding=login.sessionBinding;code='@pic-session';auth=login.role==='pic'&&login.vaultSecret&&Array.isArray(login.batches)?login:await api('session?bootstrap=1');}
  }else auth=await api('session?bootstrap=1');if(staffSite&&!['staff','pic'].includes(auth.role))throw Error('PIC or staff access required.');if(staffSite&&auth.role==='pic')picBinding=auth.sessionBinding;const activeCredential=code,vaultPass=staffSite&&auth.role==='pic'?auth.vaultSecret:pass;if(!vaultPass)throw Error('Secure PIC storage unavailable.');setLoginStatus('Opening secure storage…');const credential=await vaultScope(vaultPass);let scope=credential;if(auth.role==='staff')scope=await chooseStaffVault(vaultWriter,credential);else await vaultWriter.acquire(credential);if(code!==activeCredential)throw Error('Access changed; sign in again');batch=auth.event||localStorage.getItem('lc-tally:batch')||'';await openVault(vaultPass,scope,auth.role==='staff',credential);role=auth.role;sessionExpires=auth.expires;if(staffSite&&role==='pic')localStorage.setItem('lc-tally:pic-resume','1');sessionStorage.removeItem('lc-tally:code');setLoginStatus('Loading screening event…');let loaded;if(Array.isArray(auth.batches)){buildPickers(auth.batches);loaded=true;}else loaded=await loadBatches(false);if(!role)return;if(loaded&&batch){await load();loaded=!!lastSync;}else if(loaded){lastSync=Date.now();setSync('ok');$('#st').textContent='Online · No events yet';}if(!role)return;$('#code').value='';resetLoginVisibility();applyRole();setLoginStatus(loaded?(batch?'Signed in successfully.':manager()?'Signed in successfully. Create a screening event in Setup to begin.':'Signed in successfully. No event is assigned.'):'Signed in, but event synchronization failed. Use Refresh to retry.',loaded?'success':'error');if(role==='staff')showTab('scan');if(role==='admin')void showAccessList();}catch(e){if(resume&&e.status===401)localStorage.removeItem('lc-tally:pic-resume');lockAccess(e.message||'Unable to sign in. Try again.');if(e.status===401&&/account and authenticator verification required/i.test(e.message)){$('#accountAccess').hidden=false;$('#accountAccess').open=true;}else{refreshAuthMode();}}finally{signingIn=false;$('#saveCode').disabled=false;}}
function clearIssuedAccess(){issuedAccess=null;$('#issuedCode').value='';$('#inviteOutput').value='';$('#issuedAccessName').textContent='';$('#accessExpiry').textContent='';$('#issuedAccess').hidden=true;$('#issuedCodeArea').hidden=true;}
function issuedAccessCurrent(){return !!issuedAccess&&manager()&&issuedAccess.epoch===accessEpoch&&(issuedAccess.expires===null||Date.now()<issuedAccess.expires);}
function showIssuedAccess(result,name,route,epoch){if(!manager()||epoch!==accessEpoch)return;const expires=result.expires===null&&route==='issue-pic'?null:Number(result.expires);if(typeof result.token!=='string'||!result.token||!result.id||(expires!==null&&(!Number.isFinite(expires)||expires<=Date.now())))throw Error('Invalid or expired invitation response');const advertised=route==='invite'?result.staffOrigin:result.picOrigin;if(typeof advertised!=='string')throw Error('Public scanner link not configured. Contact the master PIC.');const destination=new URL(advertised);if(destination.protocol!=='https:'||destination.origin!==advertised||['app.netlify.com','netlify.com','www.netlify.com'].includes(destination.hostname))throw Error('Invalid staff scanner destination');if(route!=='invite'&&(result.invitationVersion!==2||!/^[A-Za-z0-9_-]{43}$/.test(result.token)))throw Error('A new private PIC link is required.');const url=new URL('/tally-update.html',destination.origin);url.hash=(route==='invite'?'join=':'pic=')+encodeURIComponent(result.token);clearIssuedAccess();issuedAccess={id:result.id,expires,epoch};$('#issuedCodeArea').hidden=true;$('#issuedCode').value='';$('#inviteOutput').value=url.href;$('#issuedAccessName').textContent=name+' · '+(route==='invite'?'Scanner staff':'PIC');$('#accessExpiry').textContent=expires===null?'Valid until revoked':'Expires '+new Date(expires).toLocaleString();$('#issuedAccess').hidden=false;}
async function issueAccess(route){if(issuingAccess||!manager()||(route==='issue-pic'&&role!=='admin')||(route==='invite'&&(!batch||archived)))return;const epoch=accessEpoch,target=batch;try{const name=$('#accessName').value.trim();if(!name)throw Error('Enter the staff or PIC name');const body={name,publicInvitation:true};if(route==='invite'){const days=Number($('#inviteDays').value);if(!Number.isInteger(days)||days<1||days>30)throw Error('Choose 1 to 30 whole days');body.days=days;}else{const chosen=$('#picCustomCode').value;if(chosen.length<5||chosen.length>256||chosen!==chosen.trim()||!/^[\x20-\x7e]+$/.test(chosen))throw Error('Choose a code of at least 5 characters; no leading or trailing spaces.');body.accessCode=chosen;}issuingAccess=true;applyRole();const r=await api(route,body,target);if(epoch!==accessEpoch||!manager())return;showIssuedAccess(r,name,route,epoch);if(route==='issue-pic'){$('#picCustomCode').value='';resetPicVisibility();}await showAccessList();}catch(e){if(epoch===accessEpoch)flash('err',e.message)}finally{if(epoch===accessEpoch){issuingAccess=false;applyRole();}}}
async function copyIssuedValue(selector,label){if(!issuedAccessCurrent()){clearIssuedAccess();return;}if(selector==='#issuedCode'&&$('#issuedCodeArea').hidden)return;const el=$(selector),value=el.value;if(!value)return;try{await navigator.clipboard.writeText(value);flash('ok',label+' copied')}catch{if(issuedAccessCurrent()){el.select();flash('err','Copy the selected '+label.toLowerCase()+' manually')}}}
async function showAccessList(){const epoch=accessEpoch;try{const r=await api('access-list');if(epoch!==accessEpoch||!manager())return;if(issuedAccess){const current=r.accounts.find(a=>a.id===issuedAccess.id);if(!current||current.revoked||(current.expires!==null&&current.expires<=Date.now()))clearIssuedAccess();}const list=$('#accessList');list.replaceChildren();const picker=$('#transferPic'),assign=$('#assignPic'),prev=assign.value;picker.replaceChildren(new Option('Master administrator','master'));assign.replaceChildren(new Option('Master PIC','master'));for(const a of r.accounts)if(a.role==='pic'&&!a.revoked&&(a.expires===null||a.expires>Date.now())){picker.add(new Option(a.name+' · '+a.id.slice(0,8),a.id));assign.add(new Option(a.name,a.id));}if([...assign.options].some(o=>o.value===prev))assign.value=prev;for(const a of r.accounts){if(a.revoked)continue;const row=document.createElement('li');const label=document.createElement('span');label.textContent=a.name+' · '+a.role+' · '+(a.expires===null?'Valid until revoked':(a.expires<=Date.now()?'Expired · ':'')+new Date(a.expires).toLocaleString());row.append(label);if(!a.revoked){const btn=document.createElement('button');btn.className='btn alt';btn.textContent='Revoke';btn.onclick=async()=>{if(!confirm('Revoke '+a.name+'?'))return;try{await api('revoke',{id:a.id});if(epoch===accessEpoch&&issuedAccess?.id===a.id)clearIssuedAccess();await showAccessList()}catch(e){flash('err',e.message)}};row.append(btn);if(role==='admin'&&a.role==='pic'){const reset=document.createElement('button');reset.className='btn alt';reset.textContent='Reset code';reset.onclick=async()=>{const chosen=$('#picCustomCode').value;if(chosen.length<5){flash('err','Enter the new code in Choose PIC sign-in code first');$('#picCustomCode').focus();return;}if(!confirm('Reset code for '+a.name+'? All remembered logins will end. Ensure waiting scans are synced first.'))return;try{const result=await api('reset-pic',{id:a.id,accessCode:chosen,publicInvitation:true});if(epoch!==accessEpoch)return;showIssuedAccess(result,a.name,'issue-pic',epoch);$('#picCustomCode').value='';resetPicVisibility();await showAccessList();}catch(e){flash('err',e.message)}};row.append(reset);const link=document.createElement('button');link.className='btn alt';link.textContent='New link';link.onclick=async()=>{if(!confirm('Generate a new private link for '+a.name+'? The previous new-format link will stop working.'))return;try{const result=await api('issue-pic-link',{id:a.id});if(epoch!==accessEpoch)return;showIssuedAccess(result,a.name,'issue-pic',epoch);}catch(e){flash('err',e.message)}};row.append(link);}if(role==='admin'&&a.role==='pic'&&a.expires!==null){const renew=document.createElement('button');renew.className='btn alt';renew.textContent='Make unlimited';renew.onclick=async()=>{if(!confirm('Make this PIC access valid until revoked?'))return;try{await api('renew-pic',{id:a.id,unlimited:true});await showAccessList()}catch(e){flash('err',e.message)}};row.append(renew)}}list.append(row)}}catch(e){flash('err',e.message)}}
$('#transferOwner').onclick=async()=>{if(role!=='admin'||!batch||!archived)return;if(queue.length||blocked.length){flash('err','Resolve waiting scans first');return}const target=batch,version=eventVersions[target],owner=$('#transferPic').value;if(!version){flash('err','Refresh the event first');return}if(!confirm('Transfer '+(labels[target]||target)+' to '+$('#transferPic').selectedOptions[0].text+'? Existing staff invitations will be revoked.'))return;try{await api('transfer-owner',{id:owner,expectedVersion:version},target);delete caches[target];await saveQ();await load();await loadBatches();flash('ok','Ownership transferred')}catch(e){flash('err',e.message)}};
$('#issuePic').onclick=()=>issueAccess('issue-pic');$('#inviteStaff').onclick=()=>issueAccess('invite');$('#refreshAccess').onclick=showAccessList;$('#copyInvite').onclick=()=>copyIssuedValue('#inviteOutput','Invitation');$('#copyIssuedCode').onclick=()=>copyIssuedValue('#issuedCode','Access code');$('#clearIssuedCode').onclick=clearIssuedAccess;
$('#saveCode').onclick=()=>signIn($('#code').value.trim());$('#rememberCurrent').onclick=async()=>{if(!staffSite||role!=='pic'||issuingAccess)return;const epoch=accessEpoch;issuingAccess=true;try{const r=await api('pic-remember',{});if(epoch!==accessEpoch)return;sessionExpires=r.expires;flash('ok','Remembered on this device for up to 90 days');}catch(e){if(epoch===accessEpoch)flash('err',e.message)}finally{if(epoch===accessEpoch)issuingAccess=false;}};
// Reload releases credential-scoped Web Locks only after durable writes finish.
$('#signOut').onclick=async()=>{const safe=()=>!!role&&!busy&&!scanBusy&&!queueJob&&!signingIn&&!regSaving&&!uploadBusy&&!creatingEvent&&!exportBusy&&!issuingAccess&&!queue.length&&!blocked.length&&!pr.length&&!noteDirty&&!photoState;if(!safe()){flash('err','Finish synchronization and save or clear drafts before signing out.');return;}try{if(scanner)await toggleCam();if(regCamera)await cancelRegCamera();await saveJob;if(!safe())throw Error('Activity changed. Finish synchronization before signing out.');if(staffSite&&role==='pic'){await api('pic-logout',{});localStorage.removeItem('lc-tally:pic-resume');}lockAccess('Signed out.');location.reload();}catch(e){flash('err',e.message||'Sign out unavailable; waiting records retained.');}};
$('#code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(!signingIn)$('#saveCode').click();}});
// Explicit staff handoff: reload only after durable storage and no active/queued work.
// Document teardown releases Web Locks; no concurrent same-credential writers.
$('#handoffTab').onclick=async()=>{const safe=()=>role==='staff'&&!busy&&!scanBusy&&!queueJob&&!signingIn&&!scanner&&!queue.length&&!blocked.length&&!pr.length&&!noteDirty&&!exportBusy;if(!safe()){flash('err','Stop camera and resolve waiting scans before releasing this tab.');return;}try{await saveJob;if(!safe())throw Error('Scan activity changed. Retry after synchronization.');if(confirm('Release this scanner tab? Sign in in the other tab using your access code.')){if(!safe())throw Error('Scan activity changed. Retry after synchronization.');location.reload();}}catch(e){flash('err',e.message||'Offline storage has not finished saving.')}};
$('#retryQ').onclick=load;$('#exportQ').onclick=()=>download('waiting-scans.csv',[['list','barcode','time','device','reason'],...[...queue,...blocked].map(q=>[q.l,q.b,new Date(q.t).toISOString(),q.d,q.reason||'Waiting'])]);$('#discardQ').onclick=async()=>{if(busy||scanBusy||queueJob){flash('err','Finish synchronization first');return}if(blocked.length&&confirm('Discard blocked scans? Export and verify them first.')){scanBusy=true;try{await saveQ({queue,blocked:[]});blocked=[];showQueue()}catch{flash('err','Device storage unavailable; review records retained')}finally{scanBusy=false;if(pend){pend=false;load()}}}};
$('#absentList').onclick=async e=>{const k=e.target.dataset.attend;if(k)try{await api('attend',{barcode:k});load()}catch(err){flash('err',err.message)}};

$('#l1').onchange = e => { const b = e.target.dataset.s; if (b === undefined) return; e.target.checked ? sel.add(b) : sel.delete(b); render(); };
$('#selAll').textContent='Select all matching';
$('#selAll').onclick = () => { const all = shown.length && shown.every(p => sel.has(pk(p))); shown.forEach(p => all ? sel.delete(pk(p)) : sel.add(pk(p))); render(); };
$('#rmSel').onclick = async () => {
  if (!sel.size || !confirm('Mark ' + sel.size + ' people as not attended?' )) return;
  try { await api('remove', { barcodes: [...sel] }); sel.clear(); load(); } catch (e) { flash('err', e.message); }
};
$('#l2').onclick = async e => {
  if(e.target.dataset.replace){openDirectReg(e.target.dataset.replace);return;}
  const u = e.target.dataset.unl; if (u) { unlink(u); return; }
  const bc = e.target.dataset.undo;
  if (bc && confirm('Remove the received mark for ' + bc + '?')) { try{await api('undo',{barcode:bc});load()}catch(e){flash('err',e.message)} }
};
$('#tpl').onclick = () => download('namelist-template.csv', [['name', 'barcode'], ['Example Name 1', 'A0001'], ['Example Name 2', '']]);
function exportContext(target=batch){const credential=code,access=role,auth=accountToken,epoch=accessEpoch;return {current:()=>!!access&&role===access&&batch===target&&code===credential&&accountToken===auth&&accessEpoch===epoch&&(!sessionExpires||Date.now()<sessionExpires),pending:()=>scanBusy||regSaving||uploadBusy||!!queueJob||queue.some(q=>q.l===target)||blocked.some(q=>q.l===target)};}
async function exportConfirmed(route,project,file,buttons=[],managerOnly=false){
 if(exportBusy||!batch||!role||(managerOnly&&!manager()))return;
 const target=batch,{current,pending}=exportContext(target);exportBusy=true;buttons.forEach(b=>b.disabled=true);
 try{const helpers=await import('./export-core.mjs');const rows=await helpers.confirmedExport({event:target,read:id=>api(route,undefined,id),isCurrent:current,hasPending:pending,project:helpers[project]});await download(file,rows,()=>current()&&!pending());}catch(e){if(current())flash('err',e.message||'Export cancelled; reconnect and retry');}finally{exportBusy=false;buttons.forEach(b=>b.disabled=false);}
}
$('#exc').onclick=()=>exportConfirmed('list','barcodeChangeRows','barcode-changes.csv',[$('#exc')],true);
async function managerReport(route,project,file){return exportConfirmed(route,project,file,[$(route==='barcode-history'?'#exHistory':'#exReport')],true);}
$('#exHistory').onclick=()=>managerReport('barcode-history','barcodeHistoryRows','barcode-history.csv');
$('#exReport').onclick=()=>managerReport('event-report','eventReportRows','event-summary.csv');
$('#exportCustom').onclick=async()=>{if(!manager()||!batch||exportBusy)return;const target=batch,credential=code,access=role,auth=accountToken,btn=$('#exportCustom');const filters=()=>({status:$('#reportStatus').value,barcode:$('#reportBarcode').value,includeDevice:$('#reportDevice').checked,includeRemark:$('#reportRemark').checked});const options=filters();const current=()=>manager()&&batch===target&&credential===code&&role===access&&accountToken===auth&&(!sessionExpires||Date.now()<sessionExpires)&&JSON.stringify(filters())===JSON.stringify(options);const pending=()=>scanBusy||regSaving||!!queueJob||queue.some(q=>q.l===target)||blocked.some(q=>q.l===target);exportBusy=true;btn.disabled=true;try{const {confirmedExport,customReportRows}=await import('./export-core.mjs');const rows=await confirmedExport({event:target,read:id=>api('list',undefined,id),isCurrent:current,hasPending:pending,project:s=>customReportRows(s,options)});await download('filtered-participants.csv',rows,()=>current()&&!pending());}catch(e){flash('err',e.message);}finally{exportBusy=false;btn.disabled=false;}};
function clearOverview(){clearOverviewChart();$('#overviewChartOrder').value='outstanding';overviewSequence++;overview=null;overviewPage=0;$('#overviewList').replaceChildren();$('#overviewTotals').replaceChildren();$('#overviewStatus').textContent='Refresh to view confirmed event totals.';$('#overviewExport').disabled=$('#overviewPrev').disabled=$('#overviewNext').disabled=true;$('#overviewRefresh').disabled=false;$('#overviewQuery').value='';$('#overviewFilter').value='all';}
function overviewProjection(){return overviewRows(overview,{status:$('#overviewFilter').value,query:$('#overviewQuery').value});}
function overviewCurrent(c,a,r,seq){return manager()&&code===c&&accountToken===a&&role===r&&overviewSequence===seq&&cur==='setup'&&(!sessionExpires||Date.now()<sessionExpires);}
function clearOverviewChart(){$('#overviewChart').replaceChildren();$('#overviewChartStatus').textContent='';}
function renderOverviewChart(projection){clearOverviewChart();const chart=overviewChartRows(projection,$('#overviewChartOrder').value);$('#overviewChartStatus').textContent=`Showing ${chart.items.length} of ${chart.total} filtered events · confirmed receipts only`;for(const item of chart.items){const row=document.createElement('div');row.className='chart-row';const name=document.createElement('strong');name.textContent=item.label;const detail=document.createElement('span');detail.className='chart-caption';detail.textContent=`${item.received} received · ${item.missing} outstanding · ${item.completion===null?'Not applicable':(item.completion*100).toFixed(1)+'%'}`;row.append(name,detail);if(item.expected){const progress=document.createElement('progress');progress.max=item.expected;progress.value=item.received;progress.setAttribute('aria-label',`${item.label}: ${detail.textContent}`);row.append(progress);}$('#overviewChart').append(row);}}
function renderOverview(){if(!overview||!manager())return;const x=overviewProjection(),p=pageSlice(x.items,overviewPage,25);renderOverviewChart(x);overviewPage=p.index;$('#overviewStatus').textContent='Server snapshot '+new Date(overview.asOf).toLocaleString()+' · '+x.items.length+' matching events · '+(x.items.length?p.start+1:0)+'–'+(p.start+p.items.length);$('#overviewTotals').innerHTML=Object.entries({'Events':x.items.length,'Participants':x.totals.total,'Received':x.totals.received,'Outstanding':x.totals.missing,'Not attended':x.totals.absent,'No barcode':x.totals.unregistered,'Completion':x.completion}).map(([k,v])=>`<div class="stat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('');$('#overviewList').innerHTML=p.items.map(e=>`<li><div>${esc(e.label)}<small>${e.archived?'Archived':'Active'} · ${esc(e.id.slice(0,8))} · ${e.received}/${e.received+e.missing} received · ${e.missing} outstanding · ${e.unregistered} without barcode</small></div><button class="btn alt" data-overview-event="${esc(e.id)}">Open event</button></li>`).join('');$('#overviewExport').disabled=!x.items.length;$('#overviewPrev').disabled=p.index===0;$('#overviewNext').disabled=p.index===p.last;}
$('#overviewRefresh').onclick=async()=>{if(!manager()||cur!=='setup')return;const c=code,a=accountToken,r=role,seq=++overviewSequence;overview=null;clearOverviewChart();$('#overviewList').replaceChildren();$('#overviewTotals').replaceChildren();$('#overviewExport').disabled=true;$('#overviewRefresh').disabled=true;$('#overviewStatus').textContent='Loading confirmed totals…';try{const data=await api('event-overview');if(!overviewCurrent(c,a,r,seq))return;overviewRows(data);overview=data;overviewPage=0;renderOverview();}catch(e){if(overviewCurrent(c,a,r,seq)){$('#overviewStatus').textContent=e.message;if(e.status===401||e.status===403)lockAccess(e.message);}}finally{if(overviewCurrent(c,a,r,seq))$('#overviewRefresh').disabled=false;}};
$('#overviewChartOrder').onchange=()=>{if(overview&&manager())renderOverviewChart(overviewProjection());};$('#overviewQuery').oninput=$('#overviewFilter').onchange=()=>{overviewPage=0;renderOverview();};$('#overviewPrev').onclick=()=>{overviewPage--;renderOverview();};$('#overviewNext').onclick=()=>{overviewPage++;renderOverview();};
$('#overviewList').onclick=async e=>{const id=e.target.closest('[data-overview-event]')?.dataset.overviewEvent;if(!id||!manager())return;const c=code,a=accountToken,r=role,seq=overviewSequence;await loadBatches();if(!overviewCurrent(c,a,r,seq)||!eventChoices.some(b=>b.name===id))return;$('#bq').value=id;$('#bq').onchange();showTab('scan');};
$('#overviewExport').onclick=async()=>{if(!overview||!manager())return;const c=code,a=accountToken,r=role,seq=overviewSequence,query=$('#overviewQuery').value,status=$('#overviewFilter').value;const ok=()=>overviewCurrent(c,a,r,seq)&&query===$('#overviewQuery').value&&status===$('#overviewFilter').value;try{await download('event-overview.csv',overviewProjection().rows,ok);}catch(e){if(ok())flash('err',e.message);}};
let exportBusy=false;
const exportAll=()=>exportConfirmed('list','snapshotRows','sample-list.csv',[$('#exa'),$('#exa2')],true);
$('#exa').onclick = $('#exa2').onclick = exportAll;
$('#ex1').onclick=()=>exportConfirmed('list','missingReportRows','missing.csv',[$('#ex1')],true);

// ---- register / update a barcode by scanning ----
let regBc = '', regContext=null, regSaving=false, regCamera=null;
function stopRegCamera(){const state=regCamera;if(!state)return Promise.resolve();state.cancelled=true;$('#regCamBtn').disabled=true;$('#regCamBtn').textContent='Stopping camera…';return state.done||Promise.resolve();}
async function toggleRegCamera(){
 if(regCamera){await cancelRegCamera();return;}
 if(!regContext?.person||regSaving||!sameReg()||document.hidden)return;
 const state={context:regContext,cancelled:false,active:null,done:null};regCamera=state;
 const button=$('#regCamBtn'),status=$('#regCamStatus'),region=$('#regCam');button.textContent='Stop camera';status.textContent='Starting camera…';region.hidden=false;$('#regNew').blur();
 const valid=()=>regCamera===state&&!state.cancelled&&regContext===state.context&&!document.hidden&&!$('#reg').hidden&&manager()&&batch===state.context.event&&code===state.context.credential&&generation===state.context.generation&&v===state.context.version;
 let finish;const finished=new Promise(resolve=>{finish=resolve});state.finish=finish;
 state.done=(async()=>{try{
  if(scanner)await toggleCam();if(!valid())return;
  if(!navigator.mediaDevices?.getUserMedia||!window.Html5Qrcode)throw Error('Camera requires HTTPS and scanner library');
  const active=new Html5Qrcode('regCam',{verbose:false,experimentalFeatures:{useBarCodeDetectorIfSupported:false}});state.active=active;
  const config={fps:12,qrbox:(w,h)=>({width:Math.max(50,Math.floor(w*.85)),height:Math.max(50,Math.floor(Math.min(h*.6,180)))})};
  const onCode=t=>{if(!valid()){cancelRegCamera();return;}const bc=String(t).trim();if(!bc||bc.length>200)return;$('#regNew').value=bc;status.textContent='Barcode detected. Review and save.';state.cancelled=true;finish();};
  try{await active.start({facingMode:{ideal:'environment'}},config,onCode,()=>{})}catch(first){if(!valid())return;const cameras=await Html5Qrcode.getCameras();const rear=cameras.find(c=>/back|rear|environment/i.test(c.label))||cameras[cameras.length-1];if(!rear)throw first;if(!valid())return;await active.start(rear.id,config,onCode,()=>{})}
  if(!valid())return;status.textContent='Point the camera at the new barcode.';await finished;
 }catch(e){if(valid())status.textContent='Camera unavailable. Allow camera access or enter the barcode manually.';}
 finally{try{await state.active?.stop()}catch{}try{state.active?.clear()}catch{}if(regCamera===state){regCamera=null;region.hidden=true;button.disabled=false;button.textContent='Scan with camera';if(status.textContent==='Starting camera…'||status.textContent==='Point the camera at the new barcode.')status.textContent='';}}})();
}
function cancelRegCamera(){if(regCamera){regCamera.cancelled=true;regCamera.finish?.();}return stopRegCamera();}
function canEditBarcode(){return manager()&&!archived&&!busy&&!scanBusy&&!!batch&&!!generation&&typeof v==='string'&&!queueJob&&!queue.some(q=>q.l===batch)&&!blocked.some(q=>q.l===batch);}
function sameReg(){return regContext&&regContext.event===batch&&regContext.credential===code&&regContext.generation===generation&&regContext.version===v&&canEditBarcode();}
function closeReg(){cancelRegCamera();$('#regCamStatus').textContent='';regContext=null;regBc='';$('#reg').hidden=true;$('#regNew').value='';$('#regq').value='';$('#regl').replaceChildren();$('#regPerson').textContent='';$('#regbc').textContent='';}
function renderReg() {
  const q = $('#regq').value.trim(), c = people.filter(p => !p.absent && hit(p, q)).sort((a, b) => (a.barcode ? 1 : 0) - (b.barcode ? 1 : 0));
  const add = q.length >= 2 ? `<li data-add="1" style="cursor:pointer;color:var(--ac)">➕ Add “${esc(q)}” as a new person</li>` : '';
  $('#regl').innerHTML = add + (c.length
    ? c.slice(0, 40).map(p => `<li data-id="${esc(p.id || '')}" data-from="${esc(p.barcode)}" data-n="${esc(p.name)}" style="cursor:pointer"><div>${esc(p.name)}<small>${p.barcode ? 'Has barcode ' + esc(p.barcode) + ' · will be replaced' : 'No barcode yet'}</small></div></li>`).join('') + (c.length > 40 ? '<li class="empty">Keep typing to narrow the list…</li>' : '')
    : '<li class="empty">No match</li>');
}
function beginReg(person=null){
 if(regSaving||!canEditBarcode()){flash('err','Refresh the event and resolve waiting scans before changing a barcode.');return false;}
 regContext={event:batch,credential:code,generation,version:v,person};
 $('#regSave').hidden=!person;$('#regDirect').hidden=!person;$('#regSearch').hidden=!!person;$('#reg').hidden=false;
 $('#regTitle').textContent=person?(person.barcode?'Replace barcode':'Register barcode'):'New barcode. Who is it for?';
 $('#regrcv').checked=true;$('#regrcv').disabled=!!person?.received_at;
 if(person?.received_at)$('#regrcv').checked=true;
 $('#regHint').textContent=person?.received_at?'The existing received timestamp and device will be preserved.':'Only mark received if the sample is actually present.';
 return true;
}
function openReg(bc){if(!beginReg())return false;regBc=bc;$('#regbc').textContent=bc;$('#regq').value='';renderReg();setTimeout(()=>$('#regq').focus(),80);return true;}
function openDirectReg(id){const p=people.find(p=>p.id===id&&!p.absent);if(!p||!beginReg({...p}))return;$('#regPerson').textContent=p.name+' · '+(p.barcode||'No barcode yet');$('#regNew').value='';setTimeout(()=>$('#regNew').focus(),80);}
async function saveBarcode(body,message){
 if(regSaving)return;
 const requestedContext=regContext;
 if(regCamera){await cancelRegCamera();}
 if(regSaving||regContext!==requestedContext)return;
 if(!sameReg()){closeReg();flash('err','Event or access changed. Refresh and review the barcode again.');load();return;}
 const next=String(body.barcode||'').trim();if(!next||next.length>200){flash('err','Enter a barcode of 1–200 characters');return;}
 if(people.some(p=>p.barcode===next||p.was===next)){flash('err','Barcode already assigned or reserved as an original barcode');return;}
 if(!confirm(message+(body.markReceived?' Also mark the sample as received.':'')))return;
 const context=regContext;regSaving=true;$('#regSave').disabled=$('#regx').disabled=true;
 try{
  const r=await api('assign',{...body,barcode:next,expectedVersion:context.version,generation:context.generation,device:dev,t:Date.now()},context.event);
  if(regContext!==context||context.event!==batch||context.credential!==code)return;
  closeReg();flash('ok',r.name,r.received?'Barcode saved, sample received':'Barcode saved',next);load();
 }catch(err){if(regContext===context){closeReg();flash('err',err.message+' — refresh to confirm the current barcode before retrying.');load();}}
 finally{regSaving=false;$('#regSave').disabled=$('#regx').disabled=false;}
}
$('#regCamBtn').onclick=toggleRegCamera;
window.addEventListener('pagehide',cancelRegCamera);
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelRegCamera();});
$('#regq').oninput=renderReg;
$('#regx').onclick=()=>{if(!regSaving)closeReg();};
$('#regSave').onclick=()=>{const p=regContext?.person;if(!p)return;const barcode=$('#regNew').value.trim();saveBarcode({barcode,id:p.id,from:p.barcode||undefined,markReceived:$('#regrcv').checked},(p.barcode?'Replace '+p.barcode:'Register barcode')+' with '+barcode+' for '+p.name+'?');};
$('#regNew').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#regSave').click();}};
$('#regl').onclick=e=>{
 const li=e.target.closest('li');if(!li||li.classList.contains('empty'))return;
 const body={barcode:regBc,markReceived:$('#regrcv').checked};let q;
 if(li.dataset.add){body.newName=$('#regq').value.trim();q='Add "'+body.newName+'" with barcode '+regBc+'?';}
 else{body.id=li.dataset.id;if(li.dataset.from)body.from=li.dataset.from;q=(body.from?'Replace '+body.from+' with ':'Register ')+regBc+' for '+li.dataset.n+'?';}
 saveBarcode(body,q);
};
async function unlink(bc) {
  const p = people.find(x => x.barcode === bc);
  if (!confirm('Undo the barcode change for ' + (p ? p.name : bc) + '? Its received mark is removed too.')) return;
  try { await api('unassign', { barcode: bc }); load(); } catch (e) { flash('err', e.message); }
}
$('#l1').onclick = e => { if(e.target.dataset.replace){openDirectReg(e.target.dataset.replace);return;} const b = e.target.dataset.unl; if (b) unlink(b); };
$('#manageUnknown').onclick=()=>{renderUnknownChoice();if(!unknownChoice||!$('#reg').hidden)return;if(openReg(unknownChoice.barcode))clearUnknownChoice();};
$('#dismissUnknown').onclick=clearUnknownChoice;
// Retire the previous auto-popup preference, including previously enabled devices.
localStorage.removeItem('lc-tally:regon');

// Poll only while visible and signed in; scanner updates immediately after a scan.
$('#full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else alert('Fullscreen is not supported by this browser.')}catch(e){alert('Fullscreen is restricted in this browser. Open directly.')}};
// The updater never clears storage or forcibly activates a waiting worker.
if('serviceWorker' in navigator&&window.top===window.self){
 const safeUpdate=()=>!role&&!code&&!signingIn&&!busy&&!scanBusy&&!queueJob&&!scanner&&!regCamera&&!regSaving&&!uploadBusy&&!creatingEvent&&!exportBusy&&!issuingAccess&&!queue.length&&!blocked.length&&!pr.length&&!noteDirty&&!photoState&&!ocrStorageBusy&&!accountToken&&!accountCode&&!$('#code').value&&!location.hash;
 watchTallyUpdate({safe: safeUpdate,save:()=>saveJob});
}
const loadedVersion=document.createElement('small');loadedVersion.textContent='Sample Tally V156.3';loadedVersion.style.cssText='display:block;text-align:right;padding:4px 12px;opacity:.7';document.querySelector('header').after(loadedVersion);
if(window.top!==window.self)$('#openDirect').hidden=false;
if(!staffSite)fetch('/api/apps',{cache:'no-store',credentials:'same-origin'}).then(r=>r.json()).then(d=>{$('#test-notice').hidden=!d.syntheticTally}).catch(()=>{});
// Do not expose the optional email form when link-only access is configured.
async function refreshAuthMode(){try{const r=await fetch('/api/sample-tally/auth-mode',{cache:'no-store',credentials:'same-origin',redirect:'error'});if(!r.ok)return;const d=await r.json();if(typeof d.requireMfa==='boolean'){$('#accountAccess').hidden=!d.requireMfa||!!role;if(!d.requireMfa||role)$('#accountAccess').open=false;}}catch{/* server authorization remains authoritative */}}
refreshAuthMode();
showTab('setup');applyRole();document.querySelector('#bootStatus')?.remove();const invitationParams=new URLSearchParams(location.hash.slice(1)),picLink=invitationParams.get('pic'),join=invitationParams.get('join');if(picLink||join){history.replaceState(null,'',location.pathname+location.search);if(!staffSite)setLoginStatus('Open your private invitation on the public scanner website.','error');else signIn(picLink||join,'',false,picLink?'pic':'staff')}else if(code)signIn(code);else{localStorage.removeItem('lc-tally:code');render();if(staffSite){setLoginStatus('Enter your PIC code or open your private staff link.');if(localStorage.getItem('lc-tally:pic-resume')==='1'&&navigator.onLine)signIn('@pic-session','',true);}}
setInterval(()=>{if(issuedAccess&&!issuedAccessCurrent())clearIssuedAccess();if(sessionExpires&&Date.now()>=sessionExpires)lockAccess('Access expired. Ask your PIC/admin for a new invitation.')},1000);
window.addEventListener('offline',()=>{if(code&&cryptoKey&&batch)setSync('off');});window.addEventListener('online',()=>{if(code&&cryptoKey&&!document.hidden&&!signingIn)load()});setInterval(()=>{if(!document.hidden&&navigator.onLine&&code&&cryptoKey&&!scanBusy&&!signingIn)load()},12000);setInterval(()=>{if(!document.hidden&&navigator.onLine&&code&&cryptoKey&&!signingIn)loadBatches()},90000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(!signingIn)load();if(scanner&&!wl&&navigator.wakeLock)navigator.wakeLock.request('screen').then(x=>{wl=x;wl.addEventListener('release',()=>wl=null)}).catch(()=>{})}});

// Recover only queued barcode records from a previous encrypted device vault.
// Expired/revoked credentials never regain access to server or participant names.
$('#recoverQ').onclick=async()=>{if(role){flash('err','Finish the active session before recovering old scans');return}let pass=$('#code').value.trim();if(staffSite&&!pass)pass=(prompt('Only for recovery: paste the previous private staff invitation link.')||'').trim();if(pass.startsWith('https://')||pass.startsWith('http://')){try{pass=new URLSearchParams(new URL(pass).hash.slice(1)).get('join')||''}catch{pass=''}}if(!pass){flash('err','Enter your previous access code or private invitation link');return}try{const scopes=credentialSlots(localStorage,await vaultScope(pass));if(!scopes.length)throw Error('No encrypted offline records found for that access code');let recovered={queue:[],blocked:[]};for(const scope of scopes){const data=await readVault(pass,scope);if(data)recovered=mergeWaiting(recovered,data);}const pending=[...recovered.queue,...recovered.blocked];if(!pending.length)throw Error('No waiting scans found');await download('recovered-waiting-scans.csv',[['event ID','generation','barcode','time','device','operation ID','reason'],...pending.map(q=>[q.l,q.g,q.b,new Date(q.t).toISOString(),q.d,q.op,q.reason||'Not confirmed; PIC must reconcile'])]);flash('ok','Recovery export requested. Ask the PIC to reconcile; no scans were replayed.');}catch(e){flash('err','Recovery unavailable: '+e.message)}finally{$('#code').value='';}};

// Optional Auth tokens live only in memory; never persisted in the offline vault.
async function accountRequest(route,body){const r=await fetch('/api/sample-tally/'+route,{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',headers:{'content-type':'application/json','x-code':accountCode,...(accountToken?{authorization:'Bearer '+accountToken}:{})},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Account request failed');return d;}
$('#accountLogin').onclick=async()=>{if(signingIn||busy||scanBusy||queueJob||queue.length||blocked.length){$('#accountStatus').textContent='Finish or export waiting scans first.';return;}const btn=$('#accountLogin');btn.disabled=true;const entered=$('#code').value.trim();lockAccess('');accountCode=entered;$('#accountFactor').hidden=true;$('#accountEnroll').textContent='';try{if(!accountCode)throw Error('Enter your event access code first');const d=await accountRequest('auth-login',{email:$('#accountEmail').value.trim(),password:$('#accountPassword').value});accountToken=d.token;if(d.factors?.length){accountFactor=d.factors[0].id;}else{const enrollment=await accountRequest('auth-enroll',{});accountFactor=enrollment.id;$('#accountEnroll').textContent='Add this setup key to your authenticator app, then enter its six-digit code: '+enrollment.secret;}$('#accountFactor').hidden=false;$('#accountStatus').textContent='Enter the code from your authenticator.';}catch(e){accountToken='';$('#accountStatus').textContent=e.message;}finally{$('#accountPassword').value='';resetAccountVisibility();btn.disabled=false;}};
$('#accountVerify').onclick=async()=>{const btn=$('#accountVerify');btn.disabled=true;try{if(accountCode!==$('#code').value.trim())throw Error('Access code changed; verify account again');const d=await accountRequest('auth-verify',{factorId:accountFactor,code:$('#accountOTP').value.trim()});const pass=accountCode;await signIn(pass,d.token);$('#accountStatus').textContent=role?'Account verified.':'Sign-in failed.';}catch(e){$('#accountStatus').textContent=e.message;}finally{$('#accountOTP').value='';btn.disabled=false;}};

/* V95 shared local file selector — keeps original native input and all handlers. */
(()=>{
 if(typeof document.querySelectorAll!=='function'||typeof MutationObserver!=='function')return;
 const records=new Map();
 const refresh=()=>{for(const [input,entry] of records){if(!input.isConnected){records.delete(input);continue;}const files=input.files;const count=files?.length||0;const text=count===1?files[0].name:count>1?`${count} files selected`:'No file selected';if(entry.name.textContent!==text)entry.name.textContent=text;const label=input.hasAttribute('webkitdirectory')?'Select folder':input.hasAttribute('capture')?'Take photo':count?'Change selection':input.multiple?'Browse files':'Browse';if(entry.action.textContent!==label)entry.action.textContent=label;}};
 const enhance=input=>{if(records.has(input)||input.hidden||input.getAttribute('aria-hidden')==='true'||input.classList.contains('lc-file-native')||!input.parentNode)return;const shell=document.createElement('span');shell.className='lc-file-picker';const action=document.createElement('span');action.className='lc-file-action';action.setAttribute('aria-hidden','true');const name=document.createElement('span');name.className='lc-file-name';name.setAttribute('aria-hidden','true');input.before(shell);shell.append(input,action,name);input.classList.add('lc-file-native');records.set(input,{action,name});};
 const scan=()=>{document.querySelectorAll('input[type="file"]').forEach(enhance);refresh();};
 const boot=()=>{scan();let queued=false;new MutationObserver(()=>{if(!queued){queued=true;queueMicrotask(()=>{queued=false;scan();});}}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','type','disabled','multiple','capture','webkitdirectory']});document.addEventListener('change',refresh,true);document.addEventListener('reset',()=>queueMicrotask(refresh),true);document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh);setInterval(()=>{if(!document.hidden)refresh();},500);};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
