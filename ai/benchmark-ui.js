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
async function request(config,endpoint,body){
 if(!['status','generate'].includes(endpoint))throw Error('Unknown endpoint');
 if(location.origin!=='https://wu-score-edge.kra3810.workers.dev')throw Error('Open the authenticated WU AI website');
 const timeout=new AbortController();
 const cancel=()=>timeout.abort();
 if(config.signal?.aborted)throw Error('Cancelled');
 config.signal?.addEventListener('abort',cancel,{once:true});
 const timer=setTimeout(cancel,55000);
 try{
  const r=await fetch('/api/runtime-'+endpoint,{method:body?'POST':'GET',credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,redirect:'error',cache:'no-store',signal:timeout.signal});
  if(r.status===401||r.status===403)throw Error('Authentication required (HTTP '+r.status+')');
  const data=await r.json();
  if(!r.ok)throw Error('HTTP '+r.status+' '+(Array.isArray(data.reasons)?data.reasons.filter(s=>typeof s==='string'&&/^[a-z0-9_]+$/.test(s)).join(','):''));
  return data;
 }finally{clearTimeout(timer);config.signal?.removeEventListener('abort',cancel)}
}
/* CORE */
const byId=id=>document.getElementById(id);
let controller=null,lastResult=null;
function append(text){byId('results').textContent+=text+'\n'}
function buttonState(active){byId('smoke').disabled=active;byId('full').disabled=active;byId('mock').disabled=active;byId('cancel').disabled=!active}
async function run(mode){
 if(controller)return;
 controller=new AbortController();const signal=controller.signal;
 const live=mode!=='mock',budget={used:0,limit:mode==='smoke'?4:40,next:0};
 const config={signal},results=[];
 byId('results').textContent='';byId('download').disabled=true;lastResult=null;buttonState(true);
 try{
  let models=['mock'];
  if(live){
   const status=await request(config,'status');
   models=(status.models||[]).filter(m=>typeof m==='string'&&m.startsWith('gemini:'));
   if(!status.ready||!models.length)throw Error('No certified models available');
   append('โมเดล: '+models.join(', '));
  }
  const selected=cases.filter(c=>live?!c.mockOnly&&(mode!=='smoke'||c.id==='count'||c.id==='calculate'):true);
  for(const model of models){
   const items=[];results.push({model,items});
   for(const c of selected){
    if(signal.aborted||budget.used>=budget.limit){items.push({id:c.id,pass:null,error:signal.aborted?'cancelled':'budget exhausted',elapsed_ms:0,api_requests:0});continue}
    append(model+' · '+c.id+' …');
    const item=await execute(c,{live,config,model,exclude:models.filter(m=>m!==model),budget,interval:5500});
    items.push(item);append((item.pass?'PASS':'FAIL')+' · '+item.elapsed_ms+' ms · '+item.api_requests+' calls'+(item.error?' · '+item.error:''));
    if(item.error?.includes('Authentication required'))controller.abort();
   }
  }
 }catch(e){append('หยุด: '+String(e.message||e).slice(0,200))}
 finally{
  for(const r of results){r.passed=r.items.filter(x=>x.pass===true).length;r.failed=r.items.filter(x=>x.pass===false).length;r.skipped=r.items.filter(x=>x.pass===null).length;append(r.model+': '+r.passed+' ผ่าน / '+r.failed+' ไม่ผ่าน / '+r.skipped+' ยังไม่ได้ทดสอบ')}
  lastResult={mode:live?'live':'mock',suite:mode,synthetic_only:true,gateway_requests:live?budget.used:0,cancelled:signal.aborted,generated_at:new Date().toISOString(),results};
  byId('download').disabled=!results.length;buttonState(false);controller=null;
 }
}
byId('smoke').addEventListener('click',()=>run('smoke'));
byId('full').addEventListener('click',()=>run('full'));
byId('mock').addEventListener('click',()=>run('mock'));
byId('cancel').addEventListener('click',()=>controller?.abort());
byId('download').addEventListener('click',()=>{
 if(!lastResult)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(lastResult,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='wu-ai-benchmark-'+lastResult.suite+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
