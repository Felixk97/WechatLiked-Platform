// Malaysia resident employment planning, YA2025 and 2026. No browser or network APIs.
export const RULES={2025:{learning:6000,childAge:6,tourism:0},2026:{learning:10000,childAge:12,tourism:1000}};
export const bands=[[5000,0],[20000,.01],[35000,.03],[50000,.06],[70000,.11],[100000,.19],[400000,.25],[600000,.26],[2000000,.28],[Infinity,.30]];
export const money=n=>Math.round((n+Number.EPSILON)*100)/100;
export function amount(v){const n=Number(v??0);if(!Number.isFinite(n)||n<0||n>1e9)throw Error('Enter an amount between 0 and 1,000,000,000.');return n;}
const cap=(v,c)=>Math.min(amount(v),c);
const sum=xs=>xs.reduce((a,b)=>a+b,0);
export function taxBeforeRebates(v){let left=amount(v),prev=0,total=0;for(const [end,rate] of bands){const slice=Math.min(left,end-prev);total+=slice*rate;left-=slice;prev=end;if(left<=0)break;}return money(total);}
export function annualTax(income,relief,spouseRebate=false,zakat=0){const chargeable=Math.max(0,Math.floor(amount(income)-amount(relief)));const gross=taxBeforeRebates(chargeable);const rebate=chargeable<=35000?400+(spouseRebate?400:0):0;const afterRebate=Math.max(0,gross-rebate);return {chargeable,gross,rebate:Math.min(gross,rebate),zakat:Math.min(afterRebate,amount(zakat)),net:money(Math.max(0,afterRebate-amount(zakat)))};}
export function reliefFields(year){const rule=RULES[year];if(!rule)throw Error('Unsupported assessment year.');return [
 ['spouse','Eligible spouse / alimony (not both)',4000,'Family'],['disabledSelf','Registered disabled individual',7000,'Family'],['disabledSpouse','Eligible disabled spouse',6000,'Family'],['child','Eligible child relief amount (calculate using guide)',null,'Family'],['childcare',`Registered childcare${year==2026?' / eligible transit centre up to age 12':' up to age 6'}`,3000,'Family'],['breastfeeding','Breastfeeding equipment (eligible mother, once in 2 YAs)',1000,'Family'],['sspn','Eligible net SSPN deposits (deposits less applicable withdrawals)',8000,'Family'],
 ['parentCare','Parents / grandparents eligible treatment and care',8000,'Health'],['parentCheck','Parents / grandparents checkup and vaccination (within RM8,000)',1000,'Health'],['equipment','Disability support equipment',6000,'Health'],['serious','Serious illness / eligible fertility treatment',10000,'Health'],['vaccination','Eligible vaccination',1000,'Health'],['dental','Dental examination / treatment',1000,'Health'],['checkup','Full medical checkup / eligible screening, mental health and monitoring',1000,'Health'],['learning','Eligible child learning disability treatment',rule.learning,'Health'],
 ['education','Qualifying self education fees (excluding upskilling below)',7000,'Lifestyle'],['upskill','Eligible upskilling (within education RM7,000)',2000,'Lifestyle'],['lifestyle','Lifestyle: books, devices, internet, eligible courses',2500,'Lifestyle'],['sports','Eligible sports / gym expenses',1000,'Lifestyle'],...(year==2026?[['tourism','Eligible domestic attraction / cultural admission fees',1000,'Lifestyle']]:[]),['green',year==2026?'Eligible EV charging, composting, CCTV / food waste grinder':'Eligible EV charging / composting',2500,'Lifestyle'],
 ['epf','Eligible annual EPF / approved scheme contributions',4000,'Savings & insurance'],['life',year==2026?'Life / family takaful (eligible children included) or separate voluntary EPF':'Life / family takaful or separate voluntary EPF',3000,'Savings & insurance'],['prs','PRS / deferred annuity',3000,'Savings & insurance'],['medicalInsurance','Eligible education / medical insurance',4000,'Savings & insurance'],['socso','Eligible SOCSO / EIS contributions',350,'Savings & insurance'],['homeInterest','Eligible first-home loan interest',7000,'Home']];}
export function reliefs(year,values={},homeBand='none'){const rows=reliefFields(year).map(([id,label,limit,group])=>{if(id==='homeInterest')limit=homeBand==='low'?7000:homeBand==='high'?5000:0;const entered=amount(values[id]);return {id,label,group,limit,entered,allowed:limit===null?entered:Math.min(entered,limit)};});const combined=[{ids:['parentCare','parentCheck'],limit:8000},{ids:['serious','vaccination','dental','checkup','learning'],limit:10000},{ids:['education','upskill'],limit:7000}];for(const g of combined){let left=g.limit;for(const id of g.ids){const row=rows.find(r=>r.id===id);row.allowed=Math.min(left,row.allowed);left-=row.allowed;}}return {rows,total:money(9000+sum(rows.map(r=>r.allowed))),combined};}
export function payrollEstimate({regular=0,additional=0,epfWage,socsoWage,lindung=false}={}){regular=amount(regular);additional=amount(additional);const epfBase=amount(epfWage??regular+additional);const socsoBase=amount(socsoWage??regular);return {epf:money(epfBase*.11),socso:money(Math.min(socsoBase,6000)*.005),eis:money(Math.min(socsoBase,6000)*.002),lindung:lindung?money(Math.min(socsoBase,6000)*.0075):0};}
// Planning only: forecast taxable pay using actual YTD figures, remaining regular months,
// EPF cap, optional declared reliefs and zakat. Not an IRBM-approved payroll engine.
export function pcbEstimate({month=1,ytd=0,regular=0,additional=0,epfYtd=0,epfNormal=0,epfExtra=0,otherRelief=0,spouse=false,pcbYtd=0,zakatYtd=0,zakatNow=0}={}){month=Number(month);if(!Number.isInteger(month)||month<1||month>12)throw Error('Select a valid month.');const left=13-month;const normal=amount(regular)*left+amount(ytd);const extra=amount(additional);const prior=amount(pcbYtd);const z=amount(zakatYtd);const now=amount(zakatNow);const deductions=9000+(spouse?4000:0)+amount(otherRelief);const normalEPF=Math.min(4000,amount(epfYtd)+amount(epfNormal)*left);const totalEPF=Math.min(4000,amount(epfYtd)+amount(epfNormal)*left+amount(epfExtra));const normalTax=annualTax(normal,deductions+normalEPF,spouse,z).net;const totalTax=annualTax(normal+extra,deductions+totalEPF,spouse,z).net;const beforeZakat=Math.max(0,(normalTax-prior)/left);const normalPCB=money(Math.max(0,beforeZakat-now));const extraPCB=money(Math.max(0,totalTax-prior-beforeZakat*left-Math.max(0,now-beforeZakat)));return {normal:normalPCB,additional:extraPCB,total:money(normalPCB+extraPCB),forecast:normal+extra};}
export function netPay(gross, deductions){return money(amount(gross)-sum(deductions.map(amount)));}

