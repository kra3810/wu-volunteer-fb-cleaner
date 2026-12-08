import {Wllama} from '@wllama/wllama';
import {createSHA256} from 'hash-wasm';
import {MODEL,SIZE,SHA256,PATH} from './gguf-model.mjs';
const abortError=()=>new DOMException('ยกเลิก','AbortError');
const noop=()=>{};
export async function verifyGGUF(blob,size,hash,{signal,progress=noop}={}){
 if(!blob||blob.size!==size)return false;
 const h=await createSHA256();
 const reader=blob.stream().getReader();let loaded=0,last=0;
 try{
  while(true){
   if(signal?.aborted)throw abortError();
   const {done,value}=await reader.read();if(done)break;
   h.update(value);loaded+=value.byteLength;
   if(Date.now()-last>200){last=Date.now();progress(loaded/size*100,'ตรวจ SHA-256 '+(loaded/1e6).toFixed(1)+' / '+(size/1e6).toFixed(1)+' MB')}
  }
  return loaded===size&&h.digest('hex')===hash;
 }finally{await reader.cancel().catch(noop);reader.releaseLock()}
}
export function createRuntime({url=new URL(PATH,location.origin).href,size=SIZE,hash=SHA256,makeEngine=()=>new Wllama({default:new URL('./wllama.wasm',import.meta.url).href},{allowOffline:true,suppressNativeLog:true,logger:{debug:noop,log:noop,warn:noop,error:noop}})}={}){
 let engine=null,active=null,loading=null,ready=false,epoch=0,cleanup=Promise.resolve(),threads=0;
 function stop(){
  epoch++;ready=false;threads=0;active?.abort();active=null;loading=null;
  const old=engine;engine=null;
  if(old)cleanup=cleanup.then(()=>old.exit()).catch(noop);
 }
 async function prepare(progress=noop){
  if(ready)return MODEL;
  if(loading)return loading;
  const id=epoch,controller=new AbortController();active=controller;
  const check=()=>{if(id!==epoch||controller.signal.aborted)throw abortError()};
  loading=(async()=>{
   await cleanup;check();
   const e=makeEngine();engine=e;
   e.setCompat({wasm:new URL('./wllama-compat.wasm',import.meta.url).href});
   const cache=e.cacheManager;
   // Let wllama inspect partial-download metadata first: a preallocated file
   // can have the final length even though some ranges have not arrived.
   const fetchAndCheck=async()=>{
    check();progress(0,'ตรวจแคชหรือดาวน์โหลดโมเดล GGUF');
    await cache.download(url,{signal:controller.signal,retries:5,connections:2,progressCallback:({loaded})=>{
     check();progress(Math.min(100,loaded/size*100),'ดาวน์โหลด '+(loaded/1e6).toFixed(1)+' / '+(size/1e6).toFixed(1)+' MB');
    }});
    check();const blob=await cache.open(url);
    progress(0,'ตรวจความสมบูรณ์ของไฟล์โมเดล');
    if(!await verifyGGUF(blob,size,hash,{signal:controller.signal,progress})){
     await cache.delete(url);throw Error('ไฟล์ GGUF มีขนาดหรือ SHA-256 ไม่ตรง กรุณาลองโหลดโมเดลใหม่');
    }
    return blob;
   };
   const blob=navigator.locks?.request?await navigator.locks.request('wu-ai-gguf-'+hash,{signal:controller.signal},fetchAndCheck):await fetchAndCheck();
   check();progress(null,'กำลังเตรียมโมเดลในหน่วยความจำ CPU');
   await e.loadModel([blob],{n_gpu_layers:0,n_ctx:4096,n_batch:128,n_ubatch:64,n_threads:globalThis.crossOriginIsolated?Math.max(1,Math.min(4,Math.floor((navigator.hardwareConcurrency||2)/2))):1,reasoning:false,default_template_kwargs:{enable_thinking:false}});
   check();threads=e.getNumThreads();ready=true;progress(100,'พร้อมใช้งาน · CPU '+threads+' threads');return MODEL;
  })();
  try{return await loading}catch(e){if(id===epoch)stop();throw e}
  finally{if(id===epoch){loading=null;active=null}}
 }
 async function generate(messages,{progress,onToken,json=false,maxTokens=600}={}){
  await prepare(progress);const e=engine,id=epoch;
  const request={messages,stream:true,temperature:0.1,max_tokens:maxTokens,cache_prompt:true,chat_template_kwargs:{enable_thinking:false}};
  // Use the same model for planning and answers. The existing Agent validates all JSON before executing tools.
  const stream=await e.createChatCompletion(request);
  let text='',finish=null;const started=performance.now();let lastPaint=0;
  for await(const chunk of stream){
   if(id!==epoch)throw abortError();
   const c=chunk.choices?.[0];text+=c?.delta?.content||'';finish=c?.finish_reason||finish;if(performance.now()-lastPaint>500){lastPaint=performance.now();progress?.(null,'CPU '+threads+' threads · '+((performance.now()-started)/1000).toFixed(1)+' วินาที · กำลังประมวลผล');}
   onToken?.(text);
  }
  if(id!==epoch)throw abortError();
  if(finish==='length'&&!json)throw Error('โมเดลตอบเกินขอบเขต Token ของงานนี้');
  if(!text.trim())throw Error('โมเดลไม่ส่งคำตอบ');
  return text.trim();
 }
 return {prepare,generate,stop,ready:()=>ready,threads:()=>threads};
}
let instance;
const getInstance=()=>instance??=createRuntime();
export const prepare=(...args)=>getInstance().prepare(...args),generate=(...args)=>getInstance().generate(...args),stop=()=>instance?.stop();

export const threads=()=>instance?.threads()||0;
