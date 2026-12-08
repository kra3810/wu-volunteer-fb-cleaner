import { CreateWebWorkerMLCEngine, prebuiltAppConfig } from '@mlc-ai/web-llm';
export const MODEL='Qwen3-4B-q4f16_1-MLC';
let worker=null,engine=null,loading=null,epoch=0,cancel=null;
export function stop(){epoch++;cancel?.(new DOMException('ยกเลิก','AbortError'));cancel=null;worker?.terminate();worker=null;engine=null;loading=null}
async function getEngine(progress){
 if(engine)return engine;
 if(loading)return loading;
 const entry=prebuiltAppConfig.model_list.find(m=>m.model_id===MODEL);
 if(!entry)throw Error('ไม่พบโมเดลที่กำหนดไว้ใน WebLLM');
 const id=epoch;
 worker=new Worker(new URL('./device-worker.js?v=json-schema-20261208',import.meta.url),{type:'module'});
 const failed=new Promise((_,reject)=>{cancel=reject;worker.addEventListener('error',e=>reject(Error('Web Worker: '+(e.message||'เริ่มทำงานไม่สำเร็จ'))),{once:true})});
 const w=worker;
 let latestDownload='',weightProgress=null,uploading=false;
 const showWeights=()=>{if(!weightProgress)return;const r=weightProgress;progress?.(Math.min(100,r.bytes/r.total*100),'ดาวน์โหลด '+(r.bytes/1e6).toFixed(1)+' / '+(r.total/1e6).toFixed(1)+' MB · '+r.completed+'/'+r.count+' ไฟล์เสร็จ');};
 w.addEventListener('message',e=>{
  if(e.data?.kind==='wu-model-download'){
   latestDownload=e.data.file+' · '+e.data.phase+' ('+e.data.attempt+'/3)';
   if(!weightProgress)progress?.(null,latestDownload);
  }else if(e.data?.kind==='wu-weight-progress'&&!uploading){weightProgress=e.data;showWeights()}
  else if(e.data?.kind==='wu-cache-progress'){const r=e.data;progress?.(r.checked/r.total*100,'ตรวจไฟล์ในแคช '+r.checked+'/'+r.total+' · สมบูรณ์ '+r.valid+' · ต้องโหลดใหม่ '+r.removed);}
 });

 const probe=new Promise((resolve,reject)=>{
  const done=()=>{clearTimeout(timer);w.removeEventListener('message',receive)};
  const receive=e=>{if(e.data?.kind!=='wu-gpu-probe-result')return;done();e.data.ok?resolve():reject(Error(e.data.error||'Web Worker GPU check failed'))};
  const timer=setTimeout(()=>{done();reject(Error('ตรวจ GPU ใน Web Worker เกินเวลาที่กำหนด'))},15000);
  w.addEventListener('message',receive);w.postMessage({kind:'wu-gpu-probe'});
 });
 loading=Promise.race([(async()=>{
  progress?.(0,'ตรวจ GPU ภายใน Web Worker');
  await probe;
  if(id!==epoch)throw new DOMException('ยกเลิก','AbortError');
  progress?.(0,'ตรวจความสมบูรณ์ของไฟล์ในแคช');
  await new Promise((resolve,reject)=>{
   const receive=e=>{if(e.data?.kind!=='wu-cache-result')return;w.removeEventListener('message',receive);e.data.ok?resolve():reject(Error(e.data.error||'ตรวจแคชไม่สำเร็จ'))};
   w.addEventListener('message',receive);w.postMessage({kind:'wu-cache-check'});
  });
  if(id!==epoch)throw new DOMException('ยกเลิก','AbortError');
  progress?.(0,'เตรียมดาวน์โหลดไฟล์โมเดล');
  return await CreateWebWorkerMLCEngine(w,MODEL,{appConfig:{...prebuiltAppConfig,model_list:[entry]},initProgressCallback:r=>{
   if(/Loading model from cache|loading model onto|loading weights/i.test(r.text||'')){
    uploading=true;progress?.(Math.max(0,Math.min(100,r.progress*100)),'กำลังโหลดน้ำหนักโมเดลเข้า GPU');
   }else if(!weightProgress&&!uploading){progress?.(Math.max(0,Math.min(100,r.progress*100)),r.text)}
  }});
 })(),failed]);
 try{const value=await loading;if(id!==epoch)throw new DOMException('ยกเลิก','AbortError');engine=value;return value}catch(e){if(id===epoch)stop();const detail=String(e?.message||e);throw Error(detail+(latestDownload?" | ล่าสุด: "+latestDownload:""))}finally{if(id===epoch){loading=null;cancel=null}}
}
export async function prepare(progress){await getEngine(progress);return MODEL}
export async function generate(messages,{progress,onToken,json=false,maxTokens=600}={}){
 const e=await getEngine(progress);
 const id=epoch;
 const run=async()=>{
  const request={messages,stream:true,temperature:0.1,max_tokens:maxTokens,extra_body:{enable_thinking:false}};
  // WebLLM 0.2.89 compileJSONSchema expects a JSON-encoded STRING.
  // The Agent still validates every tool and argument before execution.
  const schema=JSON.stringify({type:'object',properties:{calls:{type:'array',minItems:1,maxItems:3,items:{type:'object',additionalProperties:true}}},required:['calls'],additionalProperties:false});
  let stream;
  try{
   stream=await e.chat.completions.create(json?{...request,response_format:{type:'json_object',schema}}:request);
  }catch(err){
   // If this browser's grammar compiler is unsupported, use the same
   // local model with prompt-based JSON and the same strict plan validator.
   if(!json||!/GrammarMatcherInitError|grammar matcher|Cannot pass non-string to std::string/i.test(String(err?.message||err)))throw err;
   stream=await e.chat.completions.create(request);
  }
  let text='',finish=null;
  for await(const chunk of stream){
   if(id!==epoch)throw new DOMException('ยกเลิก','AbortError');
   text+=chunk.choices[0]?.delta?.content||'';finish=chunk.choices[0]?.finish_reason||finish;
   onToken?.(text);
  }
  if(finish==='length')throw Error('โมเดลตอบเกินขอบเขต Token ของงานนี้');
  if(!text.trim())throw Error('โมเดลไม่ส่งคำตอบ');
  return text.trim();
 };
 try{return await Promise.race([run(),new Promise((_,reject)=>{cancel=reject})])}
 catch(e){if(id===epoch)stop();throw (typeof e==="string"?Error(e):e)}
 finally{if(id===epoch)cancel=null}
}