// V81: ordinary eligible local employee, employee-side statutory wage bands only.
export function employeeEPF(wage){const w=amount(wage);if(w<=10)return 0;if(w>20000)return null;const band=w<=5000?Math.ceil(w/20)*20:Math.ceil(w/100)*100;return Math.ceil(band*11/100);}
export function employeeSocial(wage){const w=amount(wage);if(!w)return {socso:0,eis:0};const small=[[30,.1,.05],[50,.2,.1],[70,.3,.15],[100,.4,.2],[140,.6,.25],[200,.85,.35]];for(const [upper,socso,eis] of small)if(w<=upper)return {socso,eis};const midpoint=Math.min(6000,Math.ceil(w/100)*100)-50;return {socso:money(midpoint*.005),eis:money(midpoint*.002)};}
export function scheduledDeductions({epfRegular=0,epfAdditional=0,socialWage=0}={}){const regular=employeeEPF(epfRegular),total=employeeEPF(amount(epfRegular)+amount(epfAdditional));return {epf:total,epfExtra:total===null||regular===null?null:total-regular,...employeeSocial(socialWage)};}

// Employee-side EPF profiles based on the KWSP Third Schedule effective October 2025.
export function employeeEPFByRate(wage,rate){const w=amount(wage);if(w<=10)return 0;if(w>20000)return null;const band=w<=5000?Math.ceil(w/20)*20:Math.ceil(w/100)*100;return Math.ceil(band*rate);}
export function employeeEPFForProfile(wage,profile='standard'){const w=amount(wage);switch(profile){case 'standard':return employeeEPF(w);case 'malaysian-60':return 0;case 'legacy-60':return employeeEPFByRate(w,.055);case 'foreign-2':return Math.ceil(w*.02);case 'manual':return null;default:throw Error('Select a valid EPF employee profile.');}}

// Phase 1 LINDUNG 24 JAM employee share (0.75%), exact PERKESO Act A1788 Third Schedule.
// The same employee-side non-employment injury schedule applies to first and second categories.
const LINDUNG_PHASE1_UPPER=[30,50,70,100,140,200,...Array.from({length:58},(_,i)=>(i+3)*100)];
const LINDUNG_PHASE1_EMPLOYEE=[.20,.30,.50,.65,.90,1.25,1.85,2.65,3.35,4.15,4.85,5.65,6.35,7.15,7.85,8.65,9.35,10.15,10.85,11.65,12.35,13.15,13.85,14.65,15.35,16.15,16.85,17.65,18.35,19.15,19.85,20.65,21.35,22.15,22.85,23.65,24.35,25.15,25.85,26.65,27.35,28.15,28.85,29.65,30.35,31.15,31.85,32.65,33.35,34.15,34.85,35.65,36.35,37.15,37.85,38.65,39.35,40.15,40.85,41.65,42.35,43.15,43.85,44.65];
export function lindung24Employee(wage){const w=amount(wage);if(!w)return 0;const capped=Math.min(w,6000),i=LINDUNG_PHASE1_UPPER.findIndex(end=>capped<=end);return LINDUNG_PHASE1_EMPLOYEE[i<0?LINDUNG_PHASE1_EMPLOYEE.length-1:i];}

