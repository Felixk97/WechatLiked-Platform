// Existing XLSX semantics, usable in a dedicated worker without DOM or network.
import {matchHighlight} from './data.mjs';
import {validateWorkingMerges,applyWorkingFormats,applyWorkingMerges,applyWorkingRowHeights,workingBookWorkbook,workingRangeWorkbook,resultWorkbook,workingNativeDate,workingSerialDateText} from './report-workbook.mjs';
export async function exportExcelSnapshot(kind,p,Workbook){
 if(kind==='formulas')return workingBookWorkbook(p.sheets,Workbook);
 if(kind==='results')return resultWorkbook(p.sheets,Workbook);
 if(kind==='range')return workingRangeWorkbook(p.rows,p.formulas,p.address,Workbook,p.widths,p.formats,p.merges,p.rowHeights);
 if(kind!=='values')throw Error('Unsupported workbook export.');
 const {rows,formulas,merges,formats,widths,rowHeights=new Map(),highlight}=p;
 if(!Array.isArray(rows)||!rows.length||rows.length>50001)throw Error('Invalid working sheet.');
 let cells=0;for(const r of rows){if(!Array.isArray(r)||r.length>500||(cells+=r.length)>500000)throw Error('Working workbook size limit reached.');}
 validateWorkingMerges(rows,formulas,merges);
 const w=new Workbook(),s=w.addWorksheet('Results');
 rows.forEach((r,i)=>{
  const row=s.addRow(r.map((x,c)=>{
   const key=i+':'+c,fmt=formats.get(key)?.numFmt;
   const date=i&&(fmt==='yyyy-mm-dd'||fmt==='dd/mm/yyyy')
    ?workingNativeDate(formulas.has(key)?workingSerialDateText(x):x)
    :null;
   return date??(typeof x==='number'||typeof x==='boolean'?x:String(x??''));
  }));
  if(i&&highlight&&matchHighlight(r[highlight.col],highlight.rule,highlight.value))row.getCell(highlight.col+1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFF0A6'}};
 });
 applyWorkingFormats(s,formats);for(const [c,px] of widths)s.getColumn(c+1).width=Math.min(70,Math.max(8,(px-5)/7));applyWorkingMerges(s,merges);applyWorkingRowHeights(s,rowHeights,rows.length);
 return w.xlsx.writeBuffer();
}
