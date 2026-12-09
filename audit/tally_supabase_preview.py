"""Prompt locally for the server-only Supabase key. Never paste it into chat."""
import getpass, os, subprocess, pathlib
if input('New dedicated EMPTY Supabase test project, dummy records only? Type yes: ').strip() != 'yes': raise SystemExit('Cancelled')
mode=input('Storage mode (snapshot/relational): ').strip() or 'snapshot'
if mode not in ('snapshot','relational'):raise SystemExit('Invalid mode')
url=input('Supabase project URL: ').strip(); key=getpass.getpass('Server secret key (hidden): ').strip()
env=dict(os.environ,TALLY_SUPABASE_URL=url,TALLY_SUPABASE_SECRET=key,LC_CONFIRM_DUMMY='yes',LC_TEST_STORAGE_MODE=mode)
raise SystemExit(subprocess.call(['node','audit/tally_supabase_preview.mjs'],env=env,cwd=pathlib.Path(__file__).resolve().parents[1]))