// Profile-aware employee deductions. Manual categories return null so the UI asks for payslip values.
export function employeeDeductions({epfRegular=0,epfAdditional=0,socsoWage=0,eisWage=socsoWage,lindungWage=0,epfProfile='standard',socsoCategory='first',eisEligibility='eligible',lindungStatus='off'}={}){
 const regular=amount(epfRegular),additional=amount(epfAdditional),social=employeeSocial(socsoWage),eisBase=amount(eisWage);
 const epfRegularAmount=employeeEPFForProfile(regular,epfProfile),epfTotal=employeeEPFForProfile(regular+additional,epfProfile);
 const socso=socsoCategory==='first'?social.socso:socsoCategory==='second'||socsoCategory==='none'?0:socsoCategory==='manual'?null:(()=>{throw Error('Select a valid SOCSO category.');})();
 const eis=eisEligibility==='eligible'?employeeSocial(eisBase).eis:eisEligibility==='not-eligible'?0:eisEligibility==='manual'?null:(()=>{throw Error('Select a valid EIS eligibility option.');})();
 const lindung=lindungStatus==='on'?lindung24Employee(lindungWage):lindungStatus==='off'?0:lindungStatus==='manual'?null:(()=>{throw Error('Select a valid LINDUNG 24 JAM option.');})();
 return {epf:epfTotal,epfExtra:epfTotal===null||epfRegularAmount===null?null:Math.max(0,epfTotal-epfRegularAmount),socso,eis,lindung};
}
const truncate2=x=>Math.trunc((x+1e-8)*100)/100;
export function pcbRound(x){return Math.ceil(Math.max(0,Math.round(truncate2(x)*100))/5)*5/100;}
// Ordinary resident employment per 2026 specification pp10–13,19–20; not approved payroll software.
export function pcbResident({month=1,ytd=0,regular=0,additional=0,epfYtd=0,epfNormal=0,epfExtra=0,otherRelief=0,spouse=false,pcbYtd=0,zakatYtd=0,zakatNow=0}={}){
 month=Number(month);if(!Number.isInteger(month)||month<1||month>12)throw Error('Select a valid month.');
 const n=12-month,left=n+1,base=amount(ytd)+amount(regular)*left,extra=amount(additional),prior=amount(pcbYtd),z=amount(zakatYtd),now=amount(zakatNow),deduct=9000+(spouse?4000:0)+amount(otherRelief);
 const K=Math.min(4000,amount(epfYtd)),K1=Math.min(4000-K,amount(epfNormal));
 const projected=(bonus=false)=>{const Kt=bonus?Math.min(4000-K-K1,amount(epfExtra)):0;const K2=n?truncate2(Math.min(K1,(4000-K-K1-Kt)/n)):0;return {p:Math.max(0,truncate2(base+(bonus?extra:0)-K-K1-Kt-K2*n-deduct)),K2};};
 const calc=p=>{let total=0,prev=0;for(const [end,rate] of bands){total+=Math.max(0,Math.min(p,end)-prev)*rate;prev=end;if(p<=end)break;}return truncate2(total-(p<=35000?(spouse?800:400):0));};
 const a=projected(),b=projected(true),raw=truncate2((calc(a.p)-z-prior)/left),normalBefore=raw<10?0:pcbRound(raw),normal=pcbRound(normalBefore-now);
 // Use unrounded two-decimal Step C projection for additional remuneration as in exhibit 5.
 const extraRaw=extra?truncate2(calc(b.p)-z-prior-Math.max(0,raw)*left):0;
 const additionalBefore=extraRaw<10?0:pcbRound(extraRaw),additionalPCB=pcbRound(additionalBefore-Math.max(0,now-normalBefore));
 return {normal,additional:additionalPCB,total:money(normal+additionalPCB),forecast:money(base+extra),chargeableNormal:a.p,chargeableWithExtra:b.p,projectedEPF:a.K2,normalBeforeZakat:normalBefore};
}
export function childRelief({standard=0,higher=0,disabled=0,disabledHigher=0,share=1}={}){const counts=[standard,higher,disabled,disabledHigher].map(amount);if(counts.some(n=>!Number.isInteger(n)||n>100)||![.5,1].includes(Number(share)))throw Error('Enter whole child counts (0–100) and a valid claim share.');return (counts[0]*2000+counts[1]*8000+counts[2]*8000+counts[3]*16000)*Number(share);}

// V84: in-memory monthly cash-pay planner. No statutory rules or eligibility inferred.
export const PLAN_FIELDS=['taxable','exempt','epf','socso','eis','lindung','pcb','zakat','zakatPayroll','other'];
export const PLAN_EMPLOYER_FIELDS=['employerEpf','employerSocso','employerEis','employerOther'];
export function planMonth(row={}){
 const status=row.status??'estimate';if(!['actual','estimate'].includes(status))throw Error('Choose actual or estimate.');
 const r=Object.fromEntries(PLAN_FIELDS.map(k=>[k,money(amount(row[k]))]));
 const eligibleEpf=row.eligibleEpf==null||row.eligibleEpf===''?null:money(amount(row.eligibleEpf));
 if(eligibleEpf!==null&&eligibleEpf>r.epf)throw Error('PCB-eligible EPF cannot exceed employee EPF.');
 if(r.zakatPayroll>r.zakat)throw Error('Payroll zakat cannot exceed total eligible zakat.');
 const gross=money(r.taxable+r.exempt),deductions=money(r.epf+r.socso+r.eis+r.lindung+r.pcb+r.zakatPayroll+r.other);
 const employer=Object.fromEntries(PLAN_EMPLOYER_FIELDS.map(k=>[k,row[k]==null||row[k]===''?null:money(amount(row[k]))]));
 const employerTotal=Object.values(employer).every(x=>x!==null)?money(gross+sum(Object.values(employer))):null;
 return {...r,...employer,employerTotal,status,eligibleEpf,gross,deductions,net:money(gross-deductions),cashAfterOutsideZakat:money(gross-deductions-(r.zakat-r.zakatPayroll))};
}
export function planSummary(rows){
 if(!Array.isArray(rows)||rows.length!==12)throw Error('A planner must contain 12 months.');
 const normalized=Array.from(rows,r=>r==null?null:planMonth(r));
 const actual=normalized.filter(r=>r?.status==='actual'),estimate=normalized.filter(r=>r?.status==='estimate');
 const totals=rs=>Object.fromEntries([...PLAN_FIELDS,'gross','deductions','net','cashAfterOutsideZakat'].map(k=>[k,money(sum(rs.map(r=>r[k])))]));
 return {actualCount:actual.length,estimateCount:estimate.length,missingCount:12-actual.length-estimate.length,actual:totals(actual),estimate:totals(estimate),combined:totals([...actual,...estimate]),months:normalized};
}
export function planPriorPCB(rows,month){
 if(!Number.isInteger(month)||month<1||month>12)throw Error('Select a valid payroll month.');
 const prior=planSummary(rows).months.slice(0,month-1);
 if(prior.some(r=>r?.status!=='actual'))throw Error('Record every earlier month as actual (including zero-pay months) before using PCB history.');
 if(prior.some(r=>r.eligibleEpf===null))throw Error('Enter PCB-eligible EPF for every earlier month, including zero.');
 return {ytd:money(sum(prior.map(r=>r.taxable))),epfYtd:money(sum(prior.map(r=>r.eligibleEpf))),pcbYtd:money(sum(prior.map(r=>r.pcb))),zakatYtd:money(sum(prior.map(r=>r.zakat)))};
}
export function planAnnual(rows){
 const s=planSummary(rows);if(s.missingCount)throw Error('Record all 12 months, including zero-pay months, before transferring annual totals.');
 return {annualIncome:s.combined.taxable,annualPCB:s.combined.pcb,annualZakat:s.combined.zakat,estimated:s.estimateCount>0};
}

