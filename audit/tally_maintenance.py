"""Opt-in synthetic test maintenance: encrypted backup; retention dry run or approved purge.
Never schedule against real screening data before security/retention approval.
"""
import argparse, copy, datetime, json, os, pathlib, stat, sys, uuid
from tally_backup import rpc, encode, validate, write_encrypted
from tally_cms_backup import cms_encrypt

def retention_plan(state, days, holds, now_ms):
    validate(state)
    if type(days) is not int or not 1<=days<=3650:raise ValueError('Explicit retention days required')
    if not isinstance(holds,list) or any(not isinstance(h,str) or not h for h in holds):raise ValueError('Explicit hold event IDs required')
    cutoff=now_ms-days*86400000;eligible=[];unknown=0
    for eid,event in state['events']:
        s=event['state'];archived_at=s.get('archivedAt')
        if s.get('archived') is not True:continue
        if type(archived_at) not in (int,float) or not 0<archived_at<=now_ms:unknown+=1;continue
        if archived_at<cutoff and eid not in holds:eligible.append(eid)
    return eligible,unknown

def purge_state(state,ids):
    ids=set(ids);s=copy.deepcopy(state)
    s['events']=[p for p in s['events'] if p[0] not in ids]
    s['users']=[p for p in s['users'] if p[1].get('event') not in ids]
    s['operations']=[p for p in s['operations'] if p[1].get('event') not in ids]
    return validate(s)

def load_config(path):
    path=pathlib.Path(path)
    if not path.is_absolute() or path.is_symlink() or not path.is_file() or stat.S_IMODE(path.stat().st_mode)&0o077:raise ValueError('Config must be absolute, non-symlink and owner-only (chmod 600)')
    if path.stat().st_uid!=os.getuid():raise ValueError('Config owner mismatch')
    return json.loads(path.read_text())

def private_backup_directory(path):
    directory=pathlib.Path(path)
    if not directory.is_absolute() or directory.is_symlink() or not directory.is_dir() or directory.stat().st_uid!=os.getuid() or stat.S_IMODE(directory.stat().st_mode)&0o077:raise ValueError('Owner-only absolute backup directory (chmod 700) required')
    return directory

def run(cfg,action='backup',call=rpc,age=write_encrypted,cms=cms_encrypt,now=None):
    if cfg.get('testOnly') is not True:raise ValueError('Dedicated synthetic project approval required')
    mode=cfg.get('mode','snapshot');version={'snapshot':'v46','relational':'v51'}[mode]
    if action not in ('backup','retention-dry-run','retention-apply'):raise ValueError('Unsupported action')
    url,key=cfg['url'],cfg['secret'];snap=call(url,key,'lifecare_tally_read_'+version,{})
    raw=encode(snap);now=now or datetime.datetime.now(datetime.timezone.utc)
    ids=[];unknown=0
    if action.startswith('retention'):
        ids,unknown=retention_plan(snap['state'],cfg['retentionDays'],cfg['holdEventIds'],int(now.timestamp()*1000))
        if action=='retention-dry-run' or not ids:return {'eligible':len(ids),'unknownArchiveDate':unknown,'deleted':0}
        if cfg.get('retentionApproved') is not True or cfg.get('allowTestDeletion') is not True:raise ValueError('Retention deletion disabled')
    directory=private_backup_directory(cfg['backupDir'])
    prefix='tally-'+now.strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex
    method=cfg.get('encryption','age')
    if method=='age':path=directory/(prefix+'.age');age(path,cfg['recipient'],raw)
    elif method=='cms':path=directory/(prefix+'.cms');cms(path,cfg['certificate'],raw)
    else:raise ValueError('Unsupported encryption')
    if not path.is_file() or path.stat().st_size==0:raise ValueError('Encrypted backup missing; no deletion')
    if action=='retention-apply':
        if call(url,key,'lifecare_tally_commit_'+version,{'expected':snap['version'],'next_state':purge_state(snap['state'],ids)}) is not True:raise ValueError('Database changed; no deletion committed')
    return {'backupCreated':True,'eligible':len(ids),'unknownArchiveDate':unknown,'deleted':len(ids) if action=='retention-apply' else 0}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--config',required=True);p.add_argument('--action',choices=['backup','retention-dry-run','retention-apply'],default='backup');a=p.parse_args()
    try:print(json.dumps(run(load_config(a.config),a.action)))
    except Exception as e:print('Maintenance failed: '+type(e).__name__,file=sys.stderr);sys.exit(1)
