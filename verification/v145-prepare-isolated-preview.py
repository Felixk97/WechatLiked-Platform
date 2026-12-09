"""Prepare a separate, build-enabled V145 preview source ZIP. Never deploys or reads credentials."""
import argparse, hashlib, json, stat, tomllib, zipfile
from pathlib import Path, PurePosixPath

SOURCE_SHA = '6fb344cc1c98ac0944fcc8132fa4c78c492a1d8bc0e2f6ccf5f476e0353f7316'
SOURCE_COUNT = 589
SKIP = '  # Verification branch only: skip automatic Netlify builds.\n  ignore = "exit 0"\n'

def require(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def preview_files(source):
    require(source.is_file() and source.stat().st_size <= 10_000_000, 'Source missing or too large')
    require(sha(source.read_bytes()) == SOURCE_SHA, 'Not the verified V145 source ZIP')
    with zipfile.ZipFile(source) as z:
        entries = z.infolist()
        require(len(entries) == SOURCE_COUNT == len(set(z.namelist())), 'Unexpected entries')
        require(sum(e.file_size for e in entries) <= 500_000_000, 'Archive too large')
        for e in entries:
            p = PurePosixPath(e.filename)
            require(not p.is_absolute() and '..' not in p.parts and not e.is_dir() and not stat.S_ISLNK(e.external_attr >> 16), 'Unsafe archive entry')
            require(not any(x in ('.git','node_modules','.netlify') or x.startswith('.env') for x in p.parts), 'Unexpected deployment or credential file')
        require(z.testzip() is None, 'Invalid ZIP')
        files = {n:z.read(n) for n in z.namelist()}
    require(json.loads(files['public/release.json'])['version'] == 145, 'Unexpected release')
    old = files['netlify.toml'].decode('utf-8')
    require(old.count(SKIP) == 1, 'Unexpected skip-build guard')
    new = old.replace(SKIP, '  # Isolated preview source only. Do not merge into the verification branch.\n')
    orig, expected = tomllib.loads(old), tomllib.loads(new)
    require(orig['build'].pop('ignore') == 'exit 0' and orig == expected, 'Unexpected deployment configuration change')
    require(expected['build']['publish'] == 'public' and expected['build']['functions'] == 'netlify/functions', 'Unexpected build layout')
    files['netlify.toml'] = new.encode('utf-8')
    return files

def prepare(source, destination):
    require(source.resolve() != destination.resolve(), 'Never overwrite the verified source')
    require(not destination.exists(), 'Destination already exists')
    files = preview_files(source)
    created = False
    try:
        with destination.open('xb') as output:
            created = True
            with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
                for name, raw in sorted(files.items()):
                    info = zipfile.ZipInfo(name, date_time=(2026,12,9,0,0,0))
                    info.compress_type = zipfile.ZIP_DEFLATED
                    info.external_attr = 0o100644 << 16
                    z.writestr(info, raw)
        with zipfile.ZipFile(destination) as z:
            require(z.testzip() is None and set(z.namelist()) == set(files), 'Preview ZIP verification failed')
            require(all(z.read(n) == data for n,data in files.items()), 'Preview byte comparison failed')
    except Exception:
        if created:
            destination.unlink(missing_ok=True)
        raise
    return {'sourceVersion':145,'sourceSha256':SOURCE_SHA,'previewSha256':sha(destination.read_bytes()),'files':len(files),'changedFiles':['netlify.toml'],'change':'Remove automatic build skip guard in isolated preview copy only','deployed':False,'productionApproved':False}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path);p.add_argument('destination',type=Path)
    a=p.parse_args()
    print(json.dumps(prepare(a.source,a.destination),indent=2))

if __name__=='__main__':main()