// V85 employer contributions. PERKESO Act 4, 2025 booklet pp.35–38, integer sen.
const EMPLOYER_SOCSO_FIRST=[40,70,110,150,210,295,435,615,785,965,1135,1315,1485,1665,1835,2015,2185,2365,2535,2715,2885,3065,3235,3415,3585,3765,3935,4115,4285,4465,4635,4815,4985,5165,5335,5515,5685,5865,6035,6215,6385,6565,6735,6915,7085,7265,7435,7615,7785,7965,8135,8315,8485,8665,8835,9015,9185,9365,9535,9715,9885,10065,10235,10415];
const EMPLOYER_SOCSO_SECOND=[30,50,80,110,150,210,310,440,560,690,810,940,1060,1190,1310,1440,1560,1690,1810,1940,2060,2190,2310,2440,2560,2690,2810,2940,3060,3190,3310,3440,3560,3690,3810,3940,4060,4190,4310,4440,4560,4690,4810,4940,5060,5190,5310,5440,5560,5690,5810,5940,6060,6190,6310,6440,6560,6690,6810,6940,7060,7190,7310,7440];
export function employerSOCSO(wage,category='first'){
 const w=amount(wage);if(category==='manual')return null;if(!['first','second','none'].includes(category))throw Error('Invalid SOCSO category.');if(!w||category==='none')return 0;
 const i=LINDUNG_PHASE1_UPPER.findIndex(end=>Math.min(w,6000)<=end);return (category==='first'?EMPLOYER_SOCSO_FIRST:EMPLOYER_SOCSO_SECOND)[i]/100;
}
export function employerEPF(wage,profile='standard',year=2026,month=1){
 const w=amount(wage);if(!['standard','malaysian-60','legacy-60','foreign-2','manual'].includes(profile))throw Error('Invalid EPF profile.');if(!w)return 0;if(profile==='manual'||(profile==='foreign-2'&&year===2025&&month<10))return null;
 // Foreign and high-wage fractional share allocation requires actual employer amount.
 if(profile==='foreign-2'){const cents=Math.round(w*100);return cents%5000===0?cents/5000:null;}
 if(w<=10)return 0;
 const rate=profile==='standard'?(w<=5000?13:12):profile==='legacy-60'?(w<=5000?6.5:6):4;
 if(w>20000){const exact=w*rate/100;return Math.abs(exact-Math.round(exact))<1e-8?Math.round(exact):null;}
 const band=w<=5000?Math.ceil(w/20)*20:Math.ceil(w/100)*100;return Math.ceil(band*rate/100);
}
export function employerCost({gross=0,epfWage=0,socialWage=0,epfProfile='standard',socsoCategory='first',eisEligibility='eligible',workerType='local',year=2026,month=1,overrides={},other=0}={}){
 const pay=amount(gross),extra=amount(other);if(!['eligible','not-eligible','manual'].includes(eisEligibility))throw Error('Invalid EIS status.');
 const suggested={epf:employerEPF(epfWage,epfProfile,year,month),socso:employerSOCSO(socialWage,socsoCategory),eis:eisEligibility==='manual'||(workerType==='foreign'&&eisEligibility==='eligible')?null:eisEligibility==='eligible'?employeeSocial(socialWage).eis:0};
 const values=Object.fromEntries(Object.entries(suggested).map(([k,x])=>[k,overrides[k]==null||overrides[k]===''?x:amount(overrides[k])]));const complete=Object.values(values).every(x=>x!==null);const contributions=complete?money(sum(Object.values(values))):null;
 return {suggested,values,complete,contributions,total:complete?money(pay+contributions+extra):null};
}

// V86: employer coverage is independent of employee pay and tax coverage.
export function planEmployerSummary(rows){
 const s=planSummary(rows),complete=s.months.filter(r=>r?.employerTotal!=null);
 const totals=rs=>({count:rs.length,gross:money(sum(rs.map(r=>r.gross))),...Object.fromEntries(PLAN_EMPLOYER_FIELDS.map(k=>[k,money(sum(rs.map(r=>r[k])))])),total:money(sum(rs.map(r=>r.employerTotal)))});
 return {actual:totals(complete.filter(r=>r.status==='actual')),estimate:totals(complete.filter(r=>r.status==='estimate')),combined:totals(complete),missing:12-complete.length,fullYear:complete.length===12};
}
// Like-for-like resident annual tax scenario; fixed eligible relief and zakat.
export function salaryScenario({baseline=0,monthlyRaise=0,startMonth=1,bonus=0,relief=9000,spouse=false,zakat=0}={}){
 const m=Number(startMonth);if(!Number.isInteger(m)||m<1||m>12)throw Error('Select a valid increment month.');
 const base=money(amount(baseline)),raise=money(amount(monthlyRaise)),oneOff=money(amount(bonus));
 const added=money(raise*(13-m)+oneOff),proposed=money(base+added);
 const before=annualTax(base,relief,spouse,zakat),after=annualTax(proposed,relief,spouse,zakat);
 const taxDelta=money(after.net-before.net);
 return {base,proposed,added,raiseMonths:13-m,before,after,taxDelta,afterTaxGain:money(added-taxDelta),effectiveRate:added?taxDelta/added*100:null};
}

