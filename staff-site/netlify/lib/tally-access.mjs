// Shared access rules. The persistent adapter commits isolated snapshots atomically.
import { randomUUID, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { mutate } from './tally-core.mjs';
import { readJson } from './body.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const clean=(s,n=100)=>String(s??'').trim().slice(0,n);
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
const err=(message,status=400)=>reply({error:message},status);
const fresh=()=>({v:randomUUID(),generation:randomUUID(),people:[],got:{},events:[],audit:[],ops:{},label:'',note:'',archived:false,archivedAt:null});
const HISTORY_LIMIT=10000;
const publicEvent=(id,s)=>({name:id,label:s.label,note:s.note,count:s.people.length,archived:s.archived,archivedAt:s.archivedAt??null,version:s.v});
export const isValidAdminCode=code=>typeof code==='string'&&code.length>0&&code.length<=256&&code===code.trim()&&/^[\x20-\x7e]+$/.test(code);
export function createAccessHandler({adminCode,clock=Date.now,maxParticipants=5000,staffOnly=false,publicPicEnabled=false,picInvitationOrigin=null,publicStaffOrigin=null,state={users:[],events:[],operations:[]}}={}){
 if(!staffOnly&&!isValidAdminCode(adminCode))throw Error('Configure a non-empty admin access code compatible with HTTP headers');
 const adminHash=staffOnly?null:hash(adminCode), users=new Map(state.users), events=new Map(state.events), operations=new Map(state.operations);
 const master={id:'master',name:'Master admin',role:'admin',expires:null};
 const can=(a,e)=>!e.state.deleted&&(a.role==='admin'||(a.role==='pic'&&e.owner===a.id)||(a.role==='staff'&&a.event===e.id));
 const PIC_SESSION_MAX=90*86400000;
 const valid=u=>!!u&&!u.revoked&&(u.expires===null||clock()<u.expires);
 const picById=id=>[...users.values()].find(u=>u.role==='pic'&&u.id===id&&valid(u));
 const ownerName=id=>id==='master'?'Master PIC':([...users.values()].find(u=>u.role==='pic'&&u.id===id)?.name||'Former PIC');
 const eventView=(id,e,a)=>({...publicEvent(id,e.state),...(a.role!=='staff'?{ownerId:e.owner,ownerName:ownerName(e.owner)}:{})});
 const picCookie=(token,age)=>'__Host-lc_pic='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict'+(age===null?'':'; Max-Age='+age);
 const issue=(data,custom)=>{let token=custom||randomBytes(32).toString('base64url');while(!custom&&(users.has(hash(token))||hash(token)===adminHash))token=randomBytes(32).toString('base64url');const u={...data,id:randomUUID()};users.set(hash(token),u);return {token,id:u.id,expires:u.expires}};
 // Separate reusable PIC codes from invitation credentials and legacy raw hashes.
 const picKey=code=>hash('lc-pic-code-v154:'+code);
 const inviteKey=token=>hash('lc-pic-invite-v154:'+token);
 const blockedPicCode=code=>{const raw=users.get(hash(code)),next=users.get(picKey(code));return hash(code)===adminHash||!!(raw&&(!raw.revoked||!['pic','retired'].includes(raw.role)))||!!(next&&!next.revoked);};
 const retired=()=>({id:randomUUID(),name:'Retired credential',role:'retired',revoked:true,expires:null});
 const keepRevoked=u=>{let k;do{k=hash('lc-retired:'+randomUUID());}while(users.has(k));users.set(k,u);};
 const putPic=(code,u)=>{const raw=hash(code),key=picKey(code),prior=users.get(key);if(prior)keepRevoked(prior);if(!users.has(raw))users.set(raw,retired());users.set(key,u);};
 const newPicLink=u=>{const token=randomBytes(32).toString('base64url');u.picInviteHash=inviteKey(token);u.picOrigin=picInvitationOrigin;return {id:u.id,token,expires:u.expires,picOrigin:picInvitationOrigin,invitationVersion:2};};
 const record=(s,a,route,detail='')=>{s.audit.push({t:clock(),action:route,d:a.name,actor:a.id,detail});s.audit=s.audit.slice(-3000)};
 const handle=async req=>{
  try{
   const url=new URL(req.url);if(!url.pathname.startsWith('/api/sample-tally/'))return err('Not found',404);
   if(req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return err('Forbidden',403);
   const route=url.pathname.slice('/api/sample-tally/'.length),method=req.method;
   if(!['GET','POST'].includes(method))return err('Method not allowed',405);
   // Synthetic staging is invitation-only. No identity or credentials are exposed.
   if(route==='auth-mode')return method==='GET'?reply({requireMfa:false}):err('Method not allowed',405);
   const code=req.headers.get('x-code')||'';if(code.length>256)return err('Invalid access code',401);
   const digest=hash(code);let a=adminHash&&timingSafeEqual(Buffer.from(digest,'hex'),Buffer.from(adminHash,'hex'))?master:users.get(digest),picSession=null;
   if(staffOnly&&publicPicEnabled&&route==='pic-login'&&method==='POST'){
    let body;try{body=await readJson(req,2000)}catch{return err('Invalid login',400)}
    if(body.invitation===true){a=/^[A-Za-z0-9_-]{43}$/.test(code)?[...users.values()].find(u=>u.role==='pic'&&valid(u)&&u.picInviteHash===inviteKey(code)&&u.picOrigin===url.origin):null;}
    else{const named=users.get(picKey(code));if(named)a=named;}
    if(!valid(a)||a.role!=='pic'||(a.picOrigin&&a.picOrigin!==url.origin))return err('Invalid PIC access',401);
    a.vaultSecret ||= randomBytes(32).toString('base64url');
    const token=randomBytes(32).toString('base64url'),remember=body.remember===true,now=clock(),expires=Math.min(now+(remember?PIC_SESSION_MAX:8*3600000),a.expires??Infinity);
    a.picSessions=Object.fromEntries(Object.entries(a.picSessions||{}).filter(([,x])=>x>clock()).slice(-9));a.picSessions[hash(token)]=expires;
    const r=reply({ok:true,expires,sessionBinding:hash(token),...(body.bootstrap===true?{role:a.role,name:a.name,event:a.event||null,vaultSecret:a.vaultSecret,batches:[...events].filter(([,e])=>can(a,e)).map(([k,e])=>eventView(k,e,a))}:{})});r.headers.set('Set-Cookie',picCookie(token,remember?Math.floor((expires-now)/1000):null));return r;
   }
   if(staffOnly&&publicPicEnabled&&req.headers.get('x-lc-pic-session')==='1'){
    a=null;for(const u of users.values()){if(u.role==='pic'&&valid(u)&&Object.hasOwn(u.picSessions||{},digest)&&u.picSessions[digest]>clock()){a=u;picSession={expires:u.picSessions[digest]};break;}}
   }
   if(!a||a.revoked||(a.expires!==null&&clock()>=a.expires))return err('Access expired, revoked or invalid. Ask your PIC/admin for access.',401);
   if(staffOnly){
    if(a.role==='pic'&&publicPicEnabled&&picSession){if(!(route==='session'&&method==='GET'&&!req.headers.get('x-lc-pic-binding'))&&req.headers.get('x-lc-pic-binding')!==digest)return err('PIC session changed. Sign in again.',401);if(route==='pic-remember'&&method==='POST'){const now=clock(),expires=Math.min(now+PIC_SESSION_MAX,a.expires??Infinity);a.picSessions[digest]=expires;const r=reply({ok:true,expires});r.headers.set('Set-Cookie',picCookie(code,Math.floor((expires-now)/1000)));return r;}if(route==='pic-logout'&&method==='POST'){delete a.picSessions[digest];const r=reply({ok:true});r.headers.set('Set-Cookie',picCookie('',0));return r;}if(!((method==='GET'&&['session','batches','list','details','stats','event-overview','event-report','barcode-history','access-list'].includes(route))||(method==='POST'&&['create','invite','revoke','scan','upload','assign','unassign','undo','remove','attend','note','archive','restore'].includes(route))))return err('PIC action not permitted',403);}
    else if(a.role!=='staff'||!publicStaffOrigin||a.staffOrigin!==publicStaffOrigin||!(method==='GET'&&['session','batches','list','details','stats'].includes(route)||method==='POST'&&route==='scan'))return err('Staff invitation required',403);
   }
   let b={};if(method==='POST'){try{b=await readJson(req,2000000)}catch(e){return err('Invalid or oversized request',e.tooLarge?413:400)}}
   // No await from here through mutation/commit: all operations serialize in this one Node process.
   if(a.revoked||(a.expires!==null&&clock()>=a.expires))return err('Access expired or revoked',401);
   const id=req.headers.get('x-list')||'',event=events.get(id),allowed=event&&can(a,event);
   if(route==='session'&&method==='GET')return reply({role:a.role,name:a.name,expires:picSession?picSession.expires:a.expires,event:a.event||null,...(picSession?{vaultSecret:a.vaultSecret,sessionBinding:digest}:{}),...(url.searchParams.get('bootstrap')==='1'?{batches:[...events].filter(([,e])=>can(a,e)).map(([k,e])=>eventView(k,e,a))}:{})});
   if(route==='batches'&&method==='GET')return reply({role:a.role,batches:[...events].filter(([,e])=>can(a,e)).map(([k,e])=>eventView(k,e,a))});
   if(route==='event-overview'&&method==='GET'){
    if(a.role==='staff')return err('Event manager required',403);
    const items=[];
    for(const [key,e] of events){if(!can(a,e))continue;const s=e.state;let received=0,missing=0,absent=0,unregistered=0;
     for(const p of s.people){if(p.barcode&&Object.hasOwn(s.got,'b:'+encodeURIComponent(p.barcode)))received++;else if(p.absent)absent++;else{missing++;if(!p.barcode)unregistered++;}}
     items.push({id:key,label:s.label,archived:!!s.archived,version:s.v,total:s.people.length,received,missing,absent,unregistered});
    }
    return reply({asOf:clock(),items});
   }
   if(route==='issue-pic'&&method==='POST'){
    if(a.role!=='admin')return err('Master administrator only',403);
    const name=clean(b.name);if(!name)return err('PIC name required');
    // Legacy clients may still request a generated 30-day code. Custom PIC codes never expire.
    if(!Object.hasOwn(b,'accessCode'))return reply(issue({name,role:'pic',expires:clock()+30*86400000}));
    const chosen=b.accessCode;
    if(!isValidAdminCode(chosen)||chosen.length<5)return err('Use at least 5 characters; no leading or trailing spaces.');
    if(b.publicInvitation===true){
     if(!picInvitationOrigin)return err('Public PIC invitations are not configured. Check scanner origin and access flags.',503);
     if(blockedPicCode(chosen))return err('Access code belongs to an active account. Choose another code.',409);
     const u={id:randomUUID(),name,role:'pic',expires:null};putPic(chosen,u);return reply(newPicLink(u));
    }
    const chosenHash=hash(chosen);if(chosenHash===adminHash||users.has(chosenHash)||users.has(picKey(chosen)))return err('Access code already used. Choose a different code.',409);
    return reply({...issue({name,role:'pic',expires:null},chosen),...(picInvitationOrigin?{picOrigin:picInvitationOrigin}:{})});
   }
   if(route==='access-list'&&method==='GET'&&a.role==='staff')return err('Not authorized',403);
   if(route==='access-list'&&method==='GET')return reply({accounts:[...users.values()].filter(u=>!u.revoked&&(a.role==='admin'||(a.role==='pic'&&u.issuer===a.id))).map(({id,name,role,event,expires,revoked})=>({id,name,role,event,expires,revoked:!!revoked}))});
   if(route==='issue-pic-link'&&method==='POST'){
    if(a.role!=='admin')return err('Master administrator only',403);
    if(!picInvitationOrigin)return err('Public PIC invitations are not configured. Check scanner origin and access flags.',503);
    const u=picById(b.id);if(!u)return err('PIC not available',409);return reply(newPicLink(u));
   }
   if(route==='reset-pic'&&method==='POST'){
    if(a.role!=='admin')return err('Master administrator only',403);
    const entry=[...users.entries()].find(([,u])=>u.id===b.id&&u.role==='pic'&&!u.revoked);if(!entry)return err('PIC not available',409);
    const chosen=b.accessCode;if(!isValidAdminCode(chosen)||chosen.length<5)return err('Use at least 5 characters; no leading or trailing spaces.');const next=hash(chosen);
    if(b.publicInvitation===true){
     if(!picInvitationOrigin)return err('Public PIC invitations are not configured. Check scanner origin and access flags.',503);
     if(blockedPicCode(chosen))return err('Access code belongs to an active account. Choose another code.',409);
     const [old,u]=entry;users.set(old,retired());u.picSessions={};delete u.picInviteHash;putPic(chosen,u);return reply(newPicLink(u));
    }
    if(next===adminHash||users.has(next)||users.has(picKey(chosen)))return err('Access code already used. Choose a different code.',409);
    const [old,u]=entry;users.set(old,{id:randomUUID(),name:'Retired credential',role:'retired',revoked:true,expires:null});u.picSessions={};delete u.picInviteHash;users.set(next,u);
    return reply({id:u.id,token:chosen,expires:u.expires,...(picInvitationOrigin?{picOrigin:picInvitationOrigin}:{})});
   }
   if(route==='renew-pic'&&method==='POST'){
    if(a.role!=='admin')return err('Master administrator only',403);
    const u=[...users.values()].find(x=>x.id===b.id);if(!u||u.role!=='pic'||u.revoked)return err('PIC is unavailable; issue new access if revoked',409);
    u.expires=b.unlimited===true||u.expires===null?null:clock()+30*86400000;return reply({ok:true,expires:u.expires});
   }
   if(route==='revoke'&&method==='POST'){
    const u=[...users.values()].find(x=>x.id===b.id);if(!u||!(a.role==='admin'||(a.role==='pic'&&u.issuer===a.id)))return err('Not authorized',403);
    u.revoked=true;u.picSessions={};delete u.picInviteHash;if(u.role==='pic')for(const x of users.values())if(x.issuer===u.id)x.revoked=true;return reply({ok:true});
   }
   if(route==='create'&&method==='POST'){
    if(a.role==='staff')return err('PIC or administrator required',403);
    const label=clean(b.label,60);if(!label)return err('Event name required');let owner=a.id;if(Object.hasOwn(b,'ownerId')&&b.ownerId!==a.id){if(a.role!=='admin')return err('Master administrator only',403);if(b.ownerId!=='master'&&!picById(b.ownerId))return err('Choose an active PIC',400);owner=b.ownerId;}
    const op=clean(b.op);const key=a.id+':create:'+op;if(op&&operations.has(key))return reply(operations.get(key));if(op&&operations.size>=10000)return err('Pilot operation limit reached; contact administrator',507);
    const s=fresh();let result;if(b.emptyEvent===true&&Array.isArray(b.people)&&b.people.length===0){s.label=label;s.note=clean(b.note,200);result={ok:true,count:0};}else result=mutate(s,'upload',{...b,label,merge:false},a.name,'admin',maxParticipants);if(result.error)return err(result.error,result.status);
    const eid=randomUUID();record(s,a,'create','Created screening event');events.set(eid,{id:eid,owner,state:s});const out={...result,event:eid,version:s.v};if(op)operations.set(key,out);return reply(out);
   }
   if(!allowed)return err('Choose an assigned event',403);
   const s=event.state;
   if(route==='delete-event'&&method==='POST'){
    if(a.role!=='admin')return err('Master administrator only',403);
    if(!s.archived||b.expectedVersion!==s.v||b.confirm!==s.label||b.exportAcknowledged!==true)return err('Archive, export and confirm the current event name before deleting.',409);
    // Tombstone prevents event resurrection by delayed scans. Remove participant data but retain ID and deletion audit metadata.
    for(const u of users.values())if(u.event===id)u.revoked=true;
    event.state={...fresh(),label:'Deleted event',archived:true,deleted:true,deletedAt:clock(),audit:[{t:clock(),actor:a.id,action:'delete-event'}]};return reply({ok:true});
   }
   if(route==='transfer-owner'&&method==='POST'){
    if(a.role!=='admin')return err('Master administrator only',403);
    if(!s.archived||b.expectedVersion!==s.v)return err('Archive the event and refresh before transferring ownership.',409);
    const target=b.id==='master'?master:[...users.values()].find(u=>u.id===b.id&&u.role==='pic'&&!u.revoked&&(u.expires===null||u.expires>clock()));
    if(!target)return err('Choose an active PIC or master admin',400);
    if(event.owner===target.id)return reply({ok:true,version:s.v});
    event.owner=target.id;for(const u of users.values())if(u.event===id)u.revoked=true;
    s.generation=randomUUID();s.v=randomUUID();s.ops={};record(s,a,'transfer-owner','Ownership reassigned; event invitations revoked');
    return reply({ok:true,version:s.v});
   }
   if(route==='invite'&&method==='POST'){
    if(a.role==='staff'||s.archived)return err('Active event manager required',403);
    const name=clean(b.name);if(!name)return err('Staff name required');
    // Keep the older hours request compatible; new clients use whole days.
    let duration;
    if(Object.hasOwn(b,'days')){if(!Number.isInteger(b.days)||b.days<1||b.days>30||Object.hasOwn(b,'hours'))return err('Choose 1 to 30 whole days');duration=b.days*86400000;}
    else{const hours=Math.max(1,Math.min(24,Number(b.hours)||12));duration=hours*3600000;}
    const expires=Math.min(clock()+duration,a.expires??Infinity);
    if(b.publicInvitation===true&&!publicStaffOrigin)return err('Public staff invitations are not configured. Check scanner origin and access flags.',503);
    const result=issue({name,role:'staff',event:id,issuer:a.id,expires,...(publicStaffOrigin?{staffOrigin:publicStaffOrigin}:{})});record(s,a,'invite',name);return reply({...result,...(publicStaffOrigin?{staffOrigin:publicStaffOrigin}:{})});
   }
   if(method==='GET'){
    if(route==='barcode-history'||route==='event-report'){
     if(a.role==='staff')return err('Event manager required',403);
     const common={v:s.v,generation:s.generation,label:s.label,note:s.note,archived:s.archived};
     if(route==='barcode-history')return reply({...common,history:s.barcodeHistory||[],limit:HISTORY_LIMIT,coverage:'Recorded from V70 onward; older changes are not reconstructed'});
     return reply({...common,people:s.people,got:s.people.filter(p=>s.got['b:'+encodeURIComponent(p.barcode)]).map(p=>p.barcode),details:Object.fromEntries(s.people.filter(p=>s.got['b:'+encodeURIComponent(p.barcode)]).map(p=>[p.barcode,s.got['b:'+encodeURIComponent(p.barcode)]])),events:s.events});
    }
    if(route==='list'&&url.searchParams.get('v')===s.v)return reply({role:a.role,v:s.v,generation:s.generation,label:s.label,note:s.note,archived:s.archived,audit:a.role==='staff'?[]:s.audit.slice(-100)});
    const details=Object.fromEntries(s.people.filter(p=>s.got['b:'+encodeURIComponent(p.barcode)]).map(p=>[p.barcode,s.got['b:'+encodeURIComponent(p.barcode)]]));
    if(route==='list'){const same=url.searchParams.get('v')===s.v;return reply({role:a.role,v:s.v,generation:s.generation,label:s.label,note:s.note,archived:s.archived,people:same?undefined:s.people,got:same?undefined:Object.keys(details),details:same?undefined:details,events:same?undefined:s.events.slice(-2000),audit:a.role==='staff'?[]:s.audit.slice(-100)})}
    if(route==='details')return reply(details);if(route==='stats')return reply({events:s.events});return err('Not found',404);
   }
   if(!['scan','upload','assign','unassign','undo','remove','attend','note','archive','restore','clear'].includes(route))return err('Not found',404);
   if(a.role==='staff'&&route!=='scan'||route==='clear'&&a.role!=='admin')return err('Not authorized',403);
   const op=clean(b.op),opKey=a.id+':'+route+':'+op;if(op&&Object.hasOwn(s.ops,opKey))return reply(s.ops[opKey]);
   if((['upload','clear'].includes(route)||(['archive','restore'].includes(route)&&Object.hasOwn(b,'expectedVersion')))&&b.expectedVersion!==s.v)return err('Event changed. Refresh and review before changing this event.',409);
   if(route==='assign'&&((Object.hasOwn(b,'expectedVersion')&&b.expectedVersion!==s.v)||(Object.hasOwn(b,'generation')&&b.generation!==s.generation)))return err('Event changed. Refresh and review before changing a barcode.',409);
   if(route==='upload'&&!b.merge&&(Object.keys(s.got).length||s.events.length))return err('Received or scan history exists. Merge instead; replacement would lose records.',409);
   const change=['assign','unassign'].includes(route);
   if(change&&((s.barcodeHistory||[]).length>=HISTORY_LIMIT))return err('Barcode history capacity reached. Contact administrator before changing barcodes; no history was discarded.',507);
   const draft=structuredClone(s);
   const prior=change&&(route==='unassign'||!b.newName)?s.people.find(p=>route==='unassign'?p.barcode===clean(b.barcode,200):b.from?p.barcode===b.from:p.id===b.id):null;
   const beforeReceipt=prior?.barcode?s.got['b:'+encodeURIComponent(prior.barcode)]:null;
   const result=mutate(draft,route,b,a.name,a.role==='staff'?'staff':'admin',maxParticipants);if(result.error)return err(result.error,result.status);
   if(change){
    const next=route==='assign'?draft.people.find(p=>p.barcode===clean(b.barcode,200)):draft.people.find(p=>p.id===prior?.id);
    const p=next||prior,afterReceipt=next?.barcode?draft.got['b:'+encodeURIComponent(next.barcode)]:null;
    (draft.barcodeHistory??=[]).push({id:randomUUID(),t:clock(),generation:s.generation,participant:p.id,name:p.name,action:route==='unassign'?(next?'unlinked':'removed registration'):b.newName?'added participant':prior?.barcode?'replaced':'registered',from:prior?.barcode||'',to:next?.barcode||'',actor:a.id,actorName:a.name,actorRole:a.role,receipt:beforeReceipt?(afterReceipt?'preserved':'removed'):afterReceipt?'created':'none'});
   }

   if(route==='archive')draft.archivedAt=clock();if(route==='restore')draft.archivedAt=null;record(draft,a,route,route==='scan'?clean(b.barcode):route==='assign'?draft.audit.at(-1)?.detail||'':'');draft.v=randomUUID();draft.events=draft.events.slice(-10000);
   if(op){draft.ops[opKey]=result;const keys=Object.keys(draft.ops);if(keys.length>10000)delete draft.ops[keys[0]]}
   event.state=draft;if(route==='archive'||route==='clear'){for(const u of users.values())if(u.event===id)u.revoked=true;}return reply(result);
  }catch(e){console.error('Tally access failure',e.name);return err('Service unavailable',503)}
 };
 // State is isolated per persistent request; local staging still shares its in-memory maps.
 return async req=>{const result=await handle(req);state.users=[...users];state.events=[...events];state.operations=[...operations];return result;};
}
