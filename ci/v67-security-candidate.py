"""Prepare an isolated dependency candidate. Never replaces the original V67 archive.
Use the exact upgrades indicated by the first npm audit. Never run audit fix --force.
"""
import json, pathlib, subprocess, sys, shutil
root=pathlib.Path.cwd()
p=root/'package.json'
d=json.loads(p.read_text())
assert d['optionalDependencies']['@huggingface/transformers']=='3.8.1'
assert d['dependencies']['exceljs']=='4.4.0'
d['optionalDependencies']['@huggingface/transformers']='4.3.2'
d.setdefault('overrides',{}).setdefault('exceljs',{})['uuid']='11.1.1'
p.write_text(json.dumps(d,indent=2)+'\n')
subprocess.run(['npm','install','--package-lock-only','--ignore-scripts','--no-audit','--no-fund'],check=True,timeout=600)
lock=json.loads((root/'package-lock.json').read_text())['packages']
assert lock['node_modules/@huggingface/transformers']['version']=='4.3.2'
uuid_versions={k:v.get('version') for k,v in lock.items() if k.endswith('/uuid')}
assert uuid_versions and all(v=='11.1.1' for v in uuid_versions.values()),uuid_versions
print('Candidate resolved Transformers 4.3.2, ExcelJS 4.4.0, patched UUID 11.1.1:',uuid_versions,flush=True)
# The distributed ExcelJS browser bundle was built upstream before the override.
# Keep an explicit separate review item; a clean lock audit cannot certify prebuilt assets.
(root/'SECURITY_CANDIDATE.md').write_text(
    '# Dependency security candidate (not production approved)\n\n'
    'Transformers.js 4.3.2 and ExcelJS scoped UUID 11.1.1 override. Exact new npm lockfile included.\n'
    'The npm audit covers the installed dependency graph. ExcelJS ships an upstream prebuilt browser bundle; '
    'the UUID override alone does not rebuild that bundle. Review its embedded UUID code and reachability of the advisory before production approval.\n'
    'All candidate verification must pass; the original V67 archive and prior successful reports remain unchanged.\n')
# Add the runtime fix before creating the reproducible candidate archive.
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from v67_runtime_patch import apply
apply(root)
shutil.make_archive(str(root.parent/'lifecare-v67-security-candidate'),'zip',root)