// V87: sequential planning for standard eligible Malaysian resident employees.
// Existing PCB formula assumes current regular pay continues for remaining months;
// recalculate with projected YTD at each month, not an approved payroll calculation.
export function projectPayroll({rows=Array(12).fill(null),year=2026,startMonth=1,regular,raise=0,raiseMonth=1,bonus=0,bonusMonth=12,otherRelief=0,spouse=false,zakat=0,zakatPayroll=false,other=0,employerOther=0,lindung='on',profile='standard',taxMode='resident'}={}){
 if(!RULES[year])throw Error('Unsupported assessment year.');
 if(!['resident','nonresident'].includes(taxMode))throw Error('Unsupported tax mode.');
 if(taxMode==='nonresident'&&(amount(otherRelief)||spouse||amount(zakat)||zakatPayroll))throw Error('Resident reliefs and zakat rebates are excluded from ordinary non-resident estimates.');
 for(const m of [startMonth,raiseMonth,bonusMonth])if(!Number.isInteger(m)||m<1||m>12)throw Error('Select valid projection months.');
 if(!['on','off'].includes(lindung))throw Error('Confirm LINDUNG status.');
 const profiles={standard:['standard','first','eligible','local'],senior:['malaysian-60','second','not-eligible','local'],legacy:['legacy-60','second','not-eligible','local'],newLocal:['standard','first','eligible','local-new'],foreign:['foreign-2','first','not-eligible','foreign'],foreignSecond:['foreign-2','second','not-eligible','foreign']};
 if(!Object.hasOwn(profiles,profile))throw Error('Select a supported projection profile.');
 const [epfProfile,socsoCategory,eisEligibility,workerType]=profiles[profile];
 if(epfProfile==='foreign-2'&&year===2025&&startMonth<10)throw Error('Foreign 2% EPF applies from October 2025. Record earlier months manually.');
 if(regular==null||regular==='')throw Error('Enter recurring taxable monthly pay (including zero).');
 regular=money(amount(regular));raise=money(amount(raise));bonus=money(amount(bonus));otherRelief=amount(otherRelief);zakat=money(amount(zakat));other=money(amount(other));employerOther=money(amount(employerOther));
 const normalized=planSummary(rows).months,history=planPriorPCB(normalized,startMonth);
 if(normalized.slice(startMonth-1).some(r=>r?.status==='actual'))throw Error('Actual records exist in the projection period. Select a start month after the last actual record.');
 if(bonus>0&&bonusMonth<startMonth)throw Error('One-off bonus month must be within the projection period.');
 const result=normalized.slice(),months=[];let {ytd,epfYtd,pcbYtd,zakatYtd}=history;
 for(let month=startMonth;month<=12;month++){
  const reg=money(regular+(month>=raiseMonth?raise:0)),extra=month===bonusMonth?bonus:0;
  const taxable=money(reg+extra),active=year===2026&&month>=6&&(month===6||lindung==='on'||workerType!=='local');
  const d=employeeDeductions({epfRegular:reg,epfAdditional:extra,socsoWage:reg,lindungWage:reg,lindungStatus:active?'on':'off',epfProfile,socsoCategory,eisEligibility});
  if(d.epf===null||d.epfExtra===null)throw Error('Projected EPF wage exceeds the supported RM20,000 band. Use manual records for these months.');
  const e=employerCost({gross:taxable,epfWage:taxable,socialWage:reg,year,month,other:employerOther,epfProfile,socsoCategory,eisEligibility,workerType});
  if(!e.complete)throw Error('Employer contributions require manual records for this wage.');
  const pcb=taxMode==='nonresident'?{normal:money(reg*.30),additional:money(money(taxable*.30)-money(reg*.30)),total:money(taxable*.30)}:pcbResident({month,ytd,regular:reg,additional:extra,epfYtd,epfNormal:d.epf-d.epfExtra,epfExtra:d.epfExtra,otherRelief,spouse,pcbYtd,zakatYtd,zakatNow:zakat});
  const row=planMonth({status:'estimate',taxable,epf:d.epf,eligibleEpf:d.epf,socso:d.socso,eis:d.eis,lindung:d.lindung,pcb:pcb.total,zakat,zakatPayroll:zakatPayroll?zakat:0,other,employerEpf:e.values.epf,employerSocso:e.values.socso,employerEis:e.values.eis,employerOther});
  result[month-1]=row;months.push({month,regular:reg,bonus:extra,pcbNormal:pcb.normal,pcbExtra:pcb.additional,...row});
  ytd=money(ytd+row.taxable);epfYtd=money(epfYtd+row.eligibleEpf);pcbYtd=money(pcbYtd+row.pcb);zakatYtd=money(zakatYtd+row.zakat);
 }
 return {rows:result,months,summary:planSummary(result),employer:planEmployerSummary(result),replaced:normalized.slice(startMonth-1).filter(Boolean).length};
}

// V88: reconcile the full year's payroll withholding to estimated annual tax.
// Use confirmed eligible EPF and ordinary SOCSO/EIS only; LINDUNG tax relief is
// deliberately not assumed. Other annual eligible reliefs are capped separately.
export function reconcilePayroll(rows,{year=2026,reliefValues={},homeBand='none',spouseRebate=false}={}){
 const summary=planSummary(rows);
 if(summary.missingCount)throw Error('Record all 12 months, including zero-pay months.');
 if(summary.months.some(r=>r.eligibleEpf===null))throw Error('Enter eligible EPF for all 12 months, including zero.');
 const t=summary.combined;
 const relief=reliefs(year,{...reliefValues,epf:sum(summary.months.map(r=>r.eligibleEpf)),socso:money(t.socso+t.eis)},homeBand);
 const epfRelief=relief.rows.find(r=>r.id==='epf').allowed,socialRelief=relief.rows.find(r=>r.id==='socso').allowed;
 const tax=annualTax(t.taxable,relief.total,spouseRebate&&relief.rows.find(r=>r.id==='spouse').allowed>0,t.zakat);
 const settlement=money(t.pcb-tax.net);
 return {summary,reliefTotal:relief.total,epfRelief,socialRelief,tax,settlement,afterTaxCash:money(t.cashAfterOutsideZakat+settlement),employer:planEmployerSummary(rows)};
}
export function comparePayroll(options={},annualOptions={}){
 if(options.taxMode&&options.taxMode!=='resident')throw Error('Use the separate non-resident comparison.');
 const proposed=projectPayroll(options);
 // Baseline: same actual history and recurring pay, no incremental raise/bonus.
 const baseline=projectPayroll({...options,raise:0,bonus:0});
 const opts={...annualOptions,year:options.year??2026};
 const before=reconcilePayroll(baseline.rows,opts),after=reconcilePayroll(proposed.rows,opts);
 const delta=Object.fromEntries(['gross','epf','socso','eis','lindung','pcb','net','cashAfterOutsideZakat'].map(k=>[k,money(after.summary.combined[k]-before.summary.combined[k])]));
 return {before,after,delta:{...delta,tax:money(after.tax.net-before.tax.net),afterTaxCash:money(after.afterTaxCash-before.afterTaxCash),employer:before.employer.fullYear&&after.employer.fullYear?money(after.employer.combined.total-before.employer.combined.total):null},months:before.summary.months.map((r,i)=>({month:i+1,actual:r.status==='actual',before:r.net,after:after.summary.months[i].net,delta:money(after.summary.months[i].net-r.net)}))};
}

