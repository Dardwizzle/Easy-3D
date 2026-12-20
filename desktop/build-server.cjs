const esbuild=require('esbuild'); const fs=require('fs');
fs.mkdirSync('desktop-build',{recursive:true});
esbuild.buildSync({entryPoints:['server.ts'],outfile:'desktop-build/server.mjs',bundle:true,platform:'node',format:'esm',target:'node22',external:['vite'],banner:{js:"import {createRequire as __cr} from 'node:module';const require=__cr(import.meta.url);"}});
