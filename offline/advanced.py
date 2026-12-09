"""Optional desktop-only offline utilities. Run with external network disconnected.
No server, telemetry, or automatic downloads. Requires approved PyMuPDF; OCR also needs Tesseract.
"""
import argparse, getpass, shutil, subprocess, sys
from pathlib import Path


def require_fitz():
    try:
        import fitz
        return fitz
    except ImportError:
        raise SystemExit('PyMuPDF is not installed. Ask IT to prepare approved dependencies before going offline.')


def open_pdf(path, password=None):
    fitz = require_fitz()
    doc = fitz.open(path)
    if not doc.is_pdf:
        doc.close(); raise ValueError('Expected a PDF')
    if doc.needs_pass and not doc.authenticate(password or ''):
        doc.close(); raise ValueError('PDF password is required or incorrect')
    return doc


def protect(source, output, user_password, owner_password, source_password=None):
    if not user_password or not owner_password or user_password == owner_password:
        raise ValueError('Use different nonempty opening and owner passwords')
    fitz = require_fitz()
    with open_pdf(source, source_password) as doc:
        doc.save(output, encryption=fitz.PDF_ENCRYPT_AES_256, user_pw=user_password,
                 owner_pw=owner_password, permissions=fitz.PDF_PERM_ACCESSIBILITY, garbage=4)


def ocr_pdf(source, output, lang='eng', dpi=200, password=None):
    import re
    if not re.fullmatch(r'[A-Za-z0-9_+]{1,40}', lang): raise ValueError('Invalid language')
    engine = shutil.which('tesseract')
    if not engine: raise ValueError('Tesseract must be installed with the language pack before disconnecting.')
    with open_pdf(source, password) as doc:
        if len(doc)>100: raise ValueError('Maximum 100 pages per OCR run')
        with open(output, 'x', encoding='utf-8') as dest:
            for i,page in enumerate(doc):
                if page.rect.width*page.rect.height*(dpi/72)**2>25_000_000: raise ValueError('Page too large; use lower DPI')
                image=page.get_pixmap(dpi=dpi, alpha=False).tobytes('png')
                p=subprocess.run([engine,'stdin','stdout','-l',lang,'--dpi',str(dpi)],input=image,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=180,check=True)
                dest.write(f'\n--- Page {i+1} ---\n'+p.stdout.decode('utf-8',errors='replace'))


def visual_word(source, output, password=None):
    """Page-image DOCX, not editable original text or native tables."""
    from io import BytesIO
    from docx import Document
    from docx.shared import Inches
    docx=Document()
    with open_pdf(source,password) as doc:
        if len(doc)>40: raise ValueError('Maximum 40 pages per visual conversion')
        for i,page in enumerate(doc):
            if page.rect.width*page.rect.height*(150/72)**2>20_000_000: raise ValueError('Page too large')
            if i: docx.add_page_break()
            scale=min(6.0/page.rect.width,8.5/page.rect.height)
            docx.add_picture(BytesIO(page.get_pixmap(dpi=150,alpha=False).tobytes('png')),width=Inches(page.rect.width*scale))
    docx.save(output)


