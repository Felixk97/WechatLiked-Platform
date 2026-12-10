// One writer per encrypted credential vault, not per browser. Locks are retained
// for document lifetime to protect asynchronous writes. Never use raw codes as lock names.
export function createVaultWriter(locks=globalThis.navigator?.locks){
 const held=new Set(),pending=new Map();
 return {get held(){return held.size>0},holds(scope){return held.has(scope)},acquire(scope='legacy'){
  if(scope!=='legacy'&&!/^[a-f0-9]{64}(?:-[a-f0-9]{32})?$/.test(scope))return Promise.reject(Error('Invalid vault scope'));
  if(held.has(scope))return Promise.resolve();if(pending.has(scope))return pending.get(scope);
  if(!locks?.request)return Promise.reject(Error('This browser cannot protect the offline scan queue. Use a current browser with Web Locks support.'));
  const name='lifecare-tally-vault-writer-v1'+(scope==='legacy'?'':':'+scope);
  const promise=new Promise((resolve,reject)=>{try{Promise.resolve(locks.request(name,{mode:'exclusive',ifAvailable:true},async lock=>{if(!lock){const e=Error('This access code is already open in another tab. Close that tab or use another authorized code.');e.code='VAULT_BUSY';reject(e);return;}held.add(scope);resolve();await new Promise(()=>{});})).catch(e=>{held.delete(scope);reject(e);});}catch(e){reject(e);}}).finally(()=>pending.delete(scope));pending.set(scope,promise);return promise;
 }};
}
