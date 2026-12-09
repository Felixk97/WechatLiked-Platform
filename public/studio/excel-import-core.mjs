import {extractWorksheetRows,checkWorkbookArchive} from './workload-core.mjs';
import {chooseWorksheet} from './data.mjs';
import {readWorkingCellText,workingDateText,importWorkingStyles,importWorkingRowHeights,importWorkingFreeze,importWorkingMerges,importWorkingConditionalRules,importWorkingFormulas} from './report-workbook.mjs';
// Return only structured-cloneable working data, not the full ExcelJS object graph.
export async function parseWorkbookBytes(bytes,Zip,Workbook){
 checkWorkbookArchive(await Zip.loadAsync(bytes));
 const book=new Workbook();try{await book.xlsx.load(bytes);if(!book.worksheets.length)throw Error('No worksheets');return book;}catch(error){const failure=Error(String(error.message||error));failure.code='WORKBOOK_COMPATIBILITY';throw failure;}
}
export async function workbookSnapshot(book,{choice='',primary=false,preserveMerges=false,includeFormulas=false,active=()=>true,progress=()=>{},yieldTask=()=>new Promise(r=>setTimeout(r,0))}={}){
 const check=()=>{if(!active())throw Error('File or session changed.');};
 const checkpoint=async()=>{check();await yieldTask();check();};
 check();
 const selected=chooseWorksheet(book,choice),dimensions=new Map(),textBudget={remaining:16e6};
 const size=s=>{if(!dimensions.has(s))dimensions.set(s,{height:s.rowCount,width:Math.max(1,s.columnCount)});return dimensions.get(s);};
 const bounded=s=>{const {height,width}=size(s);return height<=50000&&width<=500&&Math.max(1,height)*width<=500000;};
 if(!bounded(selected))throw Error('Spreadsheet too large or empty.');
 const extract=s=>extractWorksheetRows(s,cell=>preserveMerges?readWorkingCellText(cell):workingDateText(cell.value)??cell.text,{active,yieldTask,dimensions:size(s),sparse:true,textBudget,progress:(n,total)=>progress(`Reading ${s.name}: ${n} / ${total} rows`)});
 const rows=await extract(selected);check();if(!primary)return {rows};
 const eligible=book.worksheets.length<=10&&book.worksheets.every(bounded)&&book.worksheets.reduce((n,s)=>n+Math.max(1,size(s).height)*size(s).width,0)<=500000;
 const sheets=eligible?book.worksheets:[selected],names=sheets.map(s=>s.name),states=new Map(),budget={remaining:300};
 for(const sheet of sheets){check();progress(`Preparing ${sheet.name}…`);await checkpoint();const data=sheet===selected?rows:await extract(sheet);
  const state={rows:data,formulas:new Map(),formats:new Map(),widths:new Map(),rowHeights:new Map(),merges:[],freeze:{rows:0,cols:0}};
  for(const step of [()=>importWorkingStyles(sheet,data),()=>importWorkingRowHeights(sheet,data),()=>importWorkingFreeze(sheet,data),...(preserveMerges?[()=>importWorkingMerges(sheet,data),()=>importWorkingConditionalRules(sheet,data,state.formats)]:[]),...(includeFormulas?[()=>importWorkingFormulas(sheet,data,names,budget)]:[])]){
   await checkpoint();Object.assign(state,step());check();
  }
  states.set(sheet.name,state);
 }
 await checkpoint();
 return {rows,currentSheet:selected.name,states};
}
