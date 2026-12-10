// Isolated staff writers: each tab owns an encrypted vault. A newly authenticated
// tab adopts only abandoned vaults under exclusive Web Locks. No active vault is overwritten.
export const VAULT_PREFIX='lc-tally:v2-';
const SCOPE=/^[a-f0-9]{64}(?:-[a-f0-9]{32})?$/;
export function credentialSlots(storage,scope){
 if(!/^[a-f0-9]{64}$/.test(scope))throw Error('Invalid credential scope');
 const keys=[];for(let i=0;i<storage.length;i++){const key=storage.key(i);if(!key?.startsWith(VAULT_PREFIX))continue;const s=key.slice(VAULT_PREFIX.length);if(SCOPE.test(s)&&(s===scope||s.startsWith(scope+'-')))keys.push(s);}
 return keys.sort();
}
export async function chooseStaffVault(writer,scope,random=()=>crypto.randomUUID().replace(/-/g,'')){
 try{await writer.acquire(scope);return scope;}catch(e){if(e.code!=='VAULT_BUSY')throw e;}
 const alternate=scope+'-'+random();if(!SCOPE.test(alternate))throw Error('Invalid tab identifier');await writer.acquire(alternate);return alternate;
}
export function mergeWaiting(current,other){
 const pending=new Map(),review=new Map();
 const id=q=>q.op?`op:${q.op}`:`legacy:${JSON.stringify([q.l,q.g,q.b,q.t,q.d])}`;
 for(const source of [current,other]){for(const q of source.queue||[]){const k=id(q);if(!pending.has(k))pending.set(k,q);}for(const q of source.blocked||[]){const k=id(q);if(!review.has(k))review.set(k,q);}}
 for(const k of review.keys())pending.delete(k);
 return {queue:[...pending.values()],blocked:[...review.values()]};
}
export async function adoptAbandonedVaults({storage,writer,credential,active,read,persist,state}){
 let result=state;
 for(const scope of credentialSlots(storage,credential)){
  if(scope===active)continue;
  try{await writer.acquire(scope);}catch(e){if(e.code==='VAULT_BUSY')continue;throw e;}
  const recovered=await read(scope);if(!recovered)continue;
  const next=mergeWaiting(result,recovered);
  // Persist new vault BEFORE deleting the old one. If deletion fails, operation IDs
  // make future re-adoption safe. Never import stale participant caches.
  await persist(next);storage.removeItem(VAULT_PREFIX+scope);result=next;
 }
 return result;
}
