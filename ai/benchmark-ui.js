/* Runs only in a separate authenticated benchmark page, with synthetic fixtures. */
'use strict';
const assert={
 ok(value,msg){if(!value)throw Error(msg||'Assertion failed')},
 equal(actual,expected){if(actual!==expected)throw Error('Expected '+expected+'; received '+actual)},
 match(value,regex){if(typeof value!=='string'||!regex.test(value))throw Error('Expected '+regex+' in '+String(value).slice(0,160))},
 throws(fn){try{fn()}catch{return}throw Error('Expected rejection')},
 async rejects(p){try{await p}catch{return}throw Error('Expected rejection')}
};
const sleep=(ms,signal)=>new Promise((resolve,reject)=>{
 if(signal?.aborted){reject(new Error('Cancelled'));return}
 const cancel=()=>{clearTimeout(timer);reject(new Error('Cancelled'))};
 const timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);resolve()},ms);
 signal?.addEventListener('abort',cancel,{once:true});
});
async function requestOnce(config,endpoint,body){
 if(!['status','generate'].includes(endpoint))throw Error('Unknown endpoint');
 if(location.origin!=='https://wu-score-edge.kra3810.workers.dev')throw Error('Open the authenticated WU AI website');
 const timeout=new AbortController();
 const cancel=()=>timeout.abort();
 if(config.signal?.aborted)throw Error('Cancelled');
 config.signal?.addEventListener('abort',cancel,{once:true});
 const timer=setTimeout(cancel,65000);
 try{
  const r=await fetch('/api/runtime-'+endpoint,{method:body?'POST':'GET',credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,redirect:'error',cache:'no-store',signal:timeout.signal});
  if(r.status===401||r.status===403)throw responseError(r.status,{});
  const data=await r.json();
  if(!r.ok&&!(endpoint==='status'&&Array.isArray(data.models)&&r.status===503))throw responseError(r.status,data);
  return data;
 }catch(e){if(e.status||config.signal?.aborted)throw e;const timedOut=timeout.signal.aborted;throw blockedError(timedOut?'gateway_timeout':'transport_error',timedOut?'Gateway ตอบไม่ทันภายใน 65 วินาที':'เชื่อมต่อ Gateway ไม่สำเร็จ: '+String(e.message||e).slice(0,140))}
 finally{clearTimeout(timer);config.signal?.removeEventListener('abort',cancel)}
}
// Status is read-only; retry only transient connection failures. Never resend a
// generation POST automatically, because the provider may already have used quota.
async function request(config,endpoint,body){
 try{return await requestOnce(config,endpoint,body)}
 catch(e){
  if(endpoint!=='status'||body||config.signal?.aborted||!['gateway_timeout','transport_error','upstream_unavailable','upstream_timeout','upstream_network','upstream_json'].includes(e.code))throw e;
  if(typeof config.onStatusRetry==='function')config.onStatusRetry(e);
  await sleep(2000,config.signal);
  return await requestOnce(config,endpoint,body);
 }
}
// Only poll readiness while a user-initiated benchmark is active. No
// generation requests are replayed, and no periodic keep-alive is installed.
async function waitForModel(config,model){
 const started=performance.now();
 for(let checks=0;;checks++){
  const status=verifyStatus(config,await request(config,'status'));
  if(status.ready&&status.models.includes(model))return status;
  const state=status.certification?.[model];
  const remaining=60000-(performance.now()-started);
  const retry=Number(state?.retry_in_seconds)||0;
  const checking=state?.state==='pending'||state?.state==='checking';
  const soon=state?.state==='retry_wait'&&retry>0&&retry*1000<=remaining-5000;
  if(checks>=12||remaining<5000||!checking&&!soon)return verifyStatus(config,status,model);
  if(checks===0)append(model+' · กำลังรับรองโมเดล ตรวจความพร้อมอัตโนมัติ (ยังไม่ส่งคำถาม)');
  if(config.signal?.aborted)throw Error('Cancelled');
  await sleep(Math.min(5000,remaining),config.signal);
 }
}
/* CORE */
const byId=id=>document.getElementById(id);
let controller=null,lastResult=null;
const knownModels=['gemini:gemini-3.5-flash-lite','gemini:gemini-3.1-flash-lite'];
const storageKey='wu-ai-benchmark-v1-progress';
function append(text){byId('results').textContent+=text+'\n'}
function buttonState(active){
 for(const id of ['smoke','full','mock','model','import'])byId(id).disabled=active;
 byId('resume').disabled=active||!lastResult||lastResult.mode!=='live';
 byId('cancel').disabled=!active;
}
function persist(){
 try{localStorage.setItem(storageKey,JSON.stringify(lastResult))}catch{}
}
function safeImport(value){
 if(value?.mode!=='live'||value.synthetic_only!==true||!['full','smoke'].includes(value.suite)||!Array.isArray(value.results))throw Error('ไฟล์ไม่ใช่ผล Benchmark API จริง');
 return {mode:'live',suite:value.suite,synthetic_only:true,gateway_requests:0,runtime_revision:value.runtime_revision||null,imported:true,results:knownModels.flatMap(model=>{
  const source=value.results.find(x=>x.model===model);
  if(!source||!Array.isArray(source.items))return [];
  const items=cases.filter(c=>!c.mockOnly).flatMap(c=>{
   const item=source.items.find(x=>x.id===c.id&&x.pass===true);
   if(!item)return [];
   const num=k=>Number.isFinite(item[k])&&item[k]>=0?item[k]:null;
   return [{id:c.id,category:c.category,pass:true,error:null,elapsed_ms:num('elapsed_ms'),wait_ms:num('wait_ms'),gateway_ms:num('gateway_ms'),api_requests:num('api_requests'),runtime_revision:item.runtime_revision||value.runtime_revision||null,imported:true}];
  });
  return [{model,items}];
 })};
}
function reportResult(){
 for(const r of lastResult.results){
  r.passed=r.items.filter(x=>x.pass===true).length;r.failed=r.items.filter(x=>x.pass===false).length;r.skipped=r.items.filter(x=>x.pass===null).length;r.imported_passed=r.items.filter(x=>x.pass===true&&x.imported).length;r.current_passed=r.items.filter(x=>x.pass===true&&!x.imported).length;
 }
}
// Full resume uses a bounded, fair queue. A temporarily blocked case must
// not prevent independent cases from being tested after the provider recovers.
async function resumePending({models,allModels,selected,results,config,budget,signal}){
 const jobs=new Map(),blocked=new Map(),outages=new Map(),retryJobs=new Map();
 const fatalCodes=new Set(['runtime_changed','runtime_protocol','authentication_required','unexpected_model']);
 const recoverable=new Set(['http_503','timeout','network','cooldown','not_certified','local_rpm','quota','busy','request_deadline','http_502','http_504']);
 for(const model of models){
  let r=results.find(x=>x.model===model);
  if(!r){r={model,items:[]};results.push(r)}
  jobs.set(model,selected.filter(c=>!r.items.some(x=>x.id===c.id&&x.pass===true)));
  retryJobs.set(model,[]);
 }
 let checks=0,waited=0,turn=0;
 const pending=()=>models.some(m=>(jobs.get(m).length||retryJobs.get(m).length)&&!blocked.get(m));
 while(pending()&&!signal.aborted&&budget.used<budget.limit){
  const status=verifyStatus(config,await request(config,'status'));
  const order=models.slice(turn).concat(models.slice(0,turn));
  const available=order.filter(m=>!blocked.get(m)&&(jobs.get(m).length||retryJobs.get(m).length)&&status.models.includes(m));
  if(!available.length){
   const states=models.filter(m=>!blocked.get(m)&&(jobs.get(m).length||retryJobs.get(m).length)).map(m=>status.certification?.[m]);
   const canRecover=states.some(st=>st&&(['pending','checking'].includes(st.state)||(Number(st.retry_in_seconds)>0&&Number(st.retry_in_seconds)*1000<=240000-waited&&['retry_wait','cooldown','local_rpm'].includes(st.state))));
   if(!canRecover||checks>=24||waited>=240000)break;
   if(checks===0)append('รอความพร้อมของโมเดลในคิว · ตรวจสถานะเท่านั้น ไม่ใช้โควตา AI');
   checks++;waited+=10000;await sleep(10000,signal);continue;
  }
  const model=available[0],r=results.find(x=>x.model===model);
  turn=(models.indexOf(model)+1)%models.length;
  const fresh=jobs.get(model),retries=retryJobs.get(model);
  const job=fresh.length?{c:fresh.shift(),retry:false}:retries.shift();
  const c=job.c;
  append(model+' · '+c.id+(job.retry?' · ทดสอบอีกครั้งหลังผู้ให้บริการฟื้นตัว':'')+' …');
  const item=await execute(c,{live:true,config,model,exclude:allModels.filter(m=>m!==model),budget,interval:5500});
  item.runtime_revision=config.revision||null;
  const previous=r.items.find(x=>x.id===c.id);
  if(previous){item.prior_attempts=[...(previous.prior_attempts||[]),{pass:previous.pass,error:previous.error,blocked_code:previous.blocked_code,api_requests:previous.api_requests,stages:previous.stages}];}
  r.items=r.items.filter(x=>x.id!==c.id);r.items.push(item);
  append((item.pass===null?'SKIP':item.pass?'PASS':'FAIL')+' · Gateway '+item.gateway_ms+' ms · '+item.api_requests+' calls'+(item.error?' · '+item.error:''));
  lastResult.gateway_requests=budget.used;persist();
  if(!item.blocked_code)continue;
  const code=item.blocked_code;
  if(fatalCodes.has(code))throw blockedError(code,item.error);
  // An ambiguous connection failure may already have consumed quota. Do not
  // replay that request/case. Only a known provider rejection, or a case that
  // sent nothing, can be attempted once again after readiness returns.
  const count=(outages.get(model)||0)+1;outages.set(model,count);
  if(!recoverable.has(code)||count>=3){blocked.set(model,code);append(model+' · พักโมเดลนี้ ('+code+')');continue}
  if(!job.retry&&(code==='http_503'||item.api_requests===0))retries.push({c,retry:true});
  append(model+' · พักข้อ '+c.id+' ('+code+') · ดำเนินข้ออื่นเมื่อพร้อม');
 }
 for(const model of models){
  const r=results.find(x=>x.model===model);
  for(const c of selected)if(!r.items.some(x=>x.id===c.id))r.items.push({id:c.id,category:c.category,pass:null,error:blocked.get(model)||(signal.aborted?'cancelled':budget.used>=budget.limit?'budget exhausted':'waiting_for_provider'),elapsed_ms:0,api_requests:0});
 }
}
async function run(mode){
 if(controller)return;
 const resume=mode==='resume',previous=resume?lastResult:null;
 if(resume&&(!previous||previous.mode!=='live'))return;
 controller=new AbortController();const signal=controller.signal;
 const suite=resume?previous.suite:mode,live=suite!=='mock',budget={used:0,limit:suite==='smoke'?4:40,next:0};
 const config={signal,readyCheck:waitForModel,onStatusRetry:()=>append("การตรวจสถานะขัดข้อง · ลองเชื่อมต่ออีกครั้ง (ไม่ใช้โควตา AI)")},results=resume?previous.results.map(r=>({model:r.model,items:r.items.filter(x=>x.pass===true)})):[];
 byId('results').textContent='Benchmark '+BENCHMARK_VERSION+'\n';byId('download').disabled=true;buttonState(true);
 lastResult={benchmark_version:BENCHMARK_VERSION,mode:live?'live':'mock',suite,synthetic_only:true,gateway_requests:0,cancelled:false,results};
 const selected=cases.filter(c=>live?!c.mockOnly&&(suite!=='smoke'||c.id==='count'||c.id==='calculate'):true);
 const selectedModel=byId('model').value||'all';
 const intended=live?knownModels.filter(m=>selectedModel==='all'||m===selectedModel):['mock'];
 let fatal=null;
 try{
  let allModels=['mock'],available=['mock'],models=['mock'];
  if(live){
   const status=verifyStatus(config,await request(config,'status'));
   available=(status.models||[]).filter(m=>knownModels.includes(m));
   lastResult.runtime_revision=config.revision;
   allModels=knownModels.slice();
   models=selectedModel==='all'?allModels:allModels.filter(m=>m===selectedModel);
   if(!models.length)throw Error('ไม่พบโมเดลที่เลือก');
   // A ready model can make progress while its peer is still certifying.
   models.sort((a,b)=>Number(available.includes(b))-Number(available.includes(a)));
   append('พร้อมใช้งาน: '+(available.join(', ')||'ยังไม่มี'));
   for(const model of models)if(!available.includes(model)){
    const state=status.certification?.[model];
    append(model+' ยังไม่พร้อม'+(state?.retry_in_seconds?' · ตรวจใหม่ใน '+state.retry_in_seconds+' วินาที':''));
   }
  }
  if(resume&&suite==='full')await resumePending({models,allModels,selected,results,config,budget,signal});
  else {
  let stopAll=null;
  for(const model of models){
   let stopModel=null;
   let r=results.find(x=>x.model===model);
   if(!r){r={model,items:[]};results.push(r)}
   for(const c of selected){
    if(r.items.some(x=>x.id===c.id&&x.pass===true)){append(model+' · '+c.id+' · ใช้ผลเดิมที่ผ่าน');continue}
    r.items=r.items.filter(x=>x.id!==c.id);
    if(stopAll||stopModel||signal.aborted||budget.used>=budget.limit){
     r.items.push({id:c.id,category:c.category,pass:null,error:stopAll||stopModel||(signal.aborted?'cancelled':'budget exhausted'),elapsed_ms:0,api_requests:0});continue;
    }
    append(model+' · '+c.id+' …');
    const item=await execute(c,{live,config,model,exclude:allModels.filter(m=>m!==model),budget,interval:5500});
    item.runtime_revision=config.revision||null;
    r.items.push(item);append((item.pass===null?'SKIP':item.pass?'PASS':'FAIL')+' · Gateway '+item.gateway_ms+' ms · รอ '+item.wait_ms+' ms · '+item.api_requests+' calls'+(item.error?' · '+item.error:''));
    lastResult.gateway_requests=budget.used;
    if(live)persist();
    if(item.blocked_code){
     stopModel=item.blocked_code;append('หยุดทดสอบโมเดลนี้: '+stopModel+' (ไม่คิดเป็นคำตอบผิด)');
     if(['runtime_changed','runtime_protocol','authentication_required'].includes(stopModel))stopAll=stopModel;
    }
   }
  }
  }
 }catch(e){fatal=signal.aborted?'cancelled':e.code||'run_interrupted';lastResult.stop_reason=fatal;append('หยุด: '+String(e.message||e).slice(0,200))}
 finally{
  // A preflight error can occur before any case object is created.
  // Materialize every missing case for selected models, preserving old passes.
  for(const model of intended){
   let r=results.find(x=>x.model===model);
   if(!r){r={model,items:[]};results.push(r)}
   for(const c of selected)if(!r.items.some(x=>x.id===c.id))r.items.push({id:c.id,category:c.category,pass:null,error:fatal||(signal.aborted?'cancelled':'not_run'),elapsed_ms:0,api_requests:0});
  }
  // Historical results for nonselected models also need accurate pending counts.
  if(live)for(const r of results)for(const c of selected)if(!r.items.some(x=>x.id===c.id))r.items.push({id:c.id,category:c.category,pass:null,error:'not_selected',elapsed_ms:0,api_requests:0});
  reportResult();
  for(const r of results)append(r.model+': '+r.passed+' ผ่าน (ผลใหม่ '+r.current_passed+' / ผลเดิม '+r.imported_passed+') / '+r.failed+' ไม่ผ่าน / '+r.skipped+' ยังไม่ได้ทดสอบ');
  Object.assign(lastResult,{gateway_requests:live?budget.used:0,cancelled:signal.aborted,generated_at:new Date().toISOString()});
  if(live)persist();
  byId('download').disabled=!results.length;buttonState(false);controller=null;
 }
}
byId('smoke').addEventListener('click',()=>run('smoke'));
byId('full').addEventListener('click',()=>run('full'));
byId('mock').addEventListener('click',()=>run('mock'));
byId('resume').addEventListener('click',()=>run('resume'));
byId('cancel').addEventListener('click',()=>controller?.abort());
byId('import').addEventListener('change',async e=>{
 try{
  const file=e.target.files?.[0];if(!file||file.size>1000000)throw Error('ไฟล์ใหญ่เกินไปหรือไม่ได้เลือกไฟล์');
  lastResult=safeImport(JSON.parse(await file.text()));reportResult();persist();
  append('นำเข้าผลเดิมแล้ว · '+lastResult.results.reduce((n,r)=>n+r.passed,0)+' กรณีผ่าน กดทดสอบต่อได้');
  byId('download').disabled=false;buttonState(false);
 }catch(err){append(String(err.message||err))}
});
try{
 const stored=localStorage.getItem(storageKey);
 if(stored){lastResult=safeImport(JSON.parse(stored));reportResult();append('พบผลเดิมที่บันทึกไว้ · กดทดสอบต่อได้');byId('download').disabled=false;buttonState(false)}
}catch{}
byId('download').addEventListener('click',()=>{
 if(!lastResult)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(lastResult,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='wu-ai-benchmark-'+lastResult.suite+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
