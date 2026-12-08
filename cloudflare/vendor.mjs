import {mkdir,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..','asset','vendor');
const assets=[
 ['supabase.js','https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.min.js','7e292638db9d08dad58ec85c3f00f7162bf6457f5c31ff3cbbedabf80721bc8d'],
 ['tailwind.js','https://cdn.tailwindcss.com/3.4.17','176e894661aa9cdc9a5cba6c720044cbbf7b8bd80d1c9a142a7c24b1b6c50d15'],
 ['xlsx.js','https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js','c9506197caf809a075b6dee1da0d36fb19da7158ffe8a88e7b0c96c5d8623c99']
];
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function ensureVendor(){
 await mkdir(root,{recursive:true});
 for(const [name,url,expected] of assets){
  const path=resolve(root,name);
  let existing;
  try{existing=await readFile(path)}catch(e){if(e.code!=='ENOENT')throw e}
  if(existing){
   if(sha(existing)!==expected)throw Error('Vendor checksum mismatch: '+name);
   continue;
  }
  const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Vendor download failed: '+name+' HTTP '+response.status);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(sha(bytes)!==expected)throw Error('Downloaded vendor checksum mismatch: '+name);
  const tmp=path+'.download';
  try{await writeFile(tmp,bytes,{flag:'wx'});await rename(tmp,path)}catch(e){await unlink(tmp).catch(()=>{});throw e}
 }
}
