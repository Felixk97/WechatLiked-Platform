import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {employeeEPFForProfile,employeeEPFByRate,lindung24Employee,employeeDeductions} from '../finance/engine.mjs';

for (const [profile,wage,expected] of [
  ['standard',3250,359],
  ['malaysian-60',3250,0],
  ['legacy-60',3250,180],
  ['legacy-60',6710.8,374],
  ['foreign-2',1751,36],
  ['foreign-2',1750,35]
]) test(`EPF profile ${profile} at RM${wage}`,()=>assert.equal(employeeEPFForProfile(wage,profile),expected));

test('11% and 5.5% wage-band profiles require manual values above RM20,000',()=>{
  assert.equal(employeeEPFForProfile(20000.01,'standard'),null);
  assert.equal(employeeEPFForProfile(20000.01,'legacy-60'),null);
  assert.equal(employeeEPFByRate(3250,.055),180);
});

test('foreign-member 2% EPF rounds each employee contribution up to a whole ringgit',()=>{
  assert.equal(employeeEPFForProfile(1751,'foreign-2'),36);
  assert.equal(employeeEPFForProfile(1750,'foreign-2'),35);
  assert.equal(employeeEPFForProfile(20000.01,'foreign-2'),401);
});

for (const [wage,expected] of [
  [0,0],[30,.20],[30.01,.30],[50,.30],[50.01,.50],[70,.50],[70.01,.65],
  [100,.65],[100.01,.90],[140,.90],[140.01,1.25],[200,1.25],[200.01,1.85],
  [3250,24.35],[6000,44.65],[9000,44.65]
]) test(`LINDUNG 24 JAM Phase 1 schedule at RM${wage}`,()=>assert.equal(lindung24Employee(wage),expected));


test('LINDUNG Phase 1 employee table matches all 64 published wage bands',()=>{
  const values=[.20,.30,.50,.65,.90,1.25,1.85,2.65,3.35,4.15,4.85,5.65,6.35,7.15,7.85,8.65,9.35,10.15,10.85,11.65,12.35,13.15,13.85,14.65,15.35,16.15,16.85,17.65,18.35,19.15,19.85,20.65,21.35,22.15,22.85,23.65,24.35,25.15,25.85,26.65,27.35,28.15,28.85,29.65,30.35,31.15,31.85,32.65,33.35,34.15,34.85,35.65,36.35,37.15,37.85,38.65,39.35,40.15,40.85,41.65,42.35,43.15,43.85,44.65];
  const upper=[30,50,70,100,140,200,...Array.from({length:58},(_,i)=>(i+3)*100)];
  assert.equal(values.length,64);assert.equal(upper.length,64);
  upper.forEach((w,i)=>assert.equal(lindung24Employee(w),values[i],`wage band upper limit ${w}`));
});

test('profile-aware employee deduction bundle separates SOCSO, EIS and LINDUNG',()=>{
  assert.deepEqual(employeeDeductions({epfRegular:3250,epfAdditional:500,socsoWage:3250,eisWage:3250,lindungWage:3250,epfProfile:'standard',socsoCategory:'first',eisEligibility:'eligible',lindungStatus:'on'}),{
    epf:414,epfExtra:55,socso:16.25,eis:6.5,lindung:24.35
  });
});

test('Malaysian 60+ profile can have zero employee EPF and second-category SOCSO',()=>{
  assert.deepEqual(employeeDeductions({epfRegular:3250,socsoWage:3250,eisWage:3250,lindungWage:3250,epfProfile:'malaysian-60',socsoCategory:'second',eisEligibility:'not-eligible',lindungStatus:'on'}),{
    epf:0,epfExtra:0,socso:0,eis:0,lindung:24.35
  });
});

test('manual categories return null instead of inventing contribution amounts',()=>{
  assert.deepEqual(employeeDeductions({epfProfile:'manual',socsoCategory:'manual',eisEligibility:'manual',lindungStatus:'manual'}),{
    epf:null,epfExtra:null,socso:null,eis:null,lindung:null
  });
});

test('unknown contribution profile and negative wage are rejected',()=>{
  assert.throws(()=>employeeEPFForProfile(100,'unknown'));
  assert.throws(()=>lindung24Employee(-1));
  assert.throws(()=>employeeDeductions({socsoCategory:'unknown'}));
});

test('V83 UI exposes employee profile controls and current official contribution references',()=>{
  const page=readFileSync(new URL('../finance/page.html',import.meta.url),'utf8');
  const ui=readFileSync(new URL('../finance/ui.js',import.meta.url),'utf8');
  assert.match(page,/id="workerType"/);
  assert.match(page,/value="local-new"/);
  assert.match(page,/id="epfProfile"/);
  assert.match(page,/id="socsoCategory"/);
  assert.match(page,/id="eisEligibility"/);
  assert.match(page,/id="lindungStatus"/);
  assert.match(page,/Act_A1788/);
  assert.match(page,/frequently-asked-question/);
  assert.match(page,/FAQ_LINDUNG24Jam_v_2\.3/);
  assert.match(page,/non-malaysian-citizen-employees/);
  assert.match(ui,/employeeDeductions/);
  assert.match(ui,/LINDUNG 24 JAM remains mandatory/);
});
