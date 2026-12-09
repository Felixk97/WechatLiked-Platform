import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const engine=(await readFile('finance/engine.mjs','utf8')).replace(/^export /gm,'');
const ui=await readFile('finance/ui.js','utf8');const script=(engine+'\n'+ui).replaceAll('\r\n','\n');if(/<\/script/i.test(script))throw Error('Unsafe script closing tag');
const hash=createHash('sha256').update(script).digest('base64');
const page=(await readFile('finance/page.html','utf8')).replace('__HASH__',hash).replace('__SCRIPT__',()=>script);
await mkdir('public/finance',{recursive:true});await writeFile('public/finance/index.html',page);console.log('Built standalone local finance calculator.');
