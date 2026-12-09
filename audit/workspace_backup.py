"""Encrypted launcher workspace backup/restore for isolated synthetic projects only.
No participant data, no auth sessions, no database credentials in the backup.
"""
import argparse, datetime, hashlib, json, pathlib, re, subprocess, sys, uuid
from tally_backup import rpc, write_encrypted
from tally_cms_backup import cms_encrypt
from tally_maintenance import load_config, private_backup_directory

MAX=5_000_000
READ='lifecare_workspace_read_v55'
RESTORE='lifecare_workspace_restore_empty_v56'

def project(url):
    m=re.fullmatch(r'https://([a-z0-9-]+)\.supabase\.co/?',url)
    if not m:raise ValueError('Hosted test project required')
    return m.group(1)

def canonical(value):return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()

def validate(state):
    if not isinstance(state,dict) or set(state)!={'apps','settings','history'} or not isinstance(state['apps'],list) or not isinstance(state['settings'],dict) or not isinstance(state['history'],list) or len(state['apps'])>100 or len(state['history'])>50:raise ValueError('Invalid workspace')
    ids=set()
    for app in state['apps']:
        if not isinstance(app,dict) or not isinstance(app.get('id'),str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,60}',app['id']) or app['id'] in ids:raise ValueError('Invalid app id')
        ids.add(app['id'])
        from urllib.parse import urlsplit
        u=urlsplit(app.get('url',''))
        if u.scheme!='https' or not u.hostname or u.username or u.password:raise ValueError('Invalid app URL')
    if any(not isinstance(x,dict) for x in state['history']) or len(canonical(state))>3_900_000:raise ValueError('Invalid history or workspace size')
    return state

def encode(snapshot,url):
    state=validate(snapshot['state']); revision=str(uuid.UUID(snapshot['revision']))
    payload={'format':'lifecare-workspace-v56','sourceProject':project(url),'revision':revision,'created':datetime.datetime.now(datetime.timezone.utc).isoformat(),'state':state}
    return canonical({'payload':payload,'sha256':hashlib.sha256(canonical(payload)).hexdigest()})

def decode(raw):
    if len(raw)>MAX:raise ValueError('Backup too large')
    envelope=json.loads(raw); p=envelope['payload']
    if envelope['sha256']!=hashlib.sha256(canonical(p)).hexdigest() or p['format']!='lifecare-workspace-v56':raise ValueError('Checksum or format mismatch')
    if not re.fullmatch(r'[a-z0-9-]+',p['sourceProject']):raise ValueError('Invalid source project')
    uuid.UUID(p['revision']);validate(p['state']);return p

def backup(cfg,call=rpc,age=write_encrypted,cms=cms_encrypt):
    if cfg.get('testOnly') is not True:raise ValueError('Explicit test-only approval required')
    url=cfg['url']; project(url); directory=private_backup_directory(cfg['backupDir'])
    raw=encode(call(url,cfg['secret'],READ,{}),url)
    prefix='workspace-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex
    method=cfg.get('encryption','cms')
    if method=='cms':path=directory/(prefix+'.cms');cms(path,cfg['certificate'],raw)
    elif method=='age':path=directory/(prefix+'.age');age(path,cfg['recipient'],raw)
    else:raise ValueError('Unsupported encryption')
    if not path.is_file() or path.stat().st_size==0:raise ValueError('No encrypted backup created')
    return path

def decrypt(path,identity,certificate=None):
    path=pathlib.Path(path)
    if path.is_symlink() or not path.is_file() or not 0<path.stat().st_size<=MAX+500_000:raise ValueError('Invalid backup file')
    if path.suffix=='.cms' and certificate:args=['openssl','cms','-decrypt','-binary','-inform','DER','-in',str(path),'-recip',certificate,'-inkey',identity]
    elif path.suffix=='.age':args=['age','-d','-i',identity,str(path)]
    else:raise ValueError('Unsupported encryption or certificate missing')
    return decode(subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,timeout=120).stdout)

def restore(cfg,payload,call=rpc):
    if cfg.get('testOnly') is not True or cfg.get('restoreApproved') is not True:raise ValueError('Explicit test restore approval required')
    target=project(cfg['url'])
    if target==payload['sourceProject']:raise ValueError('Must restore to a different project')
    state=validate(payload['state']);url,key=cfg['url'],cfg['secret']
    if call(url,key,READ,{}) is not None:raise ValueError('Workspace already exists; no write')
    result=call(url,key,RESTORE,{'initial_state':state})
    if not result or result['state']!=state:raise ValueError('Restore refused or result mismatch')
    if call(url,key,READ,{})!=result:raise ValueError('Read-back mismatch; investigate before use')
    return {'apps':len(state['apps']),'history':len(state['history']),'verified':True}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('action',choices=['backup','verify','restore-empty-test']);p.add_argument('--config');p.add_argument('--file');p.add_argument('--identity');p.add_argument('--certificate');a=p.parse_args()
    try:
        if a.action=='backup':backup(load_config(a.config));print('Encrypted workspace TEST backup created')
        else:
            data=decrypt(a.file,a.identity,a.certificate)
            if a.action=='verify':print(json.dumps({'verified':True,'apps':len(data['state']['apps']),'history':len(data['state']['history'])}))
            elif input('Restore to a DIFFERENT EMPTY synthetic project? Type RESTORE TEST: ')=='RESTORE TEST':print(json.dumps(restore(load_config(a.config),data)))
    except Exception as e:print('Workspace backup operation failed: '+type(e).__name__,file=sys.stderr);sys.exit(1)