def replace_text(source, output, old, new, password=None):
    """Conservative native PDF replacement: one uniquely matched, horizontal text span.
    Reflows neither surrounding paragraphs nor graphics; rejects oversized replacements.
    Intended for ordinary editing, not certified redaction.
    """
    fitz = require_fitz()
    if not old or not new or old == new or len(old) > 500 or len(new) > 500 or any(not 32 <= ord(c) <= 126 for c in new):
        raise ValueError('Use a distinct, nonempty replacement in printable ASCII (up to 500 characters).')
    if Path(output).exists() or Path(source).resolve() == Path(output).resolve():
        raise ValueError('Choose a new output file.')
    with open_pdf(source, password) as doc:
        matches = []
        for page in doc:
            for block in page.get_text('dict')['blocks']:
                for line in block.get('lines', []):
                    for span in line['spans']:
                        if span['text'] == old and abs(line['dir'][0]-1)<1e-4 and abs(line['dir'][1])<1e-4:
                            matches.append((page.number, span))
        if len(matches) != 1: raise ValueError('Expected one unique, complete, horizontal text span.')
        page_no, span = matches[0]; page=doc[page_no]; rect=fitz.Rect(span['bbox']); size=span['size']
        if fitz.get_text_length(new, fontname='helv', fontsize=size) > rect.width: raise ValueError('Replacement does not fit original area.')
        # Reject overlapping text and images to avoid accidental damage.
        for block in page.get_text('dict')['blocks']:
            if block.get('type') == 1 and fitz.Rect(block['bbox']).intersects(rect): raise ValueError('Overlapping image')
            for line in block.get('lines', []):
                for other in line['spans']:
                    if other['bbox'] != span['bbox'] and fitz.Rect(other['bbox']).intersects(rect): raise ValueError('Overlapping text')
        page.add_redact_annot(rect, fill=False, cross_out=False)
        page.apply_redactions(images=0, graphics=0, text=0)
        c=span['color']; color=((c>>16&255)/255,(c>>8&255)/255,(c&255)/255)
        page.insert_text(span['origin'],new,fontsize=size,fontname='helv',color=color)
        if new not in page.get_text() or old in page.get_text(): raise ValueError('Replacement verification failed.')
        # Preserve source encryption if present; avoid accidentally exporting an unencrypted copy.
        doc.save(output,garbage=4,deflate=True,encryption=fitz.PDF_ENCRYPT_KEEP)


def editable_word(source, output, password=None):
    """Best-effort editable DOCX with detected tables and embedded raster images."""
    from io import BytesIO
    from docx import Document
    from docx.shared import Pt
    from docx.enum.section import WD_SECTION_START, WD_ORIENT
    fitz=require_fitz(); result=Document()
    if Path(output).exists(): raise ValueError('Choose a new output file.')
    with open_pdf(source,password) as pdf:
        if len(pdf)>40: raise ValueError('Maximum 40 pages')
        for i,page in enumerate(pdf):
            section=result.add_section(WD_SECTION_START.NEW_PAGE) if i else result.sections[0]
            w,h=page.rect.width,page.rect.height
            if not (72<=w<=1584 and 72<=h<=1584): raise ValueError('Unsupported page dimensions')
            section.orientation=WD_ORIENT.LANDSCAPE if w>h else WD_ORIENT.PORTRAIT
            section.page_width=Pt(w); section.page_height=Pt(h)
            section.left_margin=section.right_margin=section.top_margin=section.bottom_margin=Pt(36)
            tables=page.find_tables().tables
            events=[(fitz.Rect(t.bbox), 'table',t) for t in tables]
            for block in page.get_text('dict',flags=fitz.TEXTFLAGS_DICT)['blocks']:
                rect=fitz.Rect(block['bbox'])
                if any(fitz.Rect(t.bbox).contains(rect) for t in tables): continue
                events.append((rect,'block',block))
            for rect,kind,item in sorted(events,key=lambda x:(x[0].y0,x[0].x0)):
                if kind=='table':
                    rows=item.extract()
                    if not rows or not rows[0] or len(rows)*len(rows[0])>5000: continue
                    table=result.add_table(rows=len(rows),cols=len(rows[0])); table.style='Table Grid'
                    for ri,row in enumerate(rows):
                        for ci,value in enumerate(row[:len(rows[0])]): table.cell(ri,ci).text=str(value or '')
                elif item.get('type')==1:
                    if item.get('width',0)*item.get('height',0)>16_000_000: raise ValueError('Embedded image exceeds limit')
                    try:
                        pix=fitz.Pixmap(item['image']); data=pix.tobytes('png')
                        result.add_picture(BytesIO(data),width=Pt(max(1,min(w-72,rect.width))))
                    except (RuntimeError,ValueError): result.add_paragraph('[Image could not be reconstructed]')
                else:
                    for line in item.get('lines',[]):
                        # Skip text inside a detected table; native table carries those cells.
                        if any(fitz.Rect(t.bbox).contains(fitz.Rect(line['bbox'])) for t in tables): continue
                        para=result.add_paragraph(); para.paragraph_format.space_after=Pt(0)
                        for span in line.get('spans',[]):
                            run=para.add_run(span['text']);run.font.size=Pt(max(5,min(72,span['size'])));run.bold=bool(span['flags']&16);run.italic=bool(span['flags']&2)
    result.save(output)


