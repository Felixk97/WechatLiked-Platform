import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveEmployee93,employeeDeductions} from '../finance/engine.mjs';
const d=salary=>employeeDeductions({epfRegular:salary,socsoWage:salary,lindungWage:salary});
test('live salary change updates blank deductions',()=>{assert.equal(resolveEmployee93(d(5000)).epf,550);assert.equal(resolveEmployee93(d(6000)).epf,660);});
test('manual override including zero persists',()=>{assert.equal(resolveEmployee93(d(6000),{epf:'600',socso:'0'}).epf,600);assert.equal(resolveEmployee93(d(6000),{socso:'0'}).socso,0);});
test('unsupported contribution requires an actual amount',()=>{assert.throws(()=>resolveEmployee93({...d(5000),epf:null}),/Enter actual EPF/);assert.equal(resolveEmployee93({...d(5000),epf:null},{epf:'550'}).epf,550);});
test('additional EPF auto split follows scheduled values',()=>{const s=employeeDeductions({epfRegular:5000,epfAdditional:5000,socsoWage:5000});assert.equal(resolveEmployee93(s).epfExtra,550);assert.throws(()=>resolveEmployee93(s,{epf:'1000'}),/Confirm additional-pay EPF/);assert.equal(resolveEmployee93(s,{epf:'1000'},'500').epfExtra,500);});
test('additional EPF cannot exceed total',()=>assert.throws(()=>resolveEmployee93(d(5000),{},'600'),/cannot exceed/));
