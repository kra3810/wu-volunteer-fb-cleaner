import { CreateWebWorkerMLCEngine, prebuiltAppConfig } from '@mlc-ai/web-llm';
const MODEL='Qwen2.5-1.5B-Instruct-q4f16_1-MLC';
let worker=null,engine=null,loading=null,epoch=0;
export function stop(){epoch++;worker?.terminate();worker=null;engine=null;loading=null}
async function getEngine(progress){
 if(engine)return engine;
 if(loading)return loading;
 if(!prebuiltAppConfig.model_list.some(m=>m.model_id===MODEL))throw Error('ไม่พบโมเดลที่กำหนดไว้ใน WebLLM');
 const id=epoch;
 worker=new Worker(new URL('./device-worker.js',import.meta.url),{type:'module'});
 loading=CreateWebWorkerMLCEngine(worker,MODEL,{initProgressCallback:r=>progress?.(Math.max(0,Math.min(100,Math.round(r.progress*100))),r.text)});
 try{const value=await loading;if(id!==epoch)throw Error('ยกเลิกการโหลดโมเดล');engine=value;return value}catch(e){if(id===epoch)stop();throw e}finally{if(id===epoch)loading=null}
}
export async function generate(messages,progress){
 const e=await getEngine(progress);
 const result=await e.chat.completions.create({messages,temperature:0,max_tokens:180});
 return result.choices[0]?.message?.content||'';
}