"""Encrypted pilot snapshot backup and verification. Use only authorized test data.
Requires age (brew install age), private key held separately. No plaintext file is written.
Restore is restricted to an empty dedicated TEST database and revokes imported credentials.
"""
import argparse, datetime, getpass, hashlib, json, os, pathlib, re, subprocess, tempfile, urllib.request

def rpc(url, key, name, payload):
    if not re.fullmatch(r'https://[a-z0-9-]+\.supabase\.co/?',url): raise ValueError('Use hosted project URL only')
    if not (key.startswith('sb_secret_') or key.count('.')==2): raise ValueError('Server secret required')
    headers={'apikey':key,'Content-Type':'application/json'}
    if not key.startswith('sb_secret_'): headers['Authorization']='Bearer '+key
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs): return None
    req=urllib.request.Request(url.rstrip('/')+'/rest/v1/rpc/'+name,data=json.dumps(payload).encode(),headers=headers)
    with urllib.request.build_opener(NoRedirect()).open(req,timeout=15) as response:
        return json.loads(response.read(12_000_000))

def encode(snapshot):
    state=snapshot['state']; validate(state)
    data=json.dumps(state,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
    return json.dumps({'format':'lifecare-tally-preview-v1','created':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sha256':hashlib.sha256(data).hexdigest(),'state':state},ensure_ascii=False,separators=(',',':')).encode()

def validate(s):
    if not isinstance(s,dict) or set(s)!= {'users','events','operations'} or any(not isinstance(s[k],list) for k in s): raise ValueError('Unexpected snapshot structure')
    if len(json.dumps(s,ensure_ascii=False,allow_nan=False).encode())>7_500_000: raise ValueError('Snapshot exceeds pilot capacity')
    for k in s:
        seen=set()
        for pair in s[k]:
            if not isinstance(pair,list) or len(pair)!=2 or not isinstance(pair[0],str) or pair[0] in seen or not isinstance(pair[1],dict): raise ValueError('Invalid snapshot record')
            seen.add(pair[0])
    for eid,e in s['events']:
        if e.get('id')!=eid or not isinstance(e.get('state'),dict) or not isinstance(e['state'].get('people'),list) or not isinstance(e['state'].get('got'),dict): raise ValueError('Invalid event structure')
    return s

def decode(raw):
    if len(raw)>12_000_000: raise ValueError('Backup too large')
    b=json.loads(raw);s=validate(b['state']);data=json.dumps(s,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
    if b.get('format')!='lifecare-tally-preview-v1' or hashlib.sha256(data).hexdigest()!=b.get('sha256'): raise ValueError('Backup checksum mismatch')
    return s

def summary(s):
    print('Events:',len(s['events']),'Participants:',sum(len(e['state']['people']) for _,e in s['events']),'Received:',sum(len(e['state']['got']) for _,e in s['events']),'Access records:',len(s['users']))

def creds(): return input('Dedicated TEST Supabase project URL: ').strip(), getpass.getpass('Server secret (hidden): ').strip()

def write_encrypted(path, recipient, raw):
    if not re.fullmatch(r'age1[0-9a-z]+',recipient):raise ValueError('Use an age public recipient')
    # Publish only complete ciphertext. Interrupted runs never leave a final-looking partial file.
    path=pathlib.Path(path)
    fd,tmp=tempfile.mkstemp(prefix='.lc-age-',dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as out:
            subprocess.run(['age','-r',recipient],input=raw,stdout=out,check=True,timeout=120)
            out.flush();os.fsync(out.fileno())
        if pathlib.Path(tmp).stat().st_size==0:raise ValueError('Empty encrypted output')
        os.link(tmp,path)
    finally:
        pathlib.Path(tmp).unlink(missing_ok=True)


def validate_restore(state, max_participants=5000):
    """Reject orphan receipts and ambiguous identifiers before attempting a restore."""
    import urllib.parse
    validate(state)
    for eid,event in state['events']:
        e=event['state'];people=e['people'];got=e['got'];ids=set();codes=set();current={}
        if len(people)>max_participants or not isinstance(e.get('events'),list) or not isinstance(e.get('audit'),list) or any(not isinstance(x,dict) for x in e['events']+e['audit']) or type(e.get('archived',False)) is not bool:raise ValueError('Unsupported event shape')
        for p in people:
            if not isinstance(p,dict) or not isinstance(p.get('id'),str) or not p['id'] or p['id'] in ids or not isinstance(p.get('name'),str) or not p['name'] or not isinstance(p.get('barcode'),str):raise ValueError('Invalid participant')
            if 'absent' in p and type(p['absent']) is not bool:raise ValueError('Invalid attendance flag')
            ids.add(p['id']);bc=p['barcode'];old=p.get('was','')
            if not isinstance(old,str) or old and (not bc or bc==old):raise ValueError('Invalid barcode alias')
            for code in {bc,old}-{''}:
                if code in codes:raise ValueError('Duplicate barcode alias')
                codes.add(code)
            if bc:current['b:'+urllib.parse.quote(bc,safe="~!*'()-._")]=p
        for key,receipt in got.items():
            if key not in current or current[key].get('absent') or not isinstance(receipt,dict) or type(receipt.get('t')) not in (int,float) or not 1<=receipt['t']<=8640000000000000 or not isinstance(receipt.get('d'),str):raise ValueError('Invalid or orphan receipt')
    return state

def restore_empty_test(url,key,state,call=rpc,mode="snapshot"):
    # Verify before any write; CAS prevents overwriting even if the target changes after read.
    if mode not in ("snapshot","relational"):raise ValueError("Invalid storage mode")
    version="v51" if mode=="relational" else "v46"
    validate_restore(state,10000 if mode=="relational" else 5000)
    import copy,uuid
    s=copy.deepcopy(state)
    for _,user in s['users']:user['revoked']=True
    s['operations']=[]
    for _,event in s['events']:
        event['state']['ops']={}
        event['state']['v']=str(uuid.uuid4())
        event['state']['generation']=str(uuid.uuid4())
        event['owner']='master'
    current=call(url,key,'lifecare_tally_read_'+version,{});validate(current['state'])
    if any(current['state'].values()):raise ValueError('Target is not empty; no records changed')
    if call(url,key,'lifecare_tally_commit_'+version,{'expected':current['version'],'next_state':s}) is not True:raise ValueError('Target changed; restore refused')
    actual=call(url,key,'lifecare_tally_read_'+version,{})
    if actual['state']!=s:raise ValueError('Restore read-back mismatch; stop and investigate')
    return s

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('action',choices=['backup','verify','restore-empty-test']);p.add_argument('file',type=pathlib.Path);p.add_argument('--recipient');p.add_argument('--identity',type=pathlib.Path);p.add_argument('--mode',choices=['snapshot','relational'],default='snapshot');a=p.parse_args() 
    if a.action=='backup':
        if not a.recipient or not a.recipient.startswith('age1'): p.error('Provide an age public recipient with --recipient')
        if a.file.exists(): raise ValueError('Refusing to overwrite backup')
        if input('Dedicated TEST project and authorized dummy records? Type yes: ')!='yes': return
        u,k=creds();snap=rpc(u,k,'lifecare_tally_read_'+('v51' if a.mode=='relational' else 'v46'),{});raw=encode(snap)
        write_encrypted(a.file,a.recipient,raw)
        print('Encrypted backup created. Verify it before relying on it.');summary(snap['state']);return
    if not a.identity:p.error('Provide --identity path to your age identity')
    if a.file.stat().st_size>13_000_000:raise ValueError('Encrypted file exceeds pilot limit')
    raw=subprocess.run(['age','-d','-i',str(a.identity),str(a.file)],stdout=subprocess.PIPE,check=True).stdout
    s=decode(raw);summary(s);print('PASS: encrypted backup decoded and checksum verified')
    if a.action=='restore-empty-test':
        if input('Restore ONLY to a different EMPTY test project, revoking all imported access? Type RESTORE TEST: ')!='RESTORE TEST':return
        u,k=creds();restore_empty_test(u,k,s,mode=a.mode)
        print('PASS: restore verified. Imported invitations revoked, events master-owned, stale operation IDs and scan generations reset.')
if __name__=='__main__':
    try:main()
    except Exception as e:raise SystemExit('Backup operation failed: '+type(e).__name__+'. Check configuration; no credentials or records printed.')
