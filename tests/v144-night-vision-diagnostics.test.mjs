import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visionReadFailure} from '../public/sample-tally/vision-core.mjs';
test('local vision diagnostics use fixed public phases only',()=>{
 for(const stage of ['image validation','image decoding','image preparation','model preprocessing','model generation','model output decoding','table validation'])
  assert.equal(visionReadFailure(stage),'Local vision recognition failed at '+stage+'. Try OCR or a clearer smaller photo.');
 for(const supplied of ['FICTITIOUS PRIVATE RAW 000317','__proto__',{},undefined])
  assert.equal(visionReadFailure(supplied),'Local vision recognition failed at analysis. Try OCR or a clearer smaller photo.');
});