// V89: ordinary taxable Malaysian employment income of confirmed non-residents only.
export function nonResidentTax({year=2026,annualIncome,pcb=0,monthlyIncome=0}={}){
 if(!RULES[year])throw Error('Unsupported assessment year.');
 if(annualIncome==null||annualIncome==='')throw Error('Enter confirmed taxable annual employment income.');
 const taxable=amount(annualIncome),tax=money(Math.floor(taxable)*.30),withheld=money(amount(pcb));
 return {taxable,tax,withheld,settlement:money(withheld-tax),monthly:money(amount(monthlyIncome)*.30)};
}
// TP3: separate prior and current employer history; C2 exempt amounts never enter PCB taxable pay.
export function combineEmployerHistory(previous={},current={}){
 const result={};for(const k of ['ytd','epfYtd','pcbYtd','zakatYtd']){
 if(previous[k]==null||previous[k]===''||current[k]==null||current[k]==='')throw Error('Confirm all history amounts, including zero.');
 result[k]=money(amount(previous[k])+amount(current[k]));amount(result[k]);
 }return result;
}
// TP1 helper: current claims plus previously claimed eligible amounts (including TP3 D).
// Voluntary EPF in the RM4,000 bucket is handled separately by payroll; no duplication.
export const TP1_KEYS=['parentCare','parentCheck','equipment','education','upskill','serious','vaccination','dental','checkup','learning','lifestyle','sports','breastfeeding','childcare','sspn','life','prs','medicalInsurance','socso','green','homeInterest','tourism'];
export function tp1Claims({year=2026,prior={},current={},homeBand='none',alimonyPrior=0,alimonyCurrent=0,spouse=false,extraFamily=0}={}){
 if(year!==2026)throw Error('TP1 helper is based on the 2026 form only.');
 const a={},b={};for(const k of TP1_KEYS){a[k]=amount(prior[k]);b[k]=money(a[k]+amount(current[k]));}
 const old=reliefs(year,a,homeBand),next=reliefs(year,b,homeBand);
 const oldAlimony=cap(alimonyPrior,4000),newAlimony=cap(amount(alimonyPrior)+amount(alimonyCurrent),4000);
 if(spouse&&newAlimony)throw Error('Do not combine spouse deduction with alimony in this calculator.');
 return {previous:money(old.total-9000+oldAlimony),total:money(next.total-9000+newAlimony+amount(extraFamily)),additional:money(next.total-old.total+newAlimony-oldAlimony),rows:next.rows.filter(r=>TP1_KEYS.includes(r.id))};
}

// V90: isolated full-year ordinary non-resident forecast, no resident planner transfers.
export function projectNonResident({confirmed=false,year=2026,employmentStart=1,regular,raise=0,raiseMonth=1,bonus=0,bonusMonth=12,profile='foreign',other=0,employerOther=0,lindung='on'}={}){
 if(!confirmed)throw Error('Confirm ordinary non-resident tax status for the entire assessment year.');
 if(!Number.isInteger(employmentStart)||employmentStart<1||employmentStart>12)throw Error('Select a valid employment start month.');
 const rows=Array.from({length:12},(_,i)=>i<employmentStart-1?planMonth({status:'actual',eligibleEpf:0,employerEpf:0,employerSocso:0,employerEis:0,employerOther:0}):null);
 const result=projectPayroll({rows,year,startMonth:employmentStart,regular,raise,raiseMonth,bonus,bonusMonth,profile,other,employerOther,lindung,taxMode:'nonresident'});
 const t=result.summary.combined,tax=nonResidentTax({year,annualIncome:t.taxable,pcb:t.pcb});
 return {...result,tax,afterTaxCash:money(t.net+tax.settlement),zeroMonths:employmentStart-1};
}
export function compareNonResident(options={}){
 const after=projectNonResident(options),before=projectNonResident({...options,raise:0,bonus:0});
 return {before,after,delta:{gross:money(after.summary.combined.gross-before.summary.combined.gross),tax:money(after.tax.tax-before.tax.tax),net:money(after.summary.combined.net-before.summary.combined.net),cash:money(after.afterTaxCash-before.afterTaxCash),employer:money(after.employer.combined.total-before.employer.combined.total)}};
}

