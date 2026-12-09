"""Local synthetic staging only; no model downloads or real records. Run after tally_local.py."""
from concurrent.futures import ThreadPoolExecutor
import json, urllib.request, urllib.error, uuid
BASE='http://127.0.0.1:8766'
ADMIN='synthetic-admin-2026'
def call(code,route,body=None,event=''):
    r=urllib.request.Request(BASE+'/api/sample-tally/'+route, data=json.dumps(body).encode() if body is not None else None,headers={'X-Code':code,'X-List':event,'Content-Type':'application/json'})
    try: response=urllib.request.urlopen(r,timeout=75)
    except urllib.error.HTTPError as e: response=e
    with response: return response.status,json.load(response)
def ok(*args):
    status,d=call(*args); assert status==200,(status,d); return d
def main():
    with urllib.request.urlopen(BASE+'/api/apps') as response: assert json.load(response)['syntheticTally'],'Start local synthetic staging first'
    a=ok(ADMIN,'issue-pic',{'name':'Demo PIC A'})['token']; b=ok(ADMIN,'issue-pic',{'name':'Demo PIC B'})['token']
    body={'label':'Synthetic same-name event','people':[{'name':'Demo Person','barcode':'00001'}]}
    with ThreadPoolExecutor(2) as ex: x,y=list(ex.map(lambda c:ok(c,'create',dict(body,op=str(uuid.uuid4()))),(a,b)))
    assert x['event']!=y['event']; assert call(a,'list',None,y['event'])[0]==403
    print('PASS: simultaneous PIC uploads, unique events and cross-event read denial',flush=True)
    eid=x['event']; t1=ok(a,'invite',{'name':'Demo scanner A'},eid);t2=ok(a,'invite',{'name':'Demo scanner B'},eid)
    s=ok(t1['token'],'list',None,eid); assert call(t1['token'],'upload',body,eid)[0]==403
    with ThreadPoolExecutor(2) as ex: result=list(ex.map(lambda c:ok(c,'scan',{'barcode':'00001','generation':s['generation'],'op':str(uuid.uuid4())},eid),(t1['token'],t2['token'])))
    assert sorted(r['status'] for r in result)==['dup','ok']; assert ok(a,'list',None,eid)['got']==['00001']
    print('PASS: event-scoped staff, simultaneous scans and single receipt count',flush=True)
    assert call(a,'upload',dict(body,merge=True,expectedVersion=s['v']),eid)[0]==409
    s=ok(a,'list',None,eid); assert call(a,'upload',dict(body,merge=False,expectedVersion=s['v']),eid)[0]==409
    ok(a,'revoke',{'id':t1['id']});assert call(t1['token'],'session')[0]==401
    ok(a,'archive',{},eid);assert call(t2['token'],'session')[0]==401
    print('PASS: stale upload and destructive replacement blocked; access revoked on demand and archive',flush=True)
if __name__=='__main__':main()
