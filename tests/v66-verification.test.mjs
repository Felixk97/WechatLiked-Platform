import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
test('all native pivot exports and visual Word conversion respect their matching published feature switches',async()=>{
 const s=await readFile(new URL('../public/studio/studio.mjs',import.meta.url),'utf8');
 const map=s.match(/const features=(\{[^\n]+\});/)[1];const check=s.match(/const featureDisabled=id=>[^;]+;/)[0];
 for(const enabled of [true,false]){const ctx={offlineHost:false,policy:{features:{toolsExcelPivot:enabled,toolsExcelFormula:!enabled,toolsPdfExtract:enabled}}};vm.createContext(ctx);vm.runInContext(`const features=${map};${check} globalThis.disabled=featureDisabled;`,ctx);for(const id of ['native-pivot','native-matrix','native-multi','native-multi-matrix','visual-word','pivot-run','matrix-run','layout-word','pdf-word'])assert.equal(ctx.disabled(id),!enabled,id);assert.equal(ctx.disabled('formula-run'),enabled);}
});
