import {WEIGHT_SIZES,WEIGHT_HASHES} from './model-sizes.mjs';
// Check actual decoded content, not compressed on-disk size or Cache.keys alone.
export async function verifyWeight(response,size,hash,cryptoApi=globalThis.crypto){
 if(!response)return false;
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength!==size)return false;
 if(!hash)return true;
 const digest=await cryptoApi.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')===hash;
}
export async function repairWeightCache(cache,{sizes=WEIGHT_SIZES,hashes=WEIGHT_HASHES,cryptoApi=globalThis.crypto,report=()=>{}}={}){
 const base='https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC/resolve/main/';
 let checked=0,valid=0,removed=0;
 for(const [file,size] of Object.entries(sizes)){
  const key=base+file;
  const response=await cache.match(key);
  if(response){
   let good=false;
   try{good=await verifyWeight(response,size,hashes[file],cryptoApi)}catch(e){if(e?.name==='AbortError')throw e;throw Error('ตรวจแคช '+file+' ไม่สำเร็จ: '+String(e?.message||e))}
   if(good)valid++;
   else{await cache.delete(key);removed++}
  }
  checked++;report({checked,valid,removed,total:Object.keys(sizes).length});
 }
 return {checked,valid,removed};
}
// Counts finished cache entries and in-flight bytes, never counts retry bytes twice.
export function createWeightProgress(sizes,report,now=()=>Date.now()){
 const total=Object.values(sizes).reduce((a,b)=>a+b,0),done=new Set(),active=new Map();
 let last=0;
 function emit(force=false){
  const time=now();if(!force&&time-last<300)return;last=time;
  const cached=[...done].reduce((n,k)=>n+sizes[k],0);
  const pending=[...active].reduce((n,[k,v])=>n+(done.has(k)?0:Math.min(v,sizes[k])),0);
  report({kind:'weight-progress',bytes:cached+pending,total,completed:done.size,count:Object.keys(sizes).length});
 }
 return {seed(keys){for(const k of keys)if(Object.hasOwn(sizes,k)){done.add(k);active.delete(k)}emit(true)},
  start(k){if(Object.hasOwn(sizes,k)&&!done.has(k)){active.set(k,0);emit(true)}},
  chunk(k,n){if(active.has(k)){active.set(k,active.get(k)+n);emit()}},
  finish(k){if(Object.hasOwn(sizes,k)){active.delete(k);done.add(k);emit(true)}},
  fail(k){if(active.delete(k))emit(true)}};
}
// Download bounded ranges; an interrupted segment is retried before any
// bytes from it are passed to Cache.put. Completed segments are not fetched again.
export function rangedModelBody(fetcher,request,size,{sleep,chunkSize=4194304,report=()=>{}}){
 let offset=0,cancelled=false;
 const controller=new AbortController();
 const signal=AbortSignal.any([request.signal,controller.signal]);
 return new ReadableStream({
  async pull(out){
   if(cancelled||signal.aborted){out.error(new DOMException('ยกเลิก','AbortError'));return}
   if(offset===size){out.close();return}
   const end=Math.min(size-1,offset+chunkSize-1);
   try{
    let buffer;
    for(let attempt=1;attempt<=4;attempt++){
     try{
      if(signal.aborted)throw new DOMException('ยกเลิก','AbortError');
      const headers=new Headers(request.headers);headers.set('Range','bytes='+offset+'-'+end);
      const r=await fetcher(new Request(request,{headers,signal:AbortSignal.any([signal,AbortSignal.timeout(180000)])}));
      if(r.status!==206||r.headers.get('Content-Range')!=='bytes '+offset+'-'+end+'/'+size){
       await r.body?.cancel();throw Error('range HTTP '+r.status+' หรือ Content-Range ไม่ตรง');
      }
      buffer=await r.arrayBuffer();
      if(buffer.byteLength!==end-offset+1)throw Error('ข้อมูลช่วงนี้ไม่ครบ');
      break;
     }catch(e){
      buffer=null;
      if(signal.aborted||attempt===4)throw e;
      report(attempt+1);await sleep(attempt*800);
     }
    }
    if(cancelled||signal.aborted)throw new DOMException('ยกเลิก','AbortError');
    offset+=buffer.byteLength;out.enqueue(new Uint8Array(buffer));
    if(offset===size)out.close();
   }catch(e){out.error(e)}
  },
  cancel(){cancelled=true;controller.abort()}
 });
}
// WebLLM's default cache backend uses Cache.add(), which bypasses JS fetch.
export function installModelDownloader(scope,{sleep=ms=>new Promise(r=>setTimeout(r,ms)),report=()=>{},sizes=WEIGHT_SIZES,hashes=WEIGHT_HASHES,cryptoApi=scope.crypto??globalThis.crypto}={}){
 const nativeFetch=scope.fetch.bind(scope),nativeAdd=scope.Cache.prototype.add;
 const weights=createWeightProgress(sizes,report);
 let seeded;
 function seed(cache){
  if(!seeded)seeded=Promise.resolve().then(async()=>{
   const keys=typeof cache.keys==='function'?await cache.keys():[];
   weights.seed(keys.map(k=>new URL(k.url).pathname.split('/').pop()));
  }).catch(()=>{});
  return seeded;
 }
 const publicAsset=u=>u.protocol==='https:'&&((u.hostname==='huggingface.co'&&u.pathname.startsWith('/mlc-ai/Qwen3-4B-q4f16_1-MLC/resolve/'))||(u.hostname==='raw.githubusercontent.com'&&u.pathname.startsWith('/mlc-ai/binary-mlc-llm-libs/')&&u.pathname.endsWith('Qwen3-4B-q4f16_1_cs1k-webgpu.wasm')));
 scope.Cache.prototype.add=async function(input){
  const request=new Request(input),url=new URL(request.url);
  if(request.method!=='GET'||!publicAsset(url))return nativeAdd.call(this,input);
  const label=url.pathname.split('/').pop();
  const isWeight=Object.hasOwn(sizes,label);
  if(isWeight)await seed(this);

  for(let attempt=1;attempt<=3;attempt++){
   if(request.signal.aborted)throw new DOMException('ยกเลิก','AbortError');
   let phase='เชื่อมต่อ';
   try{
    if(isWeight)weights.start(label);
    report({file:label,phase,attempt});
    const hosted=scope.location?.origin==='https://wu-score-edge.kra3810.workers.dev';
    const download=hosted?new Request(scope.location.origin+'/model-assets/'+label,{method:'GET',credentials:'same-origin',cache:'no-store',signal:request.signal}):new Request(request,{credentials:'omit',cache:'no-store',redirect:'follow'});
    const response=hosted&&isWeight?
     new Response(rangedModelBody(nativeFetch,download,sizes[label],{sleep,report:retry=>report({file:label,phase:'ลองดาวน์โหลดช่วงที่ขาดอีกครั้ง',attempt:retry})}),{status:200,headers:{'Content-Type':'application/octet-stream'}}):
     await nativeFetch(download);
    if(!response.ok||response.status===206){
     await response.body?.cancel();
     const e=Error('HTTP '+response.status);e.retryable=[408,429,500,502,503,504].includes(response.status);throw e;
    }
    phase='ดาวน์โหลดและบันทึกแคช';report({file:label,phase,attempt});
    // Await the entire body write; retry truncated transfers, not just headers.
    let body=response;
    if(isWeight&&response.body){
     const headers=new Headers(response.headers);headers.delete('content-length');headers.delete('content-encoding');
     body=new Response(response.body.pipeThrough(new TransformStream({
      transform(chunk,controller){weights.chunk(label,chunk.byteLength);controller.enqueue(chunk)}
     })),{status:response.status,headers});
    }
    await this.put(request,body);
    if(isWeight&&typeof this.match==='function'){
     phase='ตรวจความสมบูรณ์ของไฟล์';
     let good=false;
     try{good=await verifyWeight(await this.match(request),sizes[label],hashes[label],cryptoApi)}
     catch(e){await this.delete(request);throw e}
     if(!good){await this.delete(request);const e=Error('ขนาดหรือ SHA-256 ของไฟล์ไม่ตรง');e.retryable=true;throw e;}
    }
    if(isWeight)weights.finish(label);
    report({file:label,phase:'สำเร็จ',attempt});return;
   }catch(e){
    if(isWeight)weights.fail(label);
    if(request.signal.aborted||e?.name==='AbortError')throw e;
    const detail=String(e?.message||e);
    const transient=e?.retryable===true||e?.name==='TypeError'||e?.name==='NetworkError'||/NetworkError|Failed to fetch|Load failed|NS_ERROR_FAILURE|range HTTP|ข้อมูลช่วงนี้ไม่ครบ/i.test(detail);
    if(!transient||attempt===3||/QuotaExceeded|NS_ERROR_DOM_QUOTA|disk full/i.test(detail))throw Error(label+' · '+phase+' · '+detail);
    await sleep(attempt*800);
   }
  }
 };
}
