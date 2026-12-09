import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSettings,readWorkspace,DEFAULT_SETTINGS} from '../netlify/lib/workspace.mjs';
const mock = values => ({get:async key=>values[key]});
test('legacy apps preserved with uniform defaults',async()=>{const apps=[{id:'a',name:'Existing'}];assert.deepEqual(await readWorkspace(mock({apps})),{apps,settings:DEFAULT_SETTINGS});});
test('published config wins over legacy',async()=>{const apps=[{id:'b'}];const settings={...DEFAULT_SETTINGS,theme:'dark',maxTabs:4};assert.deepEqual(await readWorkspace(mock({apps:[{id:'a'}],'workspace-v14':{apps,settings}})),{apps,settings});});
test('invalid preferences normalized and personal keys ignored',()=>{assert.deepEqual(normalizeSettings({theme:'auto',layout:'bad',maxTabs:99,favorites:['a']}),DEFAULT_SETTINGS);});
test('empty published list stays empty',async()=>{assert.deepEqual((await readWorkspace(mock({apps:[{id:'a'}],'workspace-v14':{apps:[],settings:{}}}))).apps,[]);});
test('tool visibility is shared, false preserved',()=>{const s=normalizeSettings({toolsImage:false,toolsAI:false,toolsPdf:'false'});assert.equal(s.toolsImage,false);assert.equal(s.toolsAI,false);assert.equal(s.toolsPdf,true);});

test('administrator privacy and status settings are validated',()=>{const s=normalizeSettings({privacyMode:'restricted',idleMinutes:10,statusChecks:true});assert.equal(s.privacyMode,'restricted');assert.equal(s.idleMinutes,10);assert.equal(s.statusChecks,true);assert.equal(normalizeSettings({privacyMode:'bogus',idleMinutes:0,statusChecks:'true'}).privacyMode,'standard');});

import {configurationEvent} from '../netlify/lib/workspace.mjs';
test('configuration history contains only counts and names of changed setting fields',()=>{const before={apps:[{id:'a',name:'Private app'}],settings:normalizeSettings({})},after={apps:[{id:'b',name:'Another app'}],settings:normalizeSettings({toolsPdfExtract:false,announcement:'Example private text'})};const e=configurationEvent(before,after,new Date('2026-01-01T00:00:00Z'));assert.equal(e.added,1);assert.equal(e.removed,1);assert.equal(e.edited,0);assert.equal(e.reordered,true);assert.ok(e.settings.includes('toolsPdfExtract'));assert.ok(!JSON.stringify(e).includes('Private'));assert.ok(!JSON.stringify(e).includes('Example'));});
test('shared design branding validates colour and bounds text without altering unrelated settings',()=>{const s=normalizeSettings({brandName:'  Test Brand ',brandColor:'#AABBCC',brandTagline:'x'.repeat(200)});assert.equal(s.brandName,'Test Brand');assert.equal(s.brandColor,'#aabbcc');assert.equal(s.brandTagline.length,140);assert.equal(s.toolsDesign,true);assert.equal(normalizeSettings({brandColor:'url(https://example.test)',brandName:' '}).brandColor,DEFAULT_SETTINGS.brandColor);});

test('cloud image AI requires explicit administrator opt-in',()=>{assert.equal(normalizeSettings({toolsAI:true}).toolsOnlineAI,false);assert.equal(normalizeSettings({toolsOnlineAI:true}).toolsOnlineAI,true);assert.equal(normalizeSettings({toolsOnlineAI:'true'}).toolsOnlineAI,false);});
