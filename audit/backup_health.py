"""Read-only scheduled backup health report. Counts encrypted files; does not decrypt or establish restorability."""
import argparse,json,os,stat,time
from tally_maintenance import private_backup_directory

def health(directory,max_hours=30,now=None,scope="tally"):
    if type(max_hours) is not int or not 1<=max_hours<=720:raise ValueError('Explicit max hours (1–720) required')
    if scope not in ("tally","workspace"):raise ValueError("Invalid backup scope")
    directory=private_backup_directory(directory);now=time.time() if now is None else now
    valid=[];unsafe=0
    for p in directory.iterdir():
        if not p.name.startswith(scope+'-') or p.suffix not in ('.cms','.age'):continue
        if p.is_symlink() or not p.is_file():unsafe+=1;continue
        s=p.stat()
        if s.st_uid!=os.getuid() or stat.S_IMODE(s.st_mode)&0o077 or not 0<s.st_size<=13_000_000 or s.st_mtime>now+60:unsafe+=1;continue
        valid.append(s.st_mtime)
    age=round(max(0,now-max(valid))/3600,2) if valid else None
    return {'encryptedFileCount':len(valid),'unsafeFiles':unsafe,'latestAgeHours':age,'fresh':bool(valid and age<=max_hours and not unsafe),'restoreVerified':False}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--directory',required=True);p.add_argument('--max-hours',type=int,default=30);p.add_argument('--scope',choices=['tally','workspace'],default='tally');a=p.parse_args()
    try:
        r=health(a.directory,a.max_hours,scope=a.scope);print(json.dumps(r));raise SystemExit(0 if r['fresh'] else 1)
    except Exception as e:raise SystemExit('Backup health check failed: '+type(e).__name__)
