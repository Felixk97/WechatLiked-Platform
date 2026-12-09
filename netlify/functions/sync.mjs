import {withPlatformDiagnostics} from '../lib/platform-diagnostics.mjs';
// Retire old personal-sync clients without allowing new writes.
const handle = async () => new Response(JSON.stringify({error:"Personal synchronization has been retired. Reload My Apps to use the shared workspace."}), {status:410,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
export const config = {path:"/api/sync"};

export default req=>withPlatformDiagnostics('sync',req,handle);
