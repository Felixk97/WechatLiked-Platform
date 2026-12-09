"""Noninteractive encrypted TEST backup for an approved OS scheduler.
Only credentials from environment; no plaintext file or automatic deletion.
"""
import datetime, os, pathlib, sys, uuid
from tally_backup import rpc, encode, write_encrypted
from tally_maintenance import private_backup_directory

def scheduled_backup(env, call=rpc, encrypt=write_encrypted, now=None):
    if env.get('TALLY_BACKUP_TEST_ONLY')!='true':raise ValueError('Explicit synthetic test approval required')
    mode=env.get('TALLY_STORAGE_MODE','snapshot')
    if mode not in ('snapshot','relational'):raise ValueError('Invalid mode')
    directory=private_backup_directory(env['TALLY_BACKUP_DIR'])
    stamp=(now or datetime.datetime.now(datetime.timezone.utc)).strftime('%Y%m%dT%H%M%SZ')
    path=directory/f'tally-{stamp}-{uuid.uuid4().hex[:12]}.age'
    snap=call(env['TALLY_SUPABASE_URL'],env['TALLY_SUPABASE_SECRET'],'lifecare_tally_read_'+('v51' if mode=='relational' else 'v46'),{})
    raw=encode(snap)
    encrypt(path,env['TALLY_BACKUP_RECIPIENT'],raw)
    return path

if __name__=='__main__':
    try:scheduled_backup(os.environ);print('Encrypted TEST backup created; verify restore separately.')
    except Exception as e:print('Backup failed: '+type(e).__name__,file=sys.stderr);sys.exit(1)
