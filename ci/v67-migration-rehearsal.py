"""Rehearse a populated V46 upgrade on disposable PostgreSQL 17. No hosted keys/data."""
import json, pathlib, secrets, subprocess, sys, time, uuid, os
root=pathlib.Path(sys.argv[1]).resolve()
output=pathlib.Path(sys.argv[2]).resolve()
name='lc-migration-'+uuid.uuid4().hex[:12]
env=dict(os.environ,POSTGRES_PASSWORD=secrets.token_urlsafe(32))
report={'scope':'Synthetic populated V46 database, PostgreSQL 17, no hosted connection','checks':{},'productionApproved':False}
def save():output.write_text(json.dumps(report,indent=2)+'\n')
def docker(*args,sql=None,timeout=120):
    r=subprocess.run(['docker',*args],input=sql,text=True,capture_output=True,env=env,timeout=timeout)
    if r.returncode:raise RuntimeError('Disposable Docker command failed: '+r.stderr[-1600:])
    return r.stdout.strip()
def psql(q,db='postgres'):
    return docker('exec','-i',name,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d',db,sql=q)
def check(label,condition):
    if not condition:
        report['checks'][label]='FAIL';save();raise RuntimeError(label)
    report['checks'][label]='PASS';save();print(label+': PASS',flush=True)
scripts=sorted((root/'supabase').glob('*.sql'))
try:
    if [p.name[:3] for p in scripts]!=[f'{i:03}' for i in range(1,19)]:raise RuntimeError('Unexpected migration files')
    docker('run','--rm','-d','--name',name,'--network','none','-e','POSTGRES_PASSWORD','postgres:17',timeout=600)
    for _ in range(90):
        try:
            if psql('select 1;')=='1':break
        except RuntimeError:pass
        time.sleep(1)
    else:raise RuntimeError('PostgreSQL unavailable')
    psql('create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;')
    psql(scripts[0].read_text())
    fixture=psql("""select jsonb_build_object(
    'users',(select jsonb_agg(jsonb_build_array(repeat(chr(96+i),64),jsonb_build_object('synthetic',i,'role',case when i<=2 then 'pic' else 'staff' end)) order by i) from generate_series(1,4)i),
    'operations',jsonb_build_array(jsonb_build_array('op-a',jsonb_build_object('synthetic',true)),jsonb_build_array('op-b',jsonb_build_object('synthetic',true))),
    'events',(select jsonb_agg(jsonb_build_array(e,jsonb_build_object('id',e,'owner','master','state',jsonb_build_object(
    'v',gen_random_uuid(),'generation',gen_random_uuid(),'people',jsonb_build_array(jsonb_build_object('id','p-'||e,'name','Synthetic','barcode','0001')),
    'got',case when e='synthetic-a' then '{"b:0001":{"t":123,"d":"synthetic"}}'::jsonb else '{}'::jsonb end,
    'ops','{}'::jsonb,'events','[]'::jsonb,'audit','[]'::jsonb,'label','Synthetic','note','','archived',e='synthetic-b','archivedAt',null))) order by e) from unnest(array['synthetic-a','synthetic-b']) x(e)))""")
    psql("select public.lifecare_tally_commit_v46((select version from lifecare_private.tally_snapshot where singleton), $fixture$"+fixture+"$fixture$::jsonb);")
    snapshot=psql("select to_jsonb(s)::text from lifecare_private.tally_snapshot s where singleton;")
    version=json.loads(snapshot)['version']
    check('seeded_v46_counts',psql("select jsonb_array_length(state->'events')||':'||jsonb_array_length(state->'users')||':'||jsonb_array_length(state->'operations') from lifecare_private.tally_snapshot where singleton;")=='2:4:2')
    dump=docker('exec',name,'pg_dump','-U','postgres','-d','postgres','--no-owner')
    check('legacy_backup_created',bool(dump))
    # Only install migrations, not the empty-database verification scripts.
    for p in scripts[2::2]:
        psql(p.read_text());print('Installed '+p.name,flush=True)
    check('additive_install_preserved_snapshot',psql("select to_jsonb(s)::text from lifecare_private.tally_snapshot s where singleton;")==snapshot)
    check('legacy_reads_still_available',psql("select public.lifecare_tally_read_v46() is not null;")=='t')
    check('relational_inactive',psql("select active from lifecare_private.tally_rel_control where singleton;")=='f')
    # Re-run additive scripts to check idempotence before activation.
    for p in scripts[2::2]:psql(p.read_text())
    check('repeat_install_preserved_snapshot',psql("select to_jsonb(s)::text from lifecare_private.tally_snapshot s where singleton;")==snapshot)
    check('stale_activation_rejected',psql("select lifecare_private.tally_rel_activate(gen_random_uuid());")=='f')
    # Explicit rollback rehearsal: no changes may survive.
    psql("begin; select lifecare_private.tally_rel_activate('"+version+"'::uuid); rollback;")
    check('rollback_preserved_legacy_state',psql("select to_jsonb(s)::text from lifecare_private.tally_snapshot s where singleton;")==snapshot and psql("select active from lifecare_private.tally_rel_control where singleton;")=='f' and psql("select count(*) from lifecare_private.tally_rel_people;")=='0')
    check('activation',psql("select lifecare_private.tally_rel_activate('"+version+"'::uuid);")=='t')
    check('exact_roundtrip',psql("select lifecare_private.tally_rel_state()=(select state from lifecare_private.tally_snapshot where singleton);")=='t')
    check('record_counts',psql("select (select count(*) from lifecare_private.tally_rel_events)||':'||(select count(*) from lifecare_private.tally_rel_people)||':'||(select count(*) from lifecare_private.tally_rel_receipts)||':'||(select count(*) from lifecare_private.tally_rel_users)||':'||(select count(*) from lifecare_private.tally_rel_operations);")=='2:2:1:4:2')
    check('old_api_closed',psql("select public.lifecare_tally_read_v46() is null and not public.lifecare_tally_commit_v46('"+version+"'::uuid,(select state from lifecare_private.tally_snapshot where singleton));")=='t')
    check('private_permissions',psql("""select not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='lifecare_private' and c.relkind='r' and (not c.relrowsecurity or has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('authenticated',c.oid,'SELECT'))) and not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'lifecare_%' and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE')));""")=='t')
    check('legacy_snapshot_retained',psql("select to_jsonb(s)::text from lifecare_private.tally_snapshot s where singleton;")==snapshot)
    docker('exec',name,'createdb','-U','postgres','legacy_restore')
    psql(dump,'legacy_restore')
    check('backup_restores_exact_legacy_snapshot',psql("select to_jsonb(s)::text from lifecare_private.tally_snapshot s where singleton;",'legacy_restore')==snapshot)
    check('restored_legacy_rpc',psql("select public.lifecare_tally_read_v46() is not null and not has_function_privilege('anon','public.lifecare_tally_read_v46()','EXECUTE');",'legacy_restore')=='t')
    report['completed']=True;save()
except Exception as e:
    report['completed']=False;report['error']=str(e)[:2000];save();raise
finally:
    subprocess.run(['docker','rm','-f',name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=30,check=False)
