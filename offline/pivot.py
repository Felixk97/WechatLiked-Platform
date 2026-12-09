"""Offline XLSX PivotTable generator. Run only on an approved disconnected desktop.
Uses openpyxl 3.1.x; output contains selected source data and an actual OOXML pivot cache.
Excel application refresh/interaction still requires verification.
"""
import argparse, csv, math
from pathlib import Path
from collections import defaultdict

def create_pivot(source, output, row_name, col_name, value_name, operation='sum'):
    from openpyxl import Workbook, load_workbook
    from openpyxl.utils import get_column_letter
    from openpyxl.pivot import cache, table, record
    source, output = Path(source), Path(output)
    if source.resolve() == output.resolve() or output.exists() or output.suffix.lower() != '.xlsx':
        raise ValueError('Choose a new XLSX output path.')
    if source.stat().st_size > 10_000_000: raise ValueError('Source too large.')
    if len({row_name.casefold(),col_name.casefold(),value_name.casefold()}) != 3 or operation not in ('sum','count','average'):
        raise ValueError('Choose three different columns and a valid aggregation.')
    names=[row_name,col_name,value_name]
    if any(not n or len(n)>100 for n in names): raise ValueError('Invalid column names.')
    def collect(iterator):
        headers=[str(x or '') for x in next(iterator,())]
        if any(headers.count(n)!=1 for n in names): raise ValueError('Each selected heading must occur once.')
        indexes=[headers.index(n) for n in names]; rows=[]
        for r in iterator:
            if len(rows)>=10000: raise ValueError('Maximum 10,000 source rows.')
            raw=[r[j] if j<len(r) else None for j in indexes]
            if all(x in (None,'') for x in raw): continue
            labels=[str(x if x is not None else '').strip() for x in raw[:2]]
            if any(not x or len(x)>200 for x in labels): raise ValueError('Nonempty row and column group labels are required.')
            try: v=float(raw[2])
            except (TypeError,ValueError): raise ValueError('Every value must be numeric.') from None
            if not math.isfinite(v): raise ValueError('Invalid number.')
            rows.append((*labels,v))
        if not rows: raise ValueError('Empty source data.')
        return rows
    if source.suffix.lower()=='.csv':
        with source.open(encoding='utf-8-sig',newline='') as f: rows=collect(csv.reader(f))
    elif source.suffix.lower()=='.xlsx':
        import zipfile
        with zipfile.ZipFile(source) as archive:
            if sum(x.file_size for x in archive.infolist())>100_000_000: raise ValueError('Expanded XLSX exceeds limit.')
        inp=load_workbook(source,read_only=True,data_only=True,keep_links=False)
        try: rows=collect(inp.worksheets[0].values)
        finally: inp.close()
    else: raise ValueError('Use CSV or XLSX.')
    # Fixed 3-field source; keep the source values as literals, never formulas.
    rlabels=list(dict.fromkeys(r[0] for r in rows)); clabels=list(dict.fromkeys(r[1] for r in rows))
    if len(rlabels)>200 or len(clabels)>100: raise ValueError('Too many group labels.')
    ri={x:i for i,x in enumerate(rlabels)}; ci={x:i for i,x in enumerate(clabels)}
    groups=defaultdict(list)
    for a,b,v in rows:
        for key in [(a,b),(a,None),(None,b),(None,None)]:groups[key].append(v)
    def agg(a,b):
        values=groups[(a,b)];return len(values) if operation=='count' else (sum(values)/len(values) if values else None) if operation=='average' else sum(values)
    w=Workbook();src=w.active;src.title='Source';dst=w.create_sheet('Pivot')
    def text_cell(ws,row,col,value):
        cell=ws.cell(row,col,str(value));cell.data_type='s'
    for j,name in enumerate(names,1):text_cell(src,1,j,name)
    for i,(a,b,v) in enumerate(rows,2):text_cell(src,i,1,a);text_cell(src,i,2,b);src.cell(i,3,v)
    caption=f'{operation.title()} of {value_name}'
    text_cell(dst,1,1,caption);text_cell(dst,1,2,col_name);text_cell(dst,2,1,row_name)
    for j,c in enumerate(clabels,2):text_cell(dst,2,j,c)
    text_cell(dst,2,len(clabels)+2,'Grand Total')
    for i,a in enumerate(rlabels,3):
        text_cell(dst,i,1,a)
        for j,b in enumerate(clabels+[None],2):dst.cell(i,j,agg(a,b))
    last=len(rlabels)+3;text_cell(dst,last,1,'Grand Total')
    for j,b in enumerate(clabels+[None],2):dst.cell(last,j,agg(None,b))
    # Real pivot-table definition, source and cache records, not a static report alone.
    fields=[cache.CacheField(name=row_name,sharedItems=cache.SharedItems(_fields=[cache.Text(v=x) for x in rlabels])),cache.CacheField(name=col_name,sharedItems=cache.SharedItems(_fields=[cache.Text(v=x) for x in clabels])),cache.CacheField(name=value_name,sharedItems=cache.SharedItems(containsString=False,containsNumber=True,containsSemiMixedTypes=False))]
    c=cache.CacheDefinition(cacheSource=cache.CacheSource(type='worksheet',worksheetSource=cache.WorksheetSource(ref=f'A1:C{len(rows)+1}',sheet='Source')),cacheFields=fields,recordCount=len(rows),saveData=True,refreshOnLoad=True,enableRefresh=True,createdVersion=6,refreshedVersion=6,minRefreshableVersion=3)
    c.records=record.RecordList(r=[record.Record(_fields=[record.Index(v=ri[a]),record.Index(v=ci[b]),record.Number(v=v)]) for a,b,v in rows])
    def axis(items,axis):return table.PivotField(axis=axis,showAll=False,defaultSubtotal=False,items=[table.FieldItem(x=i) for i in range(len(items))]+[table.FieldItem(t='default')])
    def axis_items(items):return [table.RowColItem(x=[table.Index(v=i)]) for i in range(len(items))]+[table.RowColItem(t='grand',x=[table.Index(v=0)])]
    p=table.TableDefinition(name='LifeCarePivot',cacheId=1,dataCaption='Values',rowGrandTotals=True,colGrandTotals=True,createdVersion=6,updatedVersion=6,minRefreshableVersion=3,location=table.Location(ref=f'A1:{get_column_letter(len(clabels)+2)}{last}',firstHeaderRow=1,firstDataRow=2,firstDataCol=1),pivotFields=[axis(rlabels,'axisRow'),axis(clabels,'axisCol'),table.PivotField(dataField=True,showAll=False)],rowFields=[table.RowColField(x=0)],colFields=[table.RowColField(x=1)],rowItems=axis_items(rlabels),colItems=axis_items(clabels),dataFields=[table.DataField(name=caption,fld=2,subtotal={'sum':'sum','count':'count','average':'average'}[operation])])
    p.cache=c;dst.add_pivot(p);w.active=1
    w.save(output)

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('source');p.add_argument('output');p.add_argument('--row',required=True);p.add_argument('--column',required=True);p.add_argument('--value',required=True);p.add_argument('--operation',choices=['sum','count','average'],default='sum');a=p.parse_args()
    if input('Confirm external network disconnected and storage not synced (type OFFLINE): ')!='OFFLINE':raise SystemExit('Cancelled')
    try:create_pivot(a.source,a.output,a.row,a.column,a.value,a.operation);print('Workbook saved locally. Verify pivot refresh and interaction in Excel before use.')
    except Exception:raise SystemExit('Processing failed. Check columns, numeric data, limits and approved dependencies.') from None
if __name__=='__main__':main()