// V91: evidence-based residency screening; unknown answers never mean no.
export function residencyScreen({year=2026,days,linked='unknown',history=['unknown','unknown','unknown','unknown'],future='unknown',priorResident='unknown',complete=false}={}){
 if(!RULES[year])throw Error('Unsupported assessment year.');
 if(days===''||days==null)throw Error('Enter days physically present, including partial days.');
 const n=Number(days);if(!Number.isInteger(n)||n<0||n>365)throw Error('Enter whole days from 0 to 365.');
 const valid=x=>['yes','no','unknown'].includes(x);
 if(history.length!==4||![linked,...history,future,priorResident].every(valid))throw Error('Invalid residency answer.');
 const yes=history.filter(x=>x==='yes').length,possible=history.filter(x=>x!=='no').length;
 const tests={a:n>=182?'yes':'no',b:n>=182||n===0?'no':linked,c:n<90||possible<3?'no':yes>=3?'yes':'unknown',d:future==='no'||priorResident==='no'?'no':future==='yes'&&priorResident==='yes'?'yes':'unknown'};
 const matches=Object.keys(tests).filter(k=>tests[k]==='yes');return {tests,matches,status:matches.length?'resident':complete&&Object.values(tests).every(x=>x==='no')?'likely-nonresident':'review'};
}
export function departureRebate({tax,zakat=0,usedTrips=0,trips=[]}={}){
 const t=amount(tax),z=amount(zakat),n=Number(usedTrips);if(!Number.isInteger(n)||n<0||n>2||!Array.isArray(trips)||trips.length>2-n)throw Error('Maximum two eligible lifetime trips.');
 const rates={aseanEconomy:8,otherEconomy:20,aseanOther:50,otherOther:150};
 let total=0;for(const trip of trips){if(!Object.hasOwn(rates,trip.type))throw Error('Select an eligible trip type.');total+=Math.min(amount(trip.paid),rates[trip.type]);}
 const available=money(Math.max(0,t-z)),allowed=money(Math.min(total,available));return {eligible:money(total),allowed,net:money(available-allowed)};
}
export const BATCH_HEADERS=['label','taxMode','profile','startMonth','regular','raise','raiseMonth','bonus','bonusMonth','lindung','otherRelief','other','employerOther'];
export function batchPayroll(entries,year=2026){
 if(!RULES[year]||!Array.isArray(entries)||entries.length>100)throw Error('Use up to 100 employees for YA2025 or YA2026.');
 return entries.map((e,i)=>{const label=String(e.label??'').trim();try{
 if(!label||label.length>80)throw Error('Enter a label (1–80 characters).');
 if(!['resident','nonresident'].includes(e.taxMode))throw Error('Confirm tax mode.');
 const start=Number(e.startMonth);if(!Number.isInteger(start)||start<1||start>12)throw Error('Invalid employment start month.');
 if(e.regular===''||e.regular==null)throw Error('Enter monthly pay, including zero.');
 const options={year,regular:e.regular,raise:e.raise,raiseMonth:Number(e.raiseMonth),bonus:e.bonus,bonusMonth:Number(e.bonusMonth),profile:e.profile,lindung:e.lindung,other:e.other,employerOther:e.employerOther};
 let p,tax,cash;
 if(e.taxMode==='nonresident'){if(amount(e.otherRelief))throw Error('Non-resident relief must be zero.');p=projectNonResident({...options,confirmed:true,employmentStart:start});tax=p.tax.tax;cash=p.afterTaxCash;}
 else{const rows=Array.from({length:12},(_,j)=>j<start-1?planMonth({status:'actual',eligibleEpf:0,employerEpf:0,employerSocso:0,employerEis:0,employerOther:0}):null);p=projectPayroll({...options,rows,startMonth:start,otherRelief:e.otherRelief});const s=p.summary.combined;tax=annualTax(s.taxable,9000+Math.min(4000,s.epf)+Math.min(350,s.socso+s.eis)+amount(e.otherRelief)).net;cash=money(s.net+s.pcb-tax);}
 const s=p.summary.combined;return {label,gross:s.gross,epf:s.epf,socso:s.socso,eis:s.eis,lindung:s.lindung,pcb:s.pcb,net:s.net,tax,cash,employer:p.employer.combined.total};
 }catch(err){return {label:label||`Row ${i+1}`,error:err.message};}});
}

