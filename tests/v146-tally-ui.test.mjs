import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../public/sample-tally/index.html',import.meta.url),'utf8');
const app=readFileSync(new URL('../public/sample-tally/app.js',import.meta.url),'utf8');
test('event stats remain in Stats; cross-event overview is separately in Setup',()=>{const stats=html.slice(html.indexOf('<section id="stats"'),html.indexOf('<section id="setup"'));assert.match(stats,/id="statsEvent"/);assert.doesNotMatch(stats,/id="overviewPanel"/);assert.match(html.slice(html.indexOf('<section id="setup"')), /id="overviewPanel"/);assert.match(app,/if \(t === 'stats'\) renderStats\(\)/);assert.match(app,/if\(t!=='setup'\)clearOverview\(\)/);assert.match(app,/\$\('#statsEvent'\)\.textContent=batch\?/);});
test('barcode camera capture only fills draft; received defaults to checked and stale saves are blocked',()=>{assert.match(app,/\$\('#regNew'\)\.value=bc;status\.textContent='Barcode detected\. Review and save\.'/);assert.match(app,/\$\('#regrcv'\)\.checked=true;/);assert.match(app,/if\(regSaving\|\|regContext!==requestedContext\)return/);assert.match(app,/markReceived:\$\('#regrcv'\)\.checked/);});
