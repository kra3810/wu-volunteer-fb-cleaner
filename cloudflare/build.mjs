import {build} from 'esbuild';
import {mkdir,copyFile,readdir,cp,rm,readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=dirname(fileURLToPath(import.meta.url)),root=resolve(dir,'..');
const vendor=resolve(root,'ai/vendor');
await mkdir(vendor,{recursive:true});
await build({entryPoints:{'device-runtime':resolve(dir,'device-runtime.mjs'),'device-worker':resolve(dir,'device-worker.mjs')},outdir:vendor,bundle:true,format:'esm',platform:'browser',target:'es2022',splitting:true,minify:true,legalComments:'external'});
const stage=resolve(dir,'public');
await rm(stage,{recursive:true,force:true});await mkdir(resolve(stage,'ai'),{recursive:true});await mkdir(resolve(stage,'supabase'),{recursive:true});
await copyFile(resolve(root,'index.html'),resolve(stage,'index.html'));
for(const f of ['data.js','search.js','raw.js','history.js','sidebar.js','sidebar.css','lite.js','device.js'])await copyFile(resolve(root,'ai',f),resolve(stage,'ai',f));
await cp(vendor,resolve(stage,'ai/vendor'),{recursive:true});
for(const f of ['config.js','legacy-adapter.js']){
 const src=resolve(root,'supabase',f);
 const contents=await readFile(src,'utf8');
 if(/sb_secret_|service_role\s*[:=]/i.test(contents))throw Error('Refusing to stage possible secret in '+f);
 await copyFile(src,resolve(stage,'supabase',f));
}
await mkdir(resolve(stage,'asset'),{recursive:true});
for(const f of await readdir(resolve(root,'asset'),{withFileTypes:true}))if(f.isFile()&&/\.(?:png|jpg|jpeg|webp|svg|ico|gif|woff2|css)$/i.test(f.name))await copyFile(resolve(root,'asset',f.name),resolve(stage,'asset',f.name));
console.log('Built WebLLM and allowlisted static assets in cloudflare/public');