// V91: bounded local XLSX writer (stored ZIP, inline strings, no executable formulas).
const xEnc=new TextEncoder(),xDec=new TextDecoder('utf-8',{fatal:true});
const xEsc=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function xCRC(a){let c=0xffffffff;for(const b of a){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
function xJoin(parts){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let off=0;for(const p of parts){out.set(p,off);off+=p.length;}return out;}
function xZip(files){let offset=0;const locals=[],central=[];for(const [name,content] of Object.entries(files)){const n=xEnc.encode(name),b=xEnc.encode(content),crc=xCRC(b);const h=new Uint8Array(30),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,crc,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);locals.push(h,n,b);const ch=new Uint8Array(46),cv=new DataView(ch.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint32(16,crc,true);cv.setUint32(20,b.length,true);cv.setUint32(24,b.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);central.push(ch,n);offset+=h.length+n.length+b.length;}const c=xJoin(central),end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,Object.keys(files).length,true);ev.setUint16(10,Object.keys(files).length,true);ev.setUint32(12,c.length,true);ev.setUint32(16,offset,true);return xJoin([...locals,c,end]);}
function xCol(i){let s='';for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
export function localWorkbook(sheets){if(!Array.isArray(sheets)||!sheets.length||sheets.length>5)throw Error('Invalid workbook.');const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';const files={};files['[Content_Types].xml']=`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;files['_rels/.rels']=`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;files['xl/workbook.xml']=`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${sheets.map((s,i)=>`<sheet name="${xEsc(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`;files['xl/_rels/workbook.xml.rels']=`<Relationships xmlns="${pkg}">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${rel}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`;sheets.forEach((s,i)=>{files[`xl/worksheets/sheet${i+1}.xml`]=`<worksheet xmlns="${ns}"><sheetData>${s.rows.map((row,r)=>`<row r="${r+1}">${row.map((value,col)=>{const ref=xCol(col)+(r+1);return typeof value==='number'&&Number.isFinite(value)?`<c r="${ref}"><v>${value}</v></c>`:`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xEsc(value??'')}</t></is></c>`;}).join('')}</row>`).join('')}</sheetData></worksheet>`;});return xZip(files);}
// Read only specific XML members; reject multi-disk, ZIP64, encrypted or oversized data.
export async function localWorkbookXML(bytes){const a=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);if(a.length>2_000_000||a.length<22)throw Error('Use an XLSX file below 2 MB.');const d=new DataView(a.buffer,a.byteOffset,a.byteLength),u16=i=>d.getUint16(i,true),u32=i=>d.getUint32(i,true);let e=-1;for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--){if(u32(i)===0x06054b50&&i+22+u16(i+20)===a.length){e=i;break;}}if(e<0||u16(e+4)||u16(e+6)||u16(e+8)!==u16(e+10)||u16(e+10)>1000)throw Error('Unsupported XLSX archive.');let p=u32(e+16),end=p+u32(e+12);if(end!==e)throw Error('Invalid ZIP directory.');const found={};for(let i=0;i<u16(e+10);i++){if(p+46>end||u32(p)!==0x02014b50)throw Error('Invalid ZIP entry.');const n=u16(p+28),next=p+46+n+u16(p+30)+u16(p+32);if(next>end)throw Error('Invalid ZIP name.');const name=xDec.decode(a.slice(p+46,p+46+n));if(['xl/worksheets/sheet1.xml','xl/sharedStrings.xml'].includes(name)){if(Object.hasOwn(found,name))throw Error('Duplicate XLSX member.');const flag=u16(p+8),method=u16(p+10),crc=u32(p+16),size=u32(p+20),raw=u32(p+24),at=u32(p+42);if(flag&1||![0,8].includes(method)||raw>1_000_000||at+30>e||u32(at)!==0x04034b50)throw Error('Unsupported XLSX member.');const start=at+30+u16(at+26)+u16(at+28);if(start+size>e)throw Error('Invalid XLSX data.');let b=a.slice(start,start+size);if(method===8){if(typeof DecompressionStream==='undefined')throw Error('Use a recent Chrome browser to import compressed Excel files.');const reader=new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();const parts=[];let total=0;try{while(true){const r=await reader.read();if(r.done)break;total+=r.value.length;if(total>raw||total>1_000_000)throw Error('Expanded XLSX exceeds declared size.');parts.push(r.value);}}finally{await reader.cancel();}b=xJoin(parts);}if(b.length!==raw||xCRC(b)!==crc)throw Error('Corrupt XLSX member.');const xml=xDec.decode(b);if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('XML declarations are not supported.');found[name]=xml;}p=next;}if(!found['xl/worksheets/sheet1.xml'])throw Error('First template worksheet not found.');return found;}

// V92: explicit column mapping, no inferred employee eligibility or amounts.
export function mapPayrollRows(matrix,mapping,defaults={}){
 if(!Array.isArray(matrix)||!matrix.length||matrix.length>100)throw Error('Choose 1–100 data rows.');
 const required=['label','regular','taxMode','profile','lindung'];
 const columns=Object.values(mapping).filter(v=>v!==null&&v!==undefined);
 if(columns.some(v=>!Number.isInteger(v)||v<0||v>=64)||new Set(columns).size!==columns.length)throw Error('Map each source column only once.');
 for(const k of required)if(mapping[k]==null&&(k==='label'||k==='regular'||!defaults[k]))throw Error('Map or confirm '+k+'.');
 const fallback={startMonth:1,raise:0,raiseMonth:7,bonus:0,bonusMonth:12,otherRelief:0,other:0,employerOther:0,...defaults};
 return matrix.map((r,i)=>Object.fromEntries(BATCH_HEADERS.map(k=>{const raw=mapping[k]==null?fallback[k]:r[mapping[k]];const val=String(raw??'').trim();if(required.includes(k)&&!val)throw Error(`Row ${i+1}: missing ${k}.`);if(['taxMode','profile','lindung'].includes(k))return [k,val];if(k==='label')return [k,val];if(val==='')return [k,fallback[k]??''];if(!/^\d+(?:\.\d+)?$/.test(val))throw Error(`Row ${i+1}: use numeric values for ${k}.`);return [k,Number(val)];})));
}
export function annualTaxWithLevy(income,relief,spouse,zakat,levy=0){const a=annualTax(income,relief,spouse,zakat);const n=amount(levy);if(n>300)throw Error('Confirm eligible departure levy; maximum two trips, RM300 combined.');const used=money(Math.min(a.net,n));return {...a,levy:used,net:money(a.net-used)};}
export function pcbSpecialRebates({priorZakat=0,currentZakat=0,priorLevy=0,currentLevy=0,externalCurrentZakat=0}={}){const a=amount(priorLevy),b=amount(currentLevy);if(a+b>300)throw Error('Eligible lifetime departure levy cannot exceed RM300 for two trips.');return {zakatYtd:money(amount(priorZakat)+a),zakatNow:money(amount(currentZakat)+amount(externalCurrentZakat)+b)};}
export function taxableHistory(gross,exempt=0){const g=amount(gross),e=amount(exempt);if(e>g)throw Error('Exempt remuneration cannot exceed gross remuneration.');return money(g-e);}

// V93: blank overrides use live estimates; a missing unsupported deduction is never treated as zero.
export function resolveEmployee93(suggested,overrides={},extraOverride=''){
 const result={};for(const k of ['epf','socso','eis','lindung']){const value=overrides[k];if(value===undefined||value===''){if(suggested[k]===null||suggested[k]===undefined)throw Error(`Enter actual ${k.toUpperCase()} in Adjust deductions (selected profile needs a manual amount).`);result[k]=amount(suggested[k]);}else result[k]=amount(value);}
 if(extraOverride!==''&&extraOverride!==undefined)result.epfExtra=amount(extraOverride);else if(suggested.epfExtra===0)result.epfExtra=0;else if(suggested.epfExtra!==null&&suggested.epfExtra!==undefined&&result.epf===suggested.epf)result.epfExtra=amount(suggested.epfExtra);else if(result.epf===0)result.epfExtra=0;else throw Error('Confirm additional-pay EPF in PCB settings (enter zero if none).');
 if(result.epfExtra>result.epf)throw Error('Additional EPF cannot exceed total current-month EPF.');return result;
}
