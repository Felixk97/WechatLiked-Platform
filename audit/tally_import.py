"""Offline migration of full Sample Tally XLSX exports into an encrypted TEST backup.
No network calls. One file per event; never group separate events by label.
"""
import argparse, collections, datetime as dt, pathlib, uuid, urllib.parse, json
from tally_backup import encode, summary, write_encrypted

HEAD=('name','barcode','original_barcode','status','received_at','device','list','remark')

def read_rows(path):
    from openpyxl import load_workbook
    if path.suffix.lower()!='.xlsx' or path.stat().st_size>15_000_000:
        raise ValueError('Only full XLSX exports up to 15 MB are supported')
    book=load_workbook(path,read_only=True,data_only=False,keep_links=False)
    try:
        rows=book.worksheets[0].iter_rows(values_only=False)
        header=next(rows,())
        if tuple(c.value for c in header)!=HEAD:raise ValueError('Unexpected full export header')
        for row in rows:
            if all(c.value is None for c in row):continue
            if len(row)!=len(HEAD) or any(c.data_type in ('f','e') for c in row):raise ValueError('Formula/error or unexpected columns')
            yield dict(zip(HEAD,(c.value for c in row)))
    finally:book.close()

def field(r,key,maxlen,required=False):
    v=r.get(key)
    if v is None:v=''
    if not isinstance(v,str) or len(v.encode('utf-16-le'))//2>maxlen or v!=v.strip() or any(ord(c)<32 or ord(c)==127 for c in v) or (required and not v):
        raise ValueError('Invalid '+key+' (must be original text; no automatic truncation)')
    return v

def convert(rows, now=None, max_participants=5000):
    now=int(dt.datetime.now(dt.timezone.utc).timestamp()*1000) if now is None else now
    people=[];got={};seen=set();label=note=None;counts=collections.Counter()
    for r in rows:
        if len(people)>=max_participants:raise ValueError('Event exceeds participant limit')
        name=field(r,'name',100,True);bc=field(r,'barcode',200);old=field(r,'original_barcode',200)
        event=field(r,'list',60,True);remark=field(r,'remark',200)
        if label is None:label,note=event,remark
        if (label,note)!=(event,remark):raise ValueError('Mixed event labels or remarks; separate source events first')
        if old and (not bc or old==bc):raise ValueError('Invalid original/current barcode pair')
        for b in {bc,old}-{''}:
            if b in seen:raise ValueError('Duplicate current or original barcode')
            seen.add(b)
        status=field(r,'status',20,True);when=field(r,'received_at',40);device=field(r,'device',100)
        if status not in ('received','missing','not attended'):raise ValueError('Unknown or pending status')
        p={'id':str(uuid.uuid4()),'name':name,'barcode':bc}
        if old:p.update(was=old,reg=1)
        if status=='not attended':p['absent']=True
        if status=='received':
            if not bc or not when:raise ValueError('Received record lacks barcode or timestamp')
            stamp=dt.datetime.fromisoformat(when.replace('Z','+00:00'))
            if stamp.tzinfo is None:raise ValueError('Receipt timezone required')
            t=int(stamp.timestamp()*1000)
            if t<=1 or t>now:raise ValueError('Invalid or future receipt timestamp')
            got['b:'+urllib.parse.quote(bc,safe="~!*'()-._")]={'t':t,'d':device}
        elif when or device:raise ValueError('Unreceived record has receipt metadata')
        people.append(p);counts[status]+=1
    if not people:raise ValueError('Empty export')
    eid=str(uuid.uuid4());state={'v':str(uuid.uuid4()),'generation':str(uuid.uuid4()),'people':people,'got':got,'events':[],'audit':[{'t':now,'action':'migration','d':'Master admin','actor':'master','detail':'Full XLSX receipt migration; historical audit unavailable'}],'ops':{},'label':label,'note':note,'archived':True,'archivedAt':None}
    return [eid,{'id':eid,'owner':'master','state':state}],counts

def prepare(paths,max_participants=5000):
    snap={'users':[],'events':[],'operations':[]};seen=set();totals=collections.Counter()
    for path in paths:
        resolved=path.resolve()
        if resolved in seen:raise ValueError('Repeated source file')
        seen.add(resolved)
        event,counts=convert(read_rows(path),max_participants=max_participants);snap['events'].append(event);totals.update(counts)
    raw=encode({'state':snap})
    return raw,snap,totals

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('exports',type=pathlib.Path,nargs='+');p.add_argument('--output',type=pathlib.Path);p.add_argument('--recipient');p.add_argument('--mode',choices=['snapshot','relational'],default='snapshot');a=p.parse_args()
    raw,snap,counts=prepare(a.exports,10000 if a.mode=="relational" else 5000);summary(snap);print('Status totals:',dict(counts));print('All imported events archived, master-owned, without invitations. Historical scans/audit and registration flags not in export cannot be reconstructed.')
    if not a.output:return
    if not a.recipient:p.error('--recipient is required for encrypted output')
    if input('Authorized synthetic records and one reviewed event per file? Type PREPARE TEST: ')!='PREPARE TEST':return
    write_encrypted(a.output,a.recipient,raw);print('Encrypted migration backup created; no database contacted.')
if __name__=='__main__':
    try:main()
    except Exception as e:raise SystemExit('Migration stopped: '+type(e).__name__+'. Check full text XLSX fields and pilot limits; no records printed.')
