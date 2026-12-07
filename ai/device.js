/* Loaded on demand, only after the user opts in. */
(() => {
 const script=document.currentScript;
 const base=new URL('./',script.src);
 let runtime=null;
 async function supported(){
  if(!globalThis.isSecureContext||!navigator.gpu||!globalThis.Worker)return false;
  try{const adapter=await navigator.gpu.requestAdapter();return !!adapter&&adapter.features.has('shader-f16')}catch{return false}
 }
 async function plan(question,progress,signal){
  if(!await supported())throw Error('อุปกรณ์นี้ไม่รองรับ WebGPU ที่โมเดลต้องการ');
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  if(!runtime)runtime=await import(new URL('vendor/device-runtime.js',base).href);
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  const abort=()=>runtime?.stop();
  signal?.addEventListener('abort',abort,{once:true});
  try{
   const output=await runtime.generate(globalThis.WUAILite.messages(question),progress);
   if(signal?.aborted)throw new DOMException('Aborted','AbortError');
   return globalThis.WUAILite.parse(output);
  }finally{signal?.removeEventListener('abort',abort)}
 }
 function stop(){runtime?.stop()}
 window.WUAIDevice={supported,plan,stop};
})();