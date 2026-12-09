#!/usr/bin/env python3
"""Real local Tesseract CLI + production draft parser on fictional printed fixtures only."""
import json, tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
from namelist_vision_benchmark import ocr, score
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',36)
reference=[{'name':'Sample Alpha','barcode':'000123'},{'name':'Sample Beta','barcode':'000124'},{'name':'Sample Gamma','barcode':'000125'}]
report=[]
with tempfile.TemporaryDirectory() as tmp:
 for case,head,offset in [('two_columns',['Name','Barcode'],[50,850]),('screening_columns',['Blood','Name','LCE','Barcode'],[40,360,880,1250]),('mild_blur',['Name','Barcode'],[50,850]),('low_contrast',['Name','Barcode'],[50,850]),('small_skew',['Name','Barcode'],[50,850])]:
  image=Image.new('RGB',(1700,500),'white');d=ImageDraw.Draw(image)
  rows=[head]+[[r['name'],r['barcode']] if len(head)==2 else ['Yes',r['name'],'LCE'+str(i+1),r['barcode']] for i,r in enumerate(reference)]
  for i,row in enumerate(rows):
   for x,text in zip(offset,row):d.text((x,40+95*i),text,font=font,fill='black')
  if case=='mild_blur':image=image.filter(ImageFilter.GaussianBlur(1.5))
  if case=='low_contrast':image=ImageEnhance.Contrast(image).enhance(0.40)
  if case=='small_skew':image=image.rotate(3,expand=True,fillcolor='white')
  path=Path(tmp)/'fixture.png';image.save(path)
  candidate,details=ocr(path);report.append({'fixture':case,**score(candidate,reference),**details})
print(json.dumps({'engine':'Tesseract CLI + browser draft parser', 'synthetic_printed_only':True,'cases':report},indent=2))
