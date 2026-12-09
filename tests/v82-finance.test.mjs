import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../finance/page.html', import.meta.url), 'utf8');
const built = await readFile(new URL('../public/finance/index.html', import.meta.url), 'utf8');

test('100 percent child relief tooltip is present and accessible', () => {
  assert.match(page, /aria-describedby="tip100"/);
  assert.match(page, /id="tip100" role="tooltip"/);
  assert.match(page, /full child deduction is legally available to you/);
  assert.match(page, /wife under the required return conditions/);
});

test('50 percent child relief tooltip explains the statutory sharing condition', () => {
  assert.match(page, /aria-describedby="tip50"/);
  assert.match(page, /id="tip50" role="tooltip"/);
  assert.match(page, /two or more individuals are each legally entitled/);
  assert.match(page, /divorced parents who both support the child/);
  assert.match(page, /subsection 48\(4\)/);
});

test('tooltips support hover and keyboard or touch focus', () => {
  assert.match(page, /\.tip-wrap:hover \.tip-content/);
  assert.match(page, /\.tip-wrap:focus-within \.tip-content/);
  assert.match(page, /\.tip-trigger:focus-visible/);
});

test('YA2027 is clearly marked as not automatically updated or calculated', () => {
  assert.match(page, /YA2027 update:/);
  assert.match(page, /calculates YA2025 and YA2026 only/);
  assert.match(page, /does not update itself/);
  assert.match(built, /YA2027 update:/);
});

test('official HASiL child relief ruling is linked in the sources section', () => {
  assert.match(page, /20261104-KU-5_Pencukaian-Individu-Bermastatutin-Bahagian-I-Hadiah-Atau-Sumbangan-Dan-Potongan-Yang-Dibenarkan\.pdf/);
});
