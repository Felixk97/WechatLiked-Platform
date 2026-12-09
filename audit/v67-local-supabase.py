"""Boot and destroy a fresh Supabase CLI stack, using no project credentials."""
import os,pathlib,re,subprocess,sys,tempfile,json
source=pathlib.Path(sys.argv[1]).resolve()
report=pathlib.Path(sys.argv[2]).resolve()
runner=pathlib.Path(__file__).with_name('v67-local-supabase.mjs')
env={k:v for k,v in os.environ.items() if not k.startswith(('SUPABASE_','TALLY_','PG','DATABASE_URL'))}
env['SUPABASE_TELEMETRY_DISABLED']='true'
env['SUPABASE_YES']='true'
project='lc-ci-'+os.environ.get('GITHUB_RUN_ID','local')+'-'+os.environ.get('GITHUB_RUN_ATTEMPT','1')
if not re.fullmatch(r'lc-ci-[a-z0-9-]+',project):raise RuntimeError('Invalid synthetic project identifier')
def command(args,cwd,timeout=900,stdin=None):
    result=subprocess.run(args,cwd=cwd,env=env,input=stdin,text=True,capture_output=True,timeout=timeout)
    if result.returncode:raise RuntimeError(args[0]+' '+args[1]+': exit '+str(result.returncode)+' (private service output suppressed)')
    return result.stdout
with tempfile.TemporaryDirectory(prefix='lc-supabase-') as d:
    root=pathlib.Path(d)
    try:
        print('Supabase CLI version: '+command(['supabase','--version'],root).strip(),flush=True)
        command(['supabase','init'],root)
        p=root/'supabase/config.toml'
        if not p.is_file() and (root/'supabase/config.jsonc').is_file():
            command(['supabase','config','convert','--help'],root)
            command(['supabase','config','convert','--to','toml'],root)
        if not p.is_file():raise RuntimeError('Local config conversion failed')
        s=p.read_text()
        s,n=re.subn(r'(?m)^project_id\s*=\s*"[^"]*"',f'project_id = "{project}"',s)
        if n==0:s=f'project_id = "{project}"\n'+s
        elif n!=1:raise RuntimeError('Unexpected local config')
        def enable(section,key,value):
            global s
            pattern=r'(?ms)(^\['+re.escape(section)+r'\]\s*\n)(.*?)(?=^\[|\Z)'
            m=re.search(pattern,s)
            if not m:
                s+='\n['+section+']\n'+key+' = '+value+'\n';return
            body=m.group(2)
            body,n=re.subn(r'(?m)^'+re.escape(key)+r'\s*=.*$',key+' = '+value,body)
            if not n:body+=key+' = '+value+'\n'
            s=s[:m.start(2)]+body+s[m.end(2):]
        enable('auth.mfa.totp','enroll_enabled','true');enable('auth.mfa.totp','verify_enabled','true')
        import tomllib
        parsed=tomllib.loads(s)
        if parsed.get('project_id')!=project or parsed.get('remotes'):raise RuntimeError('Unexpected test project config')
        if not parsed['auth']['mfa']['totp']['enroll_enabled'] or not parsed['auth']['mfa']['totp']['verify_enabled']:raise RuntimeError('TOTP config not enabled')
        p.write_text(s)
        env['SUPABASE_PROJECT_ID']=project
        if (root/'supabase/.temp/project-ref').exists():raise RuntimeError('Refusing linked project')
        print('Starting disposable Supabase services (no hosted connection)',flush=True)
        command(['supabase','start','--help'],root)
        command(['supabase','start'],root,1500)
        status=command(['supabase','status','-o','json'],root,120)
        # Never publish CLI status; it contains local test keys.
        data=json.loads(status)
        from urllib.parse import urlparse
        url=urlparse(data.get('API_URL',data.get('api_url','')))
        if url.scheme!='http' or url.hostname!='127.0.0.1' or url.port!=54321:raise RuntimeError('Expected local API')
        keyfile=root/'local-status.json';keyfile.write_text(status);keyfile.chmod(0o600)
        db='supabase_db_'+project
        command(['docker','inspect',db],root)
        def sql(text):
            return command(['docker','exec','-i',db,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],root,120,text).strip()
        scripts=sorted((source/'supabase').glob('*.sql'))
        if [p.name[:3] for p in scripts]!=[f'{i:03}' for i in range(1,19)]:raise RuntimeError('Unexpected migration sequence')
        for f in scripts:
            print('Testing '+f.name,flush=True)
            sql(f.read_text());print('PASS: '+f.name,flush=True)
        if sql("select lifecare_private.tally_rel_activate((select version from lifecare_private.tally_snapshot where singleton));")!='t':raise RuntimeError('Local relational activation failed')
        sql("notify pgrst, 'reload schema';")
        import time
        time.sleep(3)
        result=subprocess.run(['node',str(runner),str(source),str(keyfile),str(report)],env=env,cwd=source,timeout=420)
        if result.returncode:raise RuntimeError('Local integration checks failed')
    except Exception as e:
        if not report.exists():report.write_text(json.dumps({'completed':False,'setupError':str(e)[:240],'productionApproved':False},indent=2))
        raise
    finally:
        # Runner is ephemeral; explicitly stop only the test project we initialized.
        try:command(['supabase','stop','--no-backup'],root,120)
        except Exception:print('Local stack cleanup command unsuccessful; ephemeral runner will be discarded.',flush=True)
