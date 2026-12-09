"""Synthetic LOOPBACK stress check; never points to a live database. Leaves archived dummy events in local staging."""
import argparse, concurrent.futures, time, uuid
from tally_access_http import call,ok,ADMIN
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--staff',type=int,default=20,choices=range(1,51));p.add_argument('--people',type=int,default=5000,choices=range(1,5001));a=p.parse_args()
assert a.people>=a.staff,'Need at least one participant per staff'
start=time.monotonic(); pic=ok(ADMIN,'issue-pic',{'name':'Stress test PIC'})['token'];people=[{'name':f'Dummy {i:05d}','barcode':f'{i:08d}'} for i in range(a.people)];event=ok(pic,'create',{'label':'Synthetic stress test','people':people,'op':str(uuid.uuid4())})['event'];generation=ok(pic,'list',None,event)['generation'];tokens=[ok(pic,'invite',{'name':f'Dummy staff {i}'},event)['token'] for i in range(a.staff)]
def scan(i):
    return ok(tokens[i%a.staff],'scan',{'barcode':people[i//2]['barcode'],'generation':generation,'op':str(uuid.uuid4())},event)['status']
with concurrent.futures.ThreadPoolExecutor(max_workers=a.staff) as pool:results=list(pool.map(scan,range(2*a.staff)))
assert results.count('ok')==a.staff and results.count('dup')==a.staff,results
state=ok(pic,'list',None,event);assert len(state['people'])==a.people and len(state['got'])==a.staff
ok(pic,'archive',{},event)
print(f'PASS: {a.people} dummy participants; {a.staff} staff; {2*a.staff} scan requests; {a.staff} unique receipts; {a.staff} duplicates; {time.monotonic()-start:.2f}s total')
print('Scope: local in-memory synthetic backend, not a production Supabase throughput benchmark.')
