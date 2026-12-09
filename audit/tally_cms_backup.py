"""Optional OpenSSL CMS authenticated encryption for authorized synthetic test snapshots.
Use OpenSSL 3.x and a dedicated RSA recipient certificate. Keep private key off backup host.
"""
import os, pathlib, subprocess
from tally_backup import encode, decode

def cms_encrypt(path, certificate, raw, executable='openssl'):
    path=pathlib.Path(path); certificate=pathlib.Path(certificate)
    if not certificate.is_file(): raise ValueError('Recipient certificate required')
    # Write to a private temp file in the target directory, publish atomically without overwriting.
    import tempfile
    fd, tmp=tempfile.mkstemp(prefix='.lc-backup-',dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as out:
            subprocess.run([executable,'cms','-encrypt','-binary','-aes-256-gcm','-outform','DER',str(certificate)],input=raw,stdout=out,stderr=subprocess.PIPE,check=True,timeout=120)
            out.flush();os.fsync(out.fileno())
        os.link(tmp,path)
    finally: pathlib.Path(tmp).unlink(missing_ok=True)
    return path

def cms_verify(path,certificate,identity,executable='openssl'):
    path=pathlib.Path(path)
    if path.stat().st_size>13_000_000:raise ValueError('Backup exceeds pilot capacity')
    raw=subprocess.run([executable,'cms','-decrypt','-binary','-inform','DER','-in',str(path),'-recip',str(certificate),'-inkey',str(identity)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,timeout=120).stdout
    return decode(raw)

if __name__=='__main__':
    import argparse
    from tally_backup import summary,creds,restore_empty_test
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('action',choices=['verify','restore-empty-test']);p.add_argument('file');p.add_argument('--certificate',required=True);p.add_argument('--identity',required=True);p.add_argument('--mode',choices=['snapshot','relational'],default='snapshot');a=p.parse_args()
    try:
        state=cms_verify(a.file,a.certificate,a.identity);summary(state);print('PASS: authenticated decryption and checksum')
        if a.action=='restore-empty-test' and input('Restore to a separate EMPTY synthetic test database? Type RESTORE TEST: ')=='RESTORE TEST':
            u,k=creds();restore_empty_test(u,k,state,mode=a.mode);print('PASS: restore read-back')
    except Exception as e:raise SystemExit('Backup verification failed: '+type(e).__name__)
