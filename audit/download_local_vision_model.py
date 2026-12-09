#!/usr/bin/env python3
"""Download only public SmolVLM2 q4 weights, never a patient image. Python stdlib."""
import argparse
import hashlib
import json
import re
import shutil
import tempfile
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import build_opener, HTTPRedirectHandler, Request

REPO = 'HuggingFaceTB/SmolVLM2-500M-Video-Instruct'
REQUIRED = ('config.json', 'tokenizer.json', 'tokenizer_config.json', 'preprocessor_config.json',
            'onnx/decoder_model_merged_q4.onnx', 'onnx/embed_tokens_q4.onnx', 'onnx/vision_encoder_q4.onnx')
OPTIONAL = ('processor_config.json', 'generation_config.json', 'special_tokens_map.json', 'chat_template.json',
            'chat_template.jinja', 'added_tokens.json', 'vocab.json', 'merges.txt')
MIB = 1024 * 1024

def allowed(url):
    p = urlparse(url)
    return p.scheme == 'https' and not p.username and not p.password and p.port in (None, 443) and (
        p.hostname == 'huggingface.co' or (p.hostname or '').endswith('.huggingface.co') or
        (p.hostname or '').endswith('.hf.co'))

class PublicRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed(newurl):
            raise ValueError('Unexpected download redirect; no file downloaded from that host.')
        return super().redirect_request(req, fp, code, msg, headers, newurl)

OPENER = build_opener(PublicRedirects())

def fetch(url):
    if not allowed(url):
        raise ValueError('Invalid public model host.')
    return OPENER.open(Request(url, headers={'User-Agent': 'LifeCare-local-model-setup/1.0'}), timeout=60)

def plan(metadata):
    revision = metadata.get('sha', '')
    if not isinstance(revision, str) or not re.fullmatch(r'[a-f0-9]{40}', revision):
        raise ValueError('No immutable repository revision returned.')
    available = {x['rfilename'] for x in metadata['siblings'] if isinstance(x.get('rfilename'), str)}
    missing = set(REQUIRED) - available
    if missing:
        raise ValueError('Model layout differs from supported version: ' + ', '.join(sorted(missing)))
    return revision, list(REQUIRED) + [x for x in OPTIONAL if x in available]

def download(target, revision='main'):
    target = Path(target).expanduser().resolve()
    if target.exists():
        raise FileExistsError('Choose a new output folder; existing files are not overwritten.')
    if revision != 'main' and not re.fullmatch(r'[a-f0-9]{40}', revision):
        raise ValueError('Revision must be main or a 40-character commit hash.')
    if not target.parent.is_dir():
        raise ValueError('Output parent folder must already exist.')
    with fetch(f'https://huggingface.co/api/models/{REPO}/revision/{revision}') as response:
        raw = response.read(4*MIB+1)
    if len(raw)>4*MIB: raise ValueError('Metadata too large.')
    sha, paths = plan(json.loads(raw))
    if revision != 'main' and sha != revision: raise ValueError('Revision mismatch.')
    print('Public model revision:', sha, flush=True)
    temp = Path(tempfile.mkdtemp(prefix='.lc-model-', dir=target.parent))
    total = 0; checks = {}
    try:
        for i, path in enumerate(paths, 1):
            print(f'[{i}/{len(paths)}] {path}', flush=True)
            dest = temp/path; dest.parent.mkdir(parents=True, exist_ok=True)
            cap = (600 if path.endswith('.onnx') else 20)*MIB
            size = 0; digest = hashlib.sha256()
            with fetch(f'https://huggingface.co/{REPO}/resolve/{sha}/{path}') as source, dest.open('xb') as out:
                while chunk := source.read(MIB):
                    size += len(chunk); total += len(chunk)
                    if size>cap or total>900*MIB: raise ValueError('Model download exceeds size limit.')
                    digest.update(chunk); out.write(chunk)
            if not size: raise ValueError('Empty model file.')
            if path.endswith('.json'): json.loads(dest.read_text(encoding='utf-8'))
            checks[path] = {'bytes':size,'sha256':digest.hexdigest()}
        (temp/'download-manifest.json').write_text(json.dumps({'repository':REPO,'revision':sha,'files':checks},indent=2)+'\n')
        if target.exists(): raise FileExistsError('Output folder already exists.')
        temp.rename(target)
        print('Model folder ready:',target,flush=True)
    finally:
        if temp.exists(): shutil.rmtree(temp)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output_folder');p.add_argument('--revision',default='main');a=p.parse_args()
    try: download(a.output_folder,a.revision)
    except Exception as e: p.exit(1,f'Model preparation failed: {e}\n')
