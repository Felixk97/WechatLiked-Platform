#!/usr/bin/env python3
"""Actual local CLI OCR on fictional data; no model inference or patient files."""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import subprocess,csv,json,tempfile
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
 im=Image.new('RGB',(1600,600),'white');d=ImageDraw.Draw(im);f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',36)
 for i,row in enumerate([['Blood','Urine','Full Name','LCE Number','Barcode No'],['7/10/2026','7/10/2026','Sample Alpha','LCE123','000123'],['7/10/2026','7/10/2026','Sample Beta','LCE124','000124']]):
  for x,t in zip([40,260,540,1040,1320],row):d.text((x,90+110*i),t,font=f,fill='black')
 path=Path(tmp)/'fiction.png';im.save(path);tsv=subprocess.run(['tesseract',str(path),'stdout','--psm','11','tsv'],capture_output=True,text=True,check=True).stdout;words=[]
 for r in csv.DictReader(tsv.splitlines(),delimiter='\t'):
  if r['level']!='5':continue
  x,y,w,h=[int(r[k]) for k in ['left','top','width','height']];words.append({'text':r['text'],'confidence':float(r['conf']),'bbox':{'x0':x,'y0':y,'x1':x+w,'y1':y+h}})
 res=subprocess.run(['node','--input-type=module','-e',"import {suggestFieldRegion} from './public/sample-tally/field-region.mjs';let s='';for await(const c of process.stdin)s+=c;console.log(JSON.stringify(suggestFieldRegion(JSON.parse(s),1600,600)))"],cwd=root,input=json.dumps(words),text=True,capture_output=True,check=True)
 crop=json.loads(res.stdout);assert crop and 5<=crop['left']<=30 and crop['right']==crop['top']==crop['bottom']==0,crop
 print('PASS: actual offline Tesseract CLI + field-region detector on fictional image:',crop)
