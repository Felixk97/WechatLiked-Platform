import {staffInvitationOrigin} from '../lib/staff-origin.mjs';
import {isValidAdminCode} from '../lib/tally-access.mjs';
import {createStaffAuth,verifyActiveInvitation} from '../lib/tally-auth.mjs';
import {createSupabaseStore,createPersistentHandler} from '../lib/tally-persistent.mjs';
import {withTallyDiagnostics} from '../lib/tally-diagnostics.mjs';
import {configuredWorkspace} from '../lib/operations-store.mjs';
// Platform-level IP throttle runs before function/RPC execution; allow shared screening Wi-Fi.
export const config={path:'/api/sample-tally/*',rateLimit:{windowLimit:2400,windowSize:60,aggregateBy:['ip','domain']}};
const err=(error,status=503)=>new Response(JSON.stringify({error}),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
// Log only predefined diagnostic labels; never log raw exceptions, URLs, keys or request headers.
export function tallyConfigReason(stage,error){
 const known={
  'Invalid storage mode':'invalid-storage-mode',
  'Use a dedicated hosted Supabase project URL':'invalid-supabase-url',
  'Invalid operations database URL':'invalid-supabase-url',
  'Invalid URL':'invalid-url',
  'Server secret key required':'missing-or-invalid-server-secret',
  'Workspace unavailable or not initialized':'workspace-not-initialized',
  'Operations RPC unavailable':'workspace-rpc-unavailable',
  'Invalid Auth project':'invalid-auth-project',
  'Dedicated publishable key required':'invalid-auth-publishable-key',
  'Invalid staff binding configuration':'invalid-staff-bindings',
  'Invalid enrollment window configuration':'invalid-enrollment-windows',
  'Database RPC failed':'database-rpc-unavailable'
 };
 const message=error?.message;
 const reason=Object.hasOwn(known,message)?known[message]:'unspecified';
 return {stage,reason};
}
async function handle(req){
 // Explicit preview gate; do not enable for real participant records until independently approved.
 const e=process.env;if(e.TALLY_DATABASE_PREVIEW!=='true')return err('Sample Tally production storage is not enabled. Use synthetic local staging only.');
 let stage='request-validation';
 try{
  const url=new URL(req.url);if(url.protocol!=='https:'||url.origin!==e.TALLY_ALLOWED_ORIGIN||req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return err('Forbidden',403);
  // Public same-origin capability hint only; never returns keys, bindings or records.
  const route=url.pathname.split('/').pop();
  if(route==='auth-mode'){if(req.method!=='GET')return err('Method not allowed',405);return new Response(JSON.stringify({requireMfa:e.TALLY_REQUIRE_MFA==='true'}),{headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});}
  if(!isValidAdminCode(e.TALLY_ADMIN_CODE))return err('Configure a non-empty admin access code compatible with HTTP headers');
  if(!req.headers.get('x-code')||req.headers.get('x-code').length>256)return err('Invalid access',401);
  stage='blob-store-import';const {getStore}=await import('@netlify/blobs');
  stage='blob-store-connect';const blob=getStore({name:'launcher',consistency:'strong'});
  stage='workspace-config';const workspace=configuredWorkspace(blob);
  stage='workspace-read';const {settings}=await workspace.read();if(!settings.toolsSampleTally||settings.privacyMode!=='standard')return err('Sample Tally disabled by administrator',403);
  stage='tally-database-config';
  const mode=e.TALLY_STORAGE_MODE||'snapshot';
  const store=createSupabaseStore({url:e.TALLY_SUPABASE_URL,key:e.TALLY_SUPABASE_SECRET,mode,eventTransactions:e.TALLY_EVENT_TRANSACTIONS==='true'});
  if(e.TALLY_REQUIRE_MFA==='true'){
   stage='staff-auth-config';
   const auth=createStaffAuth({url:e.TALLY_SUPABASE_URL,publishableKey:e.TALLY_AUTH_PUBLISHABLE_KEY,bindings:e.TALLY_AUTH_BINDINGS,enrollmentWindows:e.TALLY_MFA_ENROLLMENT_WINDOWS});
   if(!auth.isBound(req.headers.get('x-code')))return err('Account not authorized for this access code',403);
   stage='staff-rate-limit';
   if(await store.rateLimit(req.headers.get('x-code'))!==true)return new Response(JSON.stringify({error:'Request temporarily limited; waiting scans retained'}),{status:429,headers:{'content-type':'application/json','cache-control':'no-store','retry-after':'60'}});
   stage='staff-auth-request';
   if(route.startsWith('auth-')){if(req.headers.get('origin')!==url.origin)return err('Forbidden',403);const denied=await verifyActiveInvitation(req,createPersistentHandler({store,adminCode:e.TALLY_ADMIN_CODE,maxParticipants:mode==='relational'?10000:5000}));if(denied)return denied;return auth.handle(req,route);}
   if(!await auth.guard(req))return err('Staff account and authenticator verification required',401);
  }else if(route.startsWith('auth-'))return err('Account sign-in is not enabled for this test deployment',404);
  stage='persistent-handler';
  const response=await createPersistentHandler({store,adminCode:e.TALLY_ADMIN_CODE,publicStaffOrigin:staffInvitationOrigin(e),picInvitationOrigin:e.TALLY_PUBLIC_PIC_PREVIEW==='true'&&mode==='snapshot'?staffInvitationOrigin(e):null,requireRateLimit:e.TALLY_REQUIRE_MFA!=='true',maxParticipants:mode==='relational'?10000:5000})(req);
  if(route==='invite'&&req.method==='POST'&&response.ok){const staffOrigin=staffInvitationOrigin(e);if(staffOrigin){const data=await response.json();return new Response(JSON.stringify({...data,staffOrigin}),{status:response.status,headers:response.headers});}}
  return response;
 }catch(e){console.error('Tally preview configuration error',JSON.stringify(tallyConfigReason(stage,e)));return err('Persistent preview unavailable')}
}
export default req=>withTallyDiagnostics(req,handle);
