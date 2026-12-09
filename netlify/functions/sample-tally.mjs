import {isValidAdminCode} from '../lib/tally-access.mjs';
import {createStaffAuth,verifyActiveInvitation} from '../lib/tally-auth.mjs';
import {createSupabaseStore,createPersistentHandler} from '../lib/tally-persistent.mjs';
import {withTallyDiagnostics} from '../lib/tally-diagnostics.mjs';
import {configuredWorkspace} from '../lib/operations-store.mjs';
// Platform-level IP throttle runs before function/RPC execution; allow shared screening Wi-Fi.
export const config={path:'/api/sample-tally/*',rateLimit:{windowLimit:2400,windowSize:60,aggregateBy:['ip','domain']}};
const err=(error,status=503)=>new Response(JSON.stringify({error}),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
async function handle(req){
 // Explicit preview gate; do not enable for real participant records until independently approved.
 const e=process.env;if(e.TALLY_DATABASE_PREVIEW!=='true')return err('Sample Tally production storage is not enabled. Use synthetic local staging only.');
 try{
  const url=new URL(req.url);if(url.protocol!=='https:'||url.origin!==e.TALLY_ALLOWED_ORIGIN||req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return err('Forbidden',403);
  // Public same-origin capability hint only; never returns keys, bindings or records.
  const route=url.pathname.split('/').pop();
  if(route==='auth-mode'){if(req.method!=='GET')return err('Method not allowed',405);return new Response(JSON.stringify({requireMfa:e.TALLY_REQUIRE_MFA==='true'}),{headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});}
  if(!isValidAdminCode(e.TALLY_ADMIN_CODE))return err('Configure a non-empty admin access code compatible with HTTP headers');
  if(!req.headers.get('x-code')||req.headers.get('x-code').length>256)return err('Invalid access',401);
  const {getStore}=await import('@netlify/blobs');const {settings}=await configuredWorkspace(getStore({name:'launcher',consistency:'strong'})).read();if(!settings.toolsSampleTally||settings.privacyMode!=='standard')return err('Sample Tally disabled by administrator',403);
  const mode=e.TALLY_STORAGE_MODE||'snapshot';
  const store=createSupabaseStore({url:e.TALLY_SUPABASE_URL,key:e.TALLY_SUPABASE_SECRET,mode,eventTransactions:e.TALLY_EVENT_TRANSACTIONS==='true'});
  if(e.TALLY_REQUIRE_MFA==='true'){
   const auth=createStaffAuth({url:e.TALLY_SUPABASE_URL,publishableKey:e.TALLY_AUTH_PUBLISHABLE_KEY,bindings:e.TALLY_AUTH_BINDINGS,enrollmentWindows:e.TALLY_MFA_ENROLLMENT_WINDOWS});
   if(!auth.isBound(req.headers.get('x-code')))return err('Account not authorized for this access code',403);
   if(await store.rateLimit(req.headers.get('x-code'))!==true)return new Response(JSON.stringify({error:'Request temporarily limited; waiting scans retained'}),{status:429,headers:{'content-type':'application/json','cache-control':'no-store','retry-after':'60'}});
   if(route.startsWith('auth-')){if(req.headers.get('origin')!==url.origin)return err('Forbidden',403);const denied=await verifyActiveInvitation(req,createPersistentHandler({store,adminCode:e.TALLY_ADMIN_CODE,maxParticipants:mode==='relational'?10000:5000}));if(denied)return denied;return auth.handle(req,route);}
   if(!await auth.guard(req))return err('Staff account and authenticator verification required',401);
  }else if(route.startsWith('auth-'))return err('Account sign-in is not enabled for this test deployment',404);
  return createPersistentHandler({store,adminCode:e.TALLY_ADMIN_CODE,requireRateLimit:e.TALLY_REQUIRE_MFA!=='true',maxParticipants:mode==='relational'?10000:5000})(req);
 }catch(e){console.error('Tally preview configuration error',e.name);return err('Persistent preview unavailable')}
}
export default req=>withTallyDiagnostics(req,handle);
