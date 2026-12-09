#!/usr/bin/env python3
"""Experimental local PaddleOCR-VL adapter. Disconnect networking before use.
No server, API key, remote endpoint, or direct Sample Tally record changes.
"""
import argparse
import contextlib
import json
import os
from pathlib import Path
import sys
import tempfile


def local_path(value, directory=False):
    path = Path(value).expanduser().resolve(strict=True)
    if not (path.is_dir() if directory else path.is_file()):
        raise ValueError('Expected an existing local model directory or image.')
    return path


def run_local(image, layout, recognition, *, offline_confirmed=False, pipeline_factory=None):
    if not offline_confirmed:
        raise ValueError('Disconnect all networking and explicitly confirm offline operation.')
    image, layout, recognition = local_path(image), local_path(layout, True), local_path(recognition, True)
    if image.suffix.lower() not in {'.png','.jpg','.jpeg','.webp'} or not 0 < image.stat().st_size <= 15_000_000:
        raise ValueError('Expected one local image up to 15 MB.')
    # These switches are supplemental. Physical/OS network isolation is required;
    # environment variables alone cannot enforce offline behavior in native libraries.
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1', PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK='True', DO_NOT_TRACK='1')
    with open(os.devnull,'w') as quiet, contextlib.redirect_stdout(quiet), contextlib.redirect_stderr(quiet):
        if pipeline_factory is None:
            from paddleocr import PaddleOCRVL
            pipeline_factory = PaddleOCRVL
        pipeline = pipeline_factory(device='cpu', layout_detection_model_dir=str(layout), vl_rec_model_dir=str(recognition), use_doc_orientation_classify=False, use_doc_unwarping=False, use_layout_detection=True)
        with tempfile.TemporaryDirectory(prefix='lc-paddle-result-') as temp:
            path = Path(temp)/'page.json'
            results = iter(pipeline.predict(str(image)))
            result = next(results, None)
            if result is None or next(results,None) is not None:
                raise ValueError('Expected exactly one page result.')
            result.save_to_json(save_path=str(path))
            if not path.is_file() or not 0 < path.stat().st_size <= 2_000_000:
                raise ValueError('Missing or oversized Paddle result.')
            doc = json.loads(path.read_text(encoding='utf-8'))
            if not isinstance(doc,dict): raise ValueError('Invalid local result.')
            page = doc.get('res',doc)
            blocks = page.get('parsing_res_list') if isinstance(page,dict) else None
            if not isinstance(blocks,list) or len(blocks)>2000: raise ValueError('Unsupported local result.')
            # Only retain block labels and content, not source paths or model metadata.
            cleaned = [{'block_label':b['block_label'],'block_content':b['block_content']} for b in blocks if isinstance(b,dict) and b.get('block_label') in {'table','text'} and isinstance(b.get('block_content'),str)]
            return {'parsing_res_list':cleaned}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--image',required=True);p.add_argument('--layout-model',required=True);p.add_argument('--recognition-model',required=True);p.add_argument('--output',required=True,type=Path)
    p.add_argument('--offline-confirmed',action='store_true',help='Confirm all networking is disconnected at the OS level.')
    a=p.parse_args()
    if a.output.exists(): p.error('Output must be a new file.')
    result=run_local(a.image,a.layout_model,a.recognition_model,offline_confirmed=a.offline_confirmed)
    payload=json.dumps(result,ensure_ascii=False).encode('utf-8')
    if len(payload)>2_000_000: raise ValueError('Output exceeds importer limit.')
    fd=os.open(a.output,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    with os.fdopen(fd,'wb') as f:f.write(payload)
    print('Local result saved. Import JSON into Sample Tally and verify every row.')

if __name__=='__main__':
    try:main()
    except Exception:
        print('Local Paddle recognition failed. Check disconnected networking, runtime, model directories, device support and input.',file=sys.stderr)
        sys.exit(1)
