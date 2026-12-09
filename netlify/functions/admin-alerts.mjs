import {scheduledAlertCycle} from '../lib/admin-alerts.mjs';
export const config={schedule:'*/15 * * * *'};
export default async function(){
 const result=await scheduledAlertCycle();
 console.info('LifeCare alert cycle: notification='+result.notification.state+' history='+ (result.history.state==='error'?'error':'checked '+result.history.checked));
 return new Response(null,{status:result.ok?204:503});
}
