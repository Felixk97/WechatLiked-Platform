import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isValidAdminCode,createAccessHandler} from '../netlify/lib/tally-access.mjs';
import {createPersistentHandler} from '../netlify/lib/tally-persistent.mjs';
test('operator-selected admin code format and empty/invalid rejection',()=>{
 for(const code of ['A','My-code!','A custom passphrase','a'.repeat(64),'x'.repeat(256)])assert.equal(isValidAdminCode(code),true);
 for(const code of ['',undefined,' ',' leading','trailing ','a\nb','x'.repeat(257)]){assert.equal(isValidAdminCode(code),false);assert.throws(()=>createAccessHandler({adminCode:code}));}
});
test('custom admin code authenticates and wrong or blank codes fail, including persistent handler',async()=>{
 const adminCode='Synthetic!9';
 const state={users:[],events:[],operations:[]};
 const handlers=[createAccessHandler({adminCode}),createPersistentHandler({adminCode,store:{read:async()=>({version:'v1',state:structuredClone(state)}),commit:async()=>true,rateLimit:async()=>true},requireRateLimit:true})];
 for(const handle of handlers){
  const request=code=>new Request('https://synthetic.invalid/api/sample-tally/session',{headers:{'x-code':code}});
  const accepted=await handle(request(adminCode));assert.equal(accepted.status,200);assert.equal((await accepted.json()).role,'admin');
  for(const code of ['wrong',''])assert.equal((await handle(request(code))).status,401);
 }
});
