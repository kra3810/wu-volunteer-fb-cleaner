/* Same-origin authenticated API; no local model, no provider key in browser. */
(()=>{
'use strict';
let controller=null,ready=false,lastModel='',models=[],identifiedAllowed=false;
async function call(path,body,signal){
 const response=await fetch('/api/runtime-'+path,{method:body?'POST':'GET',credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal,cache:'no-store'});
 let result;try{result=await response.json()}catch{throw Error('เซิร์ฟเวอร์ AI ไม่ตอบกลับเป็นข้อมูลที่ถูกต้อง')}
 if(!response.ok){const error=Error(typeof result.detail==='string'?result.detail:'เซิร์ฟเวอร์ AI ไม่พร้อม (HTTP '+response.status+')');error.status=response.status;error.reasons=Array.isArray(result.reasons)?result.reasons:[];throw error;}
 return result;
}
async function prepare(progress){
 progress?.(null,'ตรวจสอบโมเดลที่ผ่านการทดสอบ');
 const result=await call('status');
 if(!result.ready||!Array.isArray(result.models)||!result.models.length)throw Error('ยังไม่มีโมเดลที่ผ่านการทดสอบ');
 models=result.models;identifiedAllowed=result.identified_allowed===true;ready=true;progress?.(null,'พร้อมใช้ API · '+models.length+' โมเดล');return models[0];
}
async function generate(messages,{progress,signal,onToken,json,maxTokens=900,stage,exclude=[]}={}){
 if(controller)throw Error('AI กำลังทำงานอื่น');
 if(signal?.aborted)throw new DOMException('ยกเลิก','AbortError');
 const own=new AbortController();controller=own;
 const abort=()=>own.abort();signal?.addEventListener('abort',abort,{once:true});
 try{
  progress?.(null,'กำลังประมวลผลผ่าน API');
  const result=await call('generate',{messages,stage:stage||(json?'plan':'answer'),max_tokens:Math.max(32,Math.min(1800,maxTokens)),exclude},own.signal);
  if(typeof result.text!=='string'||!result.text.trim()||typeof result.model!=='string')throw Error('ไม่ได้รับผลจาก AI ที่ตรวจสอบได้');
  lastModel=result.model;ready=true;progress?.(null,'ตอบโดย '+lastModel);onToken?.(result.text);return result.text;
 }finally{if(controller===own)controller=null;signal?.removeEventListener('abort',abort)}
}
function stop(){controller?.abort();controller=null;ready=false;}
window.WUAIDevice={model:'Cloud API',supported:async()=>true,prepare,generate,stop,ready:()=>ready,lastModel:()=>lastModel,models:()=>models.slice(),identifiedAllowed:()=>identifiedAllowed};
})();

