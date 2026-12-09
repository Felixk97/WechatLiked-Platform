// Read-only lookup. Use an authorized server-side Resend key; never pass it in the command line.
import {readAlertDelivery} from '../netlify/lib/admin-alerts.mjs';
try{console.log(JSON.stringify(await readAlertDelivery(process.argv[2],{key:process.env.RESEND_READ_API_KEY})));}catch{console.error('Delivery lookup failed; verify the provider ID and read permissions.');process.exitCode=1;}
