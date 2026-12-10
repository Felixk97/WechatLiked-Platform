import {rm} from 'node:fs/promises';
await import('./vendor.mjs');
await rm('public/studio',{recursive:true,force:true});
