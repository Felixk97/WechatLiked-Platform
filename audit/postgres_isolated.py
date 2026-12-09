"""Execute all migration/verification pairs and concurrent CAS on a disposable local Docker PostgreSQL.
No host ports, no user credentials, no existing database connection, no production data.
"""
import concurrent.futures, json, os, pathlib, re, secrets, shutil, subprocess, time, uuid
ROOT=pathlib.Path(__file__).resolve().parents[1]

def main():
    if not shutil.which('docker'):raise SystemExit('Docker unavailable; isolated SQL verification blocked')
    name='lifecare-test-'+uuid.uuid4().hex[:12]
    env=dict(os.environ,POSTGRES_PASSWORD=secrets.token_urlsafe(32))
    def docker(*args,sql=None,timeout=120):
        return subprocess.run(['docker',*args],input=sql,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env,check=True,timeout=timeout).stdout.strip()
    def psql(sql):
        return docker('exec','-i',name,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres',sql=sql)
    try:
        docker('run','--rm','-d','--name',name,'--network','none','-e','POSTGRES_PASSWORD','postgres:16',timeout=600)
        for _ in range(60):
            try:
                if psql('select 1;')=='1':break
            except subprocess.CalledProcessError:pass
            time.sleep(1)
        else:raise RuntimeError('PostgreSQL not ready')
        psql('create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;')
        scripts=sorted((ROOT/'supabase').glob('*.sql'))
        if [p.name[:3] for p in scripts]!=[f'{i:03}' for i in range(1,19)]:raise RuntimeError('SQL sequence changed; review runner')
        for path in scripts:
            psql(path.read_text());print('PASS:',path.name,flush=True)
        psql('''do $$ declare fixture jsonb; v uuid; begin
        select jsonb_build_object('users','[]'::jsonb,'operations','[]'::jsonb,'events',jsonb_agg(jsonb_build_array(e,jsonb_build_object('id',e,'owner','master','state',jsonb_build_object('v',gen_random_uuid(),'generation',gen_random_uuid(),'people',(select jsonb_agg(jsonb_build_object('id','p'||i,'name','Synthetic','barcode',lpad(i::text,8,'0')) order by i) from generate_series(1,10000) i),'got','{}'::jsonb,'ops','{}'::jsonb,'events','[]'::jsonb,'audit','[]'::jsonb,'label','Synthetic','note','','archived',false,'archivedAt',null))))) into fixture from unnest(array['dummy-a','dummy-b']) x(e);
        select version into v from lifecare_private.tally_snapshot where singleton;
        if not public.lifecare_tally_commit_v46(v,fixture) then raise exception 'fixture rejected'; end if;
        select version into v from lifecare_private.tally_snapshot where singleton;
        if not lifecare_private.tally_rel_activate(v) then raise exception 'activation rejected'; end if;
        end $$;''')
        def state(event):
            return json.loads(psql(f"select public.lifecare_tally_event_read_v52('{event}',repeat('a',64));"))
        def commit(event,s,barcode):
            # Values are exclusively generated synthetic constants and validated UUIDs.
            version=str(uuid.UUID(s['version']));ev=str(uuid.UUID(s['eventVersion']))
            if not re.fullmatch(r'dummy-[ab]',event) or not re.fullmatch(r'\d{8}',barcode):raise ValueError('invalid fixture')
            return psql(f"set role service_role; select public.lifecare_tally_event_commit_v52('{event}','{version}'::uuid,'{ev}',jsonb_set(jsonb_set(public.lifecare_tally_event_read_v52('{event}',repeat('a',64))->'state'->'events'->0->1,'{{state,v}}',to_jsonb(gen_random_uuid())),'{{state,got,b:{barcode}}}','{{\"t\":123,\"d\":\"synthetic\"}}'::jsonb));")
        a,b=state('dummy-a'),state('dummy-b')
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            jobs=[pool.submit(commit,'dummy-a',a,'00000001') for _ in range(2)]+[pool.submit(commit,'dummy-b',b,'00000001') for _ in range(2)]
            outcomes=[j.result() for j in jobs]
        if sorted(outcomes)!=['f','f','t','t']:raise RuntimeError('Concurrent CAS outcomes incorrect')
        if psql('select count(*) from lifecare_private.tally_rel_people;')!='20000':raise RuntimeError('Participant count changed')
        if psql('select count(*) from lifecare_private.tally_rel_receipts;')!='2':raise RuntimeError('Receipt count incorrect')
        print('PASS: 20,000 synthetic participant rows; simultaneous competing event CAS; two unique receipts.')
        # Exercise a full logical backup and restore into a separate disposable
        # database inside the same isolated container. Never connect to Supabase.
        dump=docker('exec',name,'pg_dump','-U','postgres','-d','postgres','--no-owner',timeout=120)
        if not dump:raise RuntimeError('Empty backup')
        docker('exec',name,'createdb','-U','postgres','lifecare_restore_test')
        docker('exec','-i',name,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','lifecare_restore_test',sql=dump,timeout=120)
        def restored(sql):
            return docker('exec','-i',name,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','lifecare_restore_test',sql=sql)
        for table,expected in [('tally_rel_people',20000),('tally_rel_receipts',2)]:
            q=f"select count(*)||':'||md5(string_agg(to_jsonb(t)::text,',' order by to_jsonb(t)::text)) from lifecare_private.{table} t;"
            before=psql(q);after=restored(q)
            if before!=after or not after.startswith(str(expected)+':'):raise RuntimeError('Restore data mismatch: '+table)
        permission="select has_function_privilege('anon','public.lifecare_tally_event_read_v52(text,text)','EXECUTE'),has_function_privilege('service_role','public.lifecare_tally_event_read_v52(text,text)','EXECUTE');"
        if restored(permission)!='f|t' or restored(permission)!=psql(permission):raise RuntimeError('Restore privilege mismatch')
        print('PASS: isolated PostgreSQL backup restored 20,000 participant rows and two receipts, with exact row fingerprints and RPC privileges.',flush=True)

    except subprocess.CalledProcessError as exc:
        print('Isolated database command failed:',exc.stderr[-2000:] if exc.stderr else 'no details')
        raise SystemExit(1)
    finally:
        subprocess.run(['docker','rm','-f',name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=30,check=False)
if __name__=='__main__':main()
