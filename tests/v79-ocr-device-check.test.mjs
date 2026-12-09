import test from 'node:test';
import assert from 'node:assert/strict';
import {assessOCRCheck,OCR_CHECK_ROWS} from '../public/sample-tally/ocr-check-core.mjs';
const text=OCR_CHECK_ROWS.map(r=>`Name: ${r.n}\nBarcode: ${r.b}`).join('\n');
test('fictional test requires exact names, leading zero codes, order and no warnings',()=>{assert.deepEqual(assessOCRCheck(text),{passed:true,matched:3,expected:3,recognised:3,warnings:0});for(const bad of [text.replace('000137','137'),text.replace('Alex Tan','Alex Lim'),text.replace('000284','000137'),text+'\nName: Extra\nBarcode: 000111',text+'\nUnclear correction',text.split('\n').slice(2).join('\n'),text.split('\n').slice(2).concat(text.split('\n').slice(0,2)).join('\n')])assert.equal(assessOCRCheck(bad).passed,false);});

test('screening table smoke test requires exact rows and ignores other screening columns',()=>{const table='Blood  Name  Barcode  Urine\n'+OCR_CHECK_ROWS.map(r=>`Yes  ${r.n}  ${r.b}  Yes`).join('\n');assert.equal(assessOCRCheck(table).passed,true);assert.equal(assessOCRCheck(table.replace('000284','000137')).passed,false);assert.equal(assessOCRCheck(table.replace('Barcode','LCE')).passed,false);});