def raster_clean(source, output, marks=None, dpi=150, password=None):
    """Rebuild from rendered pixels only; marks are [page(1-based), x0,y0,x1,y1] in normalized visual coordinates.
    This strips original PDF objects, not sensitive information still visibly present on the pages.
    Review every output page. Do not treat this as certified redaction.
    """
    import math
    fitz=require_fitz(); marks=[] if marks is None else marks
    if Path(output).exists() or Path(source).resolve()==Path(output).resolve(): raise ValueError('Choose a new output file.')
    if dpi not in (150,200,300) or not isinstance(marks,list) or len(marks)>1000: raise ValueError('Invalid raster settings')
    with open_pdf(source,password) as src, fitz.open() as dst:
        if not 1<=len(src)<=100: raise ValueError('Maximum 100 pages')
        for mark in marks:
            if not isinstance(mark,list) or len(mark)!=5 or type(mark[0]) is not int or not 1<=mark[0]<=len(src) or any(type(x) not in (int,float) or not math.isfinite(x) for x in mark[1:]) or not (0<=mark[1]<mark[3]<=1 and 0<=mark[2]<mark[4]<=1): raise ValueError('Invalid redaction rectangle')
        total=0
        for i,page in enumerate(src):
            if page.rect.width*page.rect.height*(dpi/72)**2>25_000_000: raise ValueError('Page too large for raster export')
            pix=page.get_pixmap(dpi=dpi,alpha=False,annots=True)
            for n,x0,y0,x1,y1 in marks:
                if n==i+1:
                    pix.clear_with(0,fitz.IRect(math.floor(x0*pix.width)+pix.x,math.floor(y0*pix.height)+pix.y,math.ceil(x1*pix.width)+pix.x,math.ceil(y1*pix.height)+pix.y))
            data=pix.tobytes('png');total+=len(data)
            if total>100_000_000: raise ValueError('Raster output too large; split document')
            out=dst.new_page(width=page.rect.width,height=page.rect.height);out.insert_image(out.rect,stream=data)
        dst.set_metadata({});dst.save(output,garbage=4,deflate=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation',choices=['protect','ocr','visual-word','editable-word','replace-text','raster-clean'])
    parser.add_argument('source',type=Path);parser.add_argument('output',type=Path)
    parser.add_argument('--source-password',action='store_true',help='Prompt for input PDF password')
    parser.add_argument('--marks',type=Path,help='Optional local JSON list of normalized redaction rectangles for raster-clean')
    parser.add_argument('--lang',default='eng');parser.add_argument('--dpi',type=int,choices=[150,200,300],default=200)
    args=parser.parse_args()
    if not args.source.is_file() or args.output.exists() or args.source.resolve()==args.output.resolve(): parser.error('Select an existing source and a new output path.')
    if input('Confirm all external network connections are disconnected and local storage is not synced (type OFFLINE): ')!='OFFLINE': sys.exit('Cancelled')
    pw=getpass.getpass('Input PDF password: ') if args.source_password else None
    try:
        if args.operation=='protect':
            user=getpass.getpass('New opening password: ');confirm=getpass.getpass('Repeat opening password: ')
            if user!=confirm: raise ValueError('Passwords do not match')
            owner=getpass.getpass('Separate owner password: ');protect(args.source,args.output,user,owner,pw)
        elif args.operation=='ocr': ocr_pdf(args.source,args.output,args.lang,args.dpi,pw)
        elif args.operation=='replace-text':
            old=input('Exact original text span: ');new=input('Replacement text: ');replace_text(args.source,args.output,old,new,pw)
        elif args.operation=='editable-word': editable_word(args.source,args.output,pw)
        elif args.operation=='raster-clean':
            import json
            if args.marks and args.marks.stat().st_size>100000: raise ValueError('Marks file too large')
            raster_clean(args.source,args.output,json.loads(args.marks.read_text()) if args.marks else [],args.dpi,pw)
        else: visual_word(args.source,args.output,pw)
        print('Output written locally. Review the result before use.')
    except Exception:
        # Never print document content, paths, or passwords from third-party exceptions.
        print('Processing failed. Check dependencies, passwords, page limits and file permissions. Partial output may remain; inspect or remove it locally.',file=sys.stderr);sys.exit(1)
if __name__=='__main__': main()
