"""Read-only preflight for the previous Sample Tally full CSV/XLSX export.
No upload, migration or participant details printed. Preserve original exports separately.
"""
import argparse,csv, pathlib, collections, datetime
p=argparse.ArgumentParser(description=__doc__);p.add_argument('export',type=pathlib.Path);a=p.parse_args()
if a.export.suffix.lower()=='.xlsx':
    import openpyxl
    wb=openpyxl.load_workbook(a.export,read_only=True,data_only=True);rows=wb.worksheets[0].values;head=next(rows);records=[dict(zip(head,r)) for r in rows]
elif a.export.suffix.lower()=='.csv':
    with a.export.open(encoding='utf-8-sig',newline='') as f:records=list(csv.DictReader(f));head=list(records[0]) if records else []
else:raise SystemExit('Use full Sample Tally CSV or XLSX export')
required={'name','barcode','original_barcode','status','received_at','device','list','remark'}
if not required.issubset(head):raise SystemExit('Expected full export with status and receipt fields; namelist-only files cannot preserve receipts.')
errors=collections.Counter();groups=collections.defaultdict(list)
for r in records:
    if not r.get('name'):errors['missing name']+=1
    if not r.get('list'):errors['missing event label']+=1
    if r.get('status') not in ('received','missing','not attended'):errors['pending or unknown status']+=1
    if any(r.get(k) is not None and not isinstance(r.get(k),str) for k in ('barcode','original_barcode')):errors['numeric barcode (leading zeros may be lost)']+=1
    if r.get('status')=='received':
        if not r.get('barcode'):errors['received without barcode']+=1
        try: datetime.datetime.fromisoformat(str(r.get('received_at')).replace('Z','+00:00'))
        except ValueError:errors['invalid receipt timestamp']+=1
    groups[str(r.get('list'))].append(r)
for group in groups.values():
    if len(group)>5000:errors['event exceeds pilot cap']+=1
    codes=set()
    for r in group:
        for bc in set(str(r.get(k) or '') for k in ('barcode','original_barcode'))- {''}:
            if bc in codes:errors['duplicate current/original barcode']+=1
            codes.add(bc)
print('Rows:',len(records),'Distinct event labels:',len(groups));print('Status totals:',dict(collections.Counter(r.get('status') if r.get('status') in ('received','missing','not attended') else 'invalid/pending' for r in records)))
print('Preflight issues:',dict(errors))
print('Review event identity and ownership manually; labels may collide. Export does not contain complete historical audit/invitation records.')
raise SystemExit(1 if errors or not records else 0)
