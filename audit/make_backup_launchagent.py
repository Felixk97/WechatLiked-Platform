"""Generate (do not install) a macOS daily TEST backup LaunchAgent. Secrets stay in config."""
import argparse,pathlib,plistlib,sys

def make(config, hour=2, minute=0, executable=sys.executable, scope="tally"):
    config=pathlib.Path(config)
    if not config.is_absolute() or not pathlib.Path(executable).is_absolute() or not 0<=hour<24 or not 0<=minute<60:raise ValueError('Use absolute paths and valid local time')
    if scope not in ('tally','workspace'):raise ValueError('Invalid backup scope')
    script=pathlib.Path(__file__).resolve().with_name('tally_maintenance.py' if scope=='tally' else 'workspace_backup.py')
    args=[executable,str(script),'--config',str(config),'--action','backup'] if scope=='tally' else [executable,str(script),'backup','--config',str(config)]
    return {'Label':'com.lifecare.'+scope+'-test-backup','ProgramArguments':args,'StartCalendarInterval':{'Hour':hour,'Minute':minute},'ProcessType':'Background','RunAtLoad':False,'EnvironmentVariables':{'PATH':'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'}}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--config',required=True);p.add_argument('--output',required=True);p.add_argument('--hour',type=int,default=2);p.add_argument('--minute',type=int,default=0);p.add_argument('--scope',choices=['tally','workspace'],default='tally');a=p.parse_args()
    with open(a.output,'xb') as f:plistlib.dump(make(a.config,a.hour,a.minute,scope=a.scope),f)
    print('LaunchAgent generated, NOT installed. Review before loading.')
