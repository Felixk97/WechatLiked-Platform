"""Read-only local deployment config check. Never prints credentials or contacts services."""
import json,os,re,sys,urllib.parse

def check(env):
    issues=[]
    def need(condition,label):
        if not condition:issues.append(label)
    def on(key):return env.get(key)=='true'
    flags=['ADMIN_WORKSPACE_SQL','ADMIN_WORKSPACE_BOOTSTRAP','ADMIN_ATOMIC_RATE_LIMIT','PLATFORM_DIAGNOSTICS_SQL','PLATFORM_ALERT_EMAIL','PLATFORM_ALERT_HISTORY','TALLY_DATABASE_PREVIEW','TALLY_EVENT_TRANSACTIONS','TALLY_REQUIRE_MFA']
    for k in flags:need(env.get(k,'false') in ('true','false',''),k+' must be true or false')
    need(len(env.get('ADMIN_PASSWORD',''))>=8,'ADMIN_PASSWORD requires at least 8 characters')
    if any(on(k) for k in ['ADMIN_WORKSPACE_SQL','ADMIN_ATOMIC_RATE_LIMIT','PLATFORM_DIAGNOSTICS_SQL','TALLY_DATABASE_PREVIEW']):
        need(bool(re.fullmatch(r'https://[a-z0-9-]+\.supabase\.co/?',env.get('TALLY_SUPABASE_URL',''))),'Hosted Supabase project URL required')
        secret=env.get('TALLY_SUPABASE_SECRET','');need(secret.startswith('sb_secret_') or secret.count('.')==2,'Server-only Supabase secret required')
    need(not on('ADMIN_WORKSPACE_BOOTSTRAP') or on('ADMIN_WORKSPACE_SQL'),'Workspace bootstrap requires SQL mode')
    mode=env.get('TALLY_STORAGE_MODE','snapshot');need(mode in ('snapshot','relational'),'Invalid tally storage mode')
    need(not on('TALLY_EVENT_TRANSACTIONS') or (mode=='relational' and on('TALLY_DATABASE_PREVIEW')),'Event transactions require relational preview')
    need(not on('TALLY_REQUIRE_MFA') or on('TALLY_DATABASE_PREVIEW'),'MFA requires tally preview')
    if on('TALLY_DATABASE_PREVIEW'):
        need(bool(re.fullmatch(r'[a-f0-9]{64}',env.get('TALLY_ADMIN_CODE',''))),'Tally admin code requires 64 hex characters')
        origin=env.get('TALLY_ALLOWED_ORIGIN','')
        try:u=urllib.parse.urlsplit(origin);valid=u.scheme=='https' and bool(u.hostname) and not (u.path or u.query or u.fragment or u.username or u.password)
        except ValueError:valid=False
        need(valid,'Tally allowed origin must be an exact HTTPS origin')
    if on('TALLY_REQUIRE_MFA'):
        need(env.get('TALLY_AUTH_PUBLISHABLE_KEY','').startswith('sb_publishable_'),'MFA publishable key required')
        try:bindings=json.loads(env.get('TALLY_AUTH_BINDINGS',''));valid=isinstance(bindings,dict) and bool(bindings) and all(re.fullmatch(r'[a-f0-9]{64}',k) and isinstance(v,str) and re.fullmatch(r'[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}',v) for k,v in bindings.items())
        except ValueError:valid=False
        need(valid,'MFA bindings JSON required')
    if on('PLATFORM_ALERT_EMAIL'):
        need(on('PLATFORM_DIAGNOSTICS_SQL'),'Email alerts require SQL diagnostics')
        for key in ('PLATFORM_ALERT_FROM','PLATFORM_ALERT_TO'):
            value=env.get(key,'');need(len(value)<=254 and bool(re.fullmatch(r"[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,63}",value)),key+' requires one plain email address')
        need(bool(re.fullmatch(r're_[A-Za-z0-9_-]+',env.get('RESEND_API_KEY',''))),'Email provider key required')
    if on('PLATFORM_ALERT_HISTORY'):
        need(on('PLATFORM_ALERT_EMAIL') and on('PLATFORM_DIAGNOSTICS_SQL'),'Alert history requires enabled email alerts and SQL diagnostics')
        need(bool(re.fullmatch(r're_[A-Za-z0-9_-]+',env.get('RESEND_READ_API_KEY',''))),'Alert history requires a provider read key')
    return {'configurationValid':not issues,'issues':issues,'liveVerification':False,'productionApproved':False,'workspaceBootstrapEnabled':on('ADMIN_WORKSPACE_BOOTSTRAP')}
if __name__=='__main__':
    report=check(os.environ);print(json.dumps(report,indent=2));sys.exit(0 if report['configurationValid'] else 1)
