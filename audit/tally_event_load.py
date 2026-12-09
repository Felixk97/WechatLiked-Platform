"""Opt-in two-event load test using EXISTING synthetic events only. No live records.
Config: owner-only JSON, url (HTTPS deployment), testOnly=true, events: [{id,code,generation,barcodes:[...]},...].
Set distinct dummy barcodes; submitted scans are intentionally persisted in the synthetic events.
"""
import argparse,concurrent.futures,json,statistics,time,urllib.request,urllib.error,uuid,re
from tally_maintenance import load_config

def run(cfg,workers=20):
    if cfg.get('testOnly') is not True or not 1<=workers<=50:raise ValueError('Explicit synthetic test and 1–50 workers required')
    base=cfg['url'].rstrip('/')
    if not re.fullmatch(r'https://[a-zA-Z0-9.-]+',base):raise ValueError('HTTPS origin only')
    events=cfg['events'];assert len(events)==2 and events[0]['id']!=events[1]['id']
    jobs=[]
    for event in events:
        if not event['barcodes'] or len(event['barcodes'])>500 or len(set(event['barcodes']))!=len(event['barcodes']):raise ValueError('Use 1–500 unique dummy barcodes per event')
        for bc in event['barcodes']:
            for _ in range(2):jobs.append((event,bc))
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*a,**kw):return None
    def submit(job):
        event,bc=job;start=time.monotonic();data=json.dumps({'barcode':bc,'generation':event['generation'],'op':str(uuid.uuid4())}).encode()
        headers={'content-type':'application/json','x-code':event['code'],'x-list':event['id'],'origin':base}
        if event.get('token'):headers['authorization']='Bearer '+event['token']
        try:
            r=urllib.request.build_opener(NoRedirect()).open(urllib.request.Request(base+'/api/sample-tally/scan',data=data,headers=headers),timeout=15)
            with r:status=json.loads(r.read()).get('status','unexpected')
            status=status if status in ('ok','dup','unknown','absent') else 'unexpected'
        except urllib.error.HTTPError as e:status='http-'+str(e.code)
        except Exception:status='network-error'
        return status,round((time.monotonic()-start)*1000,1)
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:results=list(pool.map(submit,jobs))
    counts={s:sum(x[0]==s for x in results) for s in set(x[0] for x in results)};times=sorted(x[1] for x in results)
    # Requires unreceived dummy barcodes before test. No IDs, credentials or barcode values printed.
    expected=len(jobs)//2
    return {'requests':len(jobs),'outcomes':counts,'medianMs':statistics.median(times),'p95Ms':times[int((len(times)-1)*.95)],'passed':counts=={'ok':expected,'dup':expected}}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--config',required=True);p.add_argument('--workers',type=int,default=20);a=p.parse_args()
    if input('This WILL submit dummy scans to two dedicated synthetic events. Type TEST ONLY: ')!='TEST ONLY':raise SystemExit('Cancelled')
    result=run(load_config(a.config),a.workers);print(json.dumps(result));raise SystemExit(0 if result['passed'] else 1)
