import test from 'node:test';
import assert from 'node:assert/strict';
import {planWorkingExtendedSeries as plan} from '../public/studio/report-workbook.mjs';
const seq=(a,b,kind,rest='')=>plan([['Header'],[a],[b],[rest],['']],new Map(),'A2:A5','down',kind).changes.map(x=>x.value);
test('decimal series use exact fixed-point steps and preserve precision',()=>{
 assert.deepEqual(seq('0.10','0.20','decimal'),['0.30','0.40']);
 assert.deepEqual(seq('1.5','0.25','decimal'),['-1.00','-2.25']);
 assert.deepEqual(plan([['a','b','c','d'],['1.00','1.25','','']],new Map(),'A2:D2','right','decimal').changes.map(x=>x.value),['1.50','1.75']);
 assert.throws(()=>seq('001','002','decimal'),/leading zeroes/);
 assert.throws(()=>seq('1.1234567','2','decimal'),/decimal digits/);
 assert.throws(()=>seq('1','2','decimal','occupied'),/blank/);
});
test('calendar series use UTC day intervals, validate leap dates and protect formula cells',()=>{
 assert.deepEqual(seq('2028-02-28','2028-02-29','date'),['2028-03-01','2028-03-02']);
 assert.deepEqual(seq('2026-12-31','2027-01-07','date'),['2027-01-14','2027-01-21']);
 assert.deepEqual(seq('2026-03-02','2026-03-01','date'),['2026-02-28','2026-02-27']);
 assert.throws(()=>seq('2026-02-29','2026-03-01','date'),/valid calendar/);
 assert.throws(()=>seq('9999-12-30','9999-12-31','date'),/supported years/);
 assert.throws(()=>plan([['a'],['2026-01-01'],['2026-01-02'],['']],new Map([['3:0','=1']]),'A2:A4','down','date'),/formulas/);
});
