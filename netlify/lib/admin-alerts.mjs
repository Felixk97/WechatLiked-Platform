import {createHash} from 'node:crypto';
import {operationsFromEnv} from './operations-store.mjs';
const EMAIL=/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,63}$/;
const hour=3600000;
export function alertConfig(env){
 if(env.PLATFORM_ALERT_EMAIL!=='true')return null;
 if(env.PLATFORM_DIAGNOSTICS_SQL!=='true')throw Error('Alert diagnostics not enabled');
 const from=env.PLATFORM_ALERT_FROM||'',to=env.PLATFORM_ALERT_TO||'',key=env.RESEND_API_KEY||'';
 if(from.length>254||to.length>254||!EMAIL.test(from)||!EMAIL.test(to)||!/^re_[A-Za-z0-9_-]+$/.test(key))throw Error('Alert configuration invalid');
 return {from,to,key};
}
export async function runAdminAlert({env=process.env,clock=Date.now,fetcher=fetch,remote}={}){
 const cfg=alertConfig(env);if(!cfg)return {state:'disabled'};
 const end=Math.floor(clock()/hour)*hour,start=end-hour;
 const iso=new Date(start).toISOString();
 const count=await (remote||operationsFromEnv(env)).alertCount(iso);
 if(!Number.isSafeInteger(count)||count<0||count>500)throw Error('Alert count invalid');
 if(count<5)return {state:'below-threshold'};
 // One immutable email per completed UTC hour, destination and deployment. No error details or clinical records leave the platform.
 const scope=createHash('sha256').update(JSON.stringify([env.TALLY_SUPABASE_URL||'',env.SITE_ID||'',cfg.from,cfg.to])).digest('hex').slice(0,32);
 const response=await fetcher('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{authorization:'Bearer '+cfg.key,'content-type':'application/json','Idempotency-Key':`lifecare-alert/${scope}/${start}`},body:JSON.stringify({from:cfg.from,to:[cfg.to],subject:'LifeCare Platform: repeated server errors',text:`At least five server failures were recorded in the UTC hour starting ${iso}. Review System Error Monitoring in the LifeCare administrator dashboard. This notice contains no participant records.`})});
 if(!response.ok)throw Error('Alert provider unavailable');
 const body=await response.json().catch(()=>null);if(typeof body?.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(body.id))throw Error('Alert provider confirmation invalid');
 if(env.PLATFORM_ALERT_HISTORY==='true'){if(await (remote||operationsFromEnv(env)).alertAccept(body.id,iso)!==true)throw Error('Alert history unavailable');}
 return {state:'accepted',id:body.id,hour:iso};
}

export async function readAlertDelivery(id,{key,fetcher=fetch}={}){
 if(typeof id!=='string'||!(/^[A-Za-z0-9_-]{1,100}$/).test(id)||!/^re_[A-Za-z0-9_-]+$/.test(key||''))throw Error('Invalid tracking ID or read key');
 const r=await fetcher('https://api.resend.com/emails/'+encodeURIComponent(id),{method:'GET',headers:{authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('Delivery status unavailable');
 const d=await r.json();if(d.id!==id)throw Error('Delivery confirmation mismatch');
 const allowed=['sent','delivered','delivery_delayed','bounced','suppressed','failed','complained','opened','clicked','scheduled','canceled','cancelled','queued'];
 return {id,status:allowed.includes(d.last_event)?d.last_event:'unknown'};
}

export async function refreshAlertHistory({env=process.env,remote,fetcher=fetch}={}){
 if(env.PLATFORM_ALERT_HISTORY!=="true"||env.PLATFORM_ALERT_EMAIL!=="true")return {checked:0};
 const key=env.RESEND_READ_API_KEY;if(!/^re_[A-Za-z0-9_-]+$/.test(key||''))throw Error('Alert history read key missing');
 const db=remote||operationsFromEnv(env),rows=await db.alertHistory(true);if(!Array.isArray(rows)||rows.length>5)throw Error('Invalid alert history');
 const results=await Promise.all(rows.map(async row=>{try{const {id,status}=await readAlertDelivery(row.provider_id,{key,fetcher});return await db.alertStatus(id,status)===true;}catch{return false;}}));return {checked:results.filter(Boolean).length};
}

// Sending failures must not block delivery history reconciliation (or vice versa).
export async function scheduledAlertCycle({send=runAdminAlert,refresh=refreshAlertHistory}={}){
 const [notification,history]=await Promise.allSettled([Promise.resolve().then(send),Promise.resolve().then(refresh)]);
 return {ok:notification.status==='fulfilled'&&history.status==='fulfilled',notification:notification.status==='fulfilled'?notification.value:{state:'error'},history:history.status==='fulfilled'?history.value:{state:'error'}};
}
