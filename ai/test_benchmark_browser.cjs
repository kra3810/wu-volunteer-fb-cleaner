const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const build=path.join(root,'cloudflare','build-benchmark.mjs');
const asset=path.join(root,'cloudflare','public','ai','benchmark-browser.js');
function setup(fetcher){
 const nodes=new Map(),document={getElementById:id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',disabled:false,addEventListener(){}});return nodes.get(id)}};
 const ctx={document,performance,AbortController,setTimeout:(fn,ms)=>setTimeout(fn,ms===65000?ms:0),clearTimeout,location:{origin:'https://wu-score-edge.kra3810.workers.dev'},fetch:fetcher};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(asset,'utf8'),ctx);
 return {ctx,nodes,run:async mode=>{await vm.runInContext('run('+JSON.stringify(mode)+')',ctx);return JSON.parse(vm.runInContext('JSON.stringify(lastResult)',ctx))}};
}
test('isolated browser benchmark passes synthetic suite, no network calls',async()=>{
 fs.mkdirSync(path.dirname(asset),{recursive:true});
 execFileSync(process.execPath,[build]);
 const h=setup(()=>{throw Error('mock must not call network')});
 const r=await h.run('mock');
 assert.equal(r.results[0].passed,15);assert.equal(r.gateway_requests,0);
});
test('browser smoke uses authenticated same-origin routes and pins each model',async()=>{
 const models=['gemini:gemini-3.5-flash-lite','gemini:gemini-3.1-flash-lite'],calls=[];
 const h=setup(async(url,opts)=>{
  calls.push({url,opts});
  assert.equal(opts.credentials,'same-origin');assert.equal(opts.redirect,'error');
  if(url.endsWith('status'))return {ok:true,status:200,json:async()=>({ready:true,models,runtime_protocol:2,runtime_instance:'instance-a',runtime_revision:'rev-a'})};
  const b=JSON.parse(opts.body),model=models.find(x=>!b.exclude.includes(x));
  assert.equal(b.exclude.length,1);assert.equal(b.expected_instance,'instance-a');
  const question=JSON.parse(b.messages[1].content).question;
  const tool=question.includes('เปอร์เซ็นต์')?{kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'}:{kind:'count',scope:'all',metric:'active_students'};
  return {ok:true,status:200,json:async()=>({model,runtime_instance:'instance-a',text:JSON.stringify({calls:[tool]})})};
 });
 const r=await h.run('smoke');
 assert.equal(r.gateway_requests,4);assert.deepEqual(r.results.map(x=>x.passed),[2,2]);assert.equal(calls.length,9);
});
test('authentication failure stops the run rather than retrying credentials',async()=>{
 let count=0;const h=setup(async()=>{count++;return {ok:false,status:401}});
 const r=await h.run('full');
 assert.equal(count,1);assert.equal(r.gateway_requests,0);assert.equal(r.results.reduce((n,x)=>n+x.skipped,0),26);
});

test('old cancelled reports retain only passing cases and mark missing timing unknown',()=>{
 const h=setup(()=>{throw Error('no network')});
 const result=vm.runInContext("safeImport({mode:'live',suite:'full',synthetic_only:true,results:[{model:'gemini:gemini-3.1-flash-lite',items:[{id:'count',pass:true,elapsed_ms:1451},{id:'search',pass:false,error:'Cancelled'}]}]})",h.ctx);
 assert.equal(result.results[0].items.length,1);
 assert.equal(result.results[0].items[0].gateway_ms,null);
});
test('resume skips successful cases and records unavailable model without failure',async()=>{
 const models=['gemini:gemini-3.5-flash-lite','gemini:gemini-3.1-flash-lite'];let requests=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status'))return {ok:true,status:200,json:async()=>({ready:true,models:[models[1]],runtime_protocol:2,runtime_instance:'instance-a',runtime_revision:'rev-a'})};
  requests++;
  const b=JSON.parse(opts.body);assert.deepEqual(b.exclude,[models[0]]);
  return {ok:true,status:200,json:async()=>({model:models[1],runtime_instance:'instance-a',text:JSON.stringify({calls:[{kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'}]})})};
 });
 vm.runInContext("lastResult={mode:'live',suite:'smoke',results:[{model:'gemini:gemini-3.1-flash-lite',items:[{id:'count',pass:true}]}]}",h.ctx);
 const r=await h.run('resume');
 assert.equal(requests,1);
 assert.equal(r.results.find(x=>x.model===models[1]).passed,2);
 assert.equal(r.results.find(x=>x.model===models[0]).skipped,2);
 assert.equal(r.results.find(x=>x.model===models[0]).failed,0);
});

test('cancellation during API request is skipped, not failed',async()=>{
 let calls=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status'))return {ok:true,status:200,json:async()=>({ready:true,models:['gemini:gemini-3.1-flash-lite'],runtime_protocol:2,runtime_instance:'instance-a',runtime_revision:'rev-a'})};
  calls++;vm.runInContext('controller.abort()',h.ctx);
  throw Error('request aborted');
 });
 const r=await h.run('smoke');
 assert.equal(calls,1);
 assert.equal(r.results.reduce((n,x)=>n+x.failed,0),0);
 assert.equal(r.cancelled,true);
});

const models=['gemini:gemini-3.5-flash-lite','gemini:gemini-3.1-flash-lite'];
const statusReply=(instance='instance-a',available=models)=>({ok:available.length>0,status:available.length?200:503,json:async()=>({runtime_protocol:2,runtime_instance:instance,runtime_revision:'rev-a',ready:available.length>0,models:available,configured_models:models})});
test('one provider outage stops its model; other model still runs, not 13 false failures',async()=>{
 let a=0,b=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status'))return statusReply();
  const body=JSON.parse(opts.body),model=models.find(x=>!body.exclude.includes(x));
  if(model===models[0]){a++;return {ok:false,status:503,json:async()=>({reasons:['http_503']})}}
  b++;
  const question=JSON.parse(body.messages[1].content).question;
  const tool=question.includes('เปอร์เซ็นต์')?{kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'}:{kind:'count',scope:'all',metric:'active_students'};
  return {ok:true,status:200,json:async()=>({model,runtime_instance:'instance-a',text:JSON.stringify({calls:[tool]})})};
 });
 const r=await h.run('smoke');
 assert.equal(a,1);assert.equal(b,2);
 assert.equal(r.results[0].failed,0);assert.equal(r.results[0].skipped,2);
 assert.equal(r.results[1].passed,2);assert.equal(r.gateway_requests,3);
});
test('a deployment switch prevents all subsequent generation calls',async()=>{
 let statuses=0,generates=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status'))return statusReply(++statuses===1?'old':'new');
  generates++;throw Error('must not generate');
 });
 const r=await h.run('full');
 assert.equal(generates,0);
 assert.equal(r.results.reduce((n,x)=>n+x.failed,0),0);
 assert.equal(r.results.reduce((n,x)=>n+x.skipped,0),26);
 assert.equal(r.results[0].items[0].blocked_code,'runtime_changed');
});
test('all models unready costs no model requests',async()=>{
 let generates=0;const h=setup(async(url)=>{if(url.endsWith('status'))return statusReply('instance-a',[]);generates++;throw Error('must not generate')});
 const r=await h.run('full');
 assert.equal(generates,0);assert.equal(r.results.reduce((n,x)=>n+x.skipped,0),26);
});
test('synthesis fallback after an outage cannot be scored as model success or failure',async()=>{
 const h=setup(async(url)=>url.endsWith('status')?statusReply():{ok:false,status:503,json:async()=>({reasons:['cooldown']})});
 const r=await vm.runInContext("execute(cases.find(c=>c.id==='highlights'),{live:true,config:{},model:knownModels[0],exclude:[knownModels[1]],budget:{used:0,limit:2,next:0},interval:0})",h.ctx);
 assert.equal(r.pass,null);assert.equal(r.blocked_code,'cooldown');
});
test('schema-invalid model output is not misclassified as an availability failure',()=>{
 const h=setup(()=>{throw Error('no network')});
 assert.equal(vm.runInContext("responseError(503,{reasons:['plan_invalid_output']}).infrastructure",h.ctx),false);
 assert.equal(vm.runInContext("responseError(503,{reasons:['http_503']}).infrastructure",h.ctx),true);
});

test('benchmark fixture aggregates match production describe for every scope',()=>{
 const {snapshot,rows}=require('./benchmark.cjs');
 const ctx={window:{}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(root,'ai/data.js'),'utf8'),ctx);
 const data=rows.map(r=>({'รหัสนักศึกษา':'SYN-'+r.student_ref,'ชื่อ':r.missing_name?'':'synthetic','นามสกุล':'test','ประเภทงาน':r.category,'ทีม':r.team,'ลำดับที่':r.sequence,'สถานะ':r.reply?'เม้นย่อย':'',isIdValid:r.valid,isFaded:r.hidden,isDuplicateInstance:r.duplicate}));
 const groups={all:data,active:data.filter(r=>!r.isFaded&&!r.isDuplicateInstance),hidden:data.filter(r=>r.isFaded),duplicate:data.filter(r=>r.isDuplicateInstance),incomplete:data.filter(r=>!r.isDuplicateInstance&&!r['ชื่อ'])};
 for(const [scope,group] of Object.entries(groups))assert.deepEqual(snapshot.groups[scope],JSON.parse(JSON.stringify(ctx.window.WUAIData.describe(group))),scope);
});
test('replay the exact legitimate count plan from live Gemini without using API',async()=>{
 const {cases,execute}=require('./benchmark.cjs');
 const c={...cases.find(x=>x.id==='count'),mock:['{"calls":[{"kind":"count","scope":"active","metric":"active_students"}]}']};
 const r=await execute(c,{live:false,model:'mock'});assert.equal(r.pass,true,r.error);
});
test('browser smoke accepts active-scope count and emits version metadata',async()=>{
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status'))return statusReply();
  const b=JSON.parse(opts.body),model=models.find(x=>!b.exclude.includes(x));
  const q=JSON.parse(b.messages[1].content).question;
  const tool=q.includes('เปอร์เซ็นต์')?{kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'}:{kind:'count',scope:'active',metric:'active_students'};
  return {ok:true,status:200,json:async()=>({model,runtime_instance:'instance-a',text:JSON.stringify({calls:[tool]})})};
 });
 const r=await h.run('smoke');
 assert.equal(r.benchmark_version,'2.7-deferred-queue');assert.deepEqual(r.results.map(x=>x.passed),[2,2]);
});

test('replay the real Gemini 3.1 calculation trace with preserved benchmark assertion',async()=>{
 const {cases,execute}=require('./benchmark.cjs');
 const c={...cases.find(x=>x.id==='calculate'),mock:[
  '{"calls":[{"kind":"count","scope":"all","metric":"hidden"},{"kind":"count","scope":"all","metric":"rows"}]}',
  '{"calls":[{"kind":"calculate","scope":"all","numerator":"hidden","denominator":"rows"}]}'
 ]};
 const r=await execute(c,{live:false,model:'mock'});
 assert.equal(r.pass,true,r.error);assert.equal(r.api_requests,2);
});

test('preflight network abort retries status once and preserves pending counts on failure',async()=>{
 let statusCalls=0,postCalls=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status')){statusCalls++;throw Error('The operation was aborted.')}
  postCalls++;throw Error('unexpected POST');
 });
 vm.runInContext("lastResult=safeImport({mode:'live',suite:'full',synthetic_only:true,results:"+JSON.stringify(models.map(model=>({model,items:['count','calculate','query','search','navigate','filter','audit','evidence'].map(id=>({id,pass:true}))})))+"})",h.ctx);
 const r=await h.run('resume');
 assert.equal(statusCalls,2);assert.equal(postCalls,0);
 assert.deepEqual(r.results.map(x=>[x.passed,x.failed,x.skipped]),[[8,0,5],[8,0,5]]);
 assert.equal(r.stop_reason,'transport_error');assert.equal(r.gateway_requests,0);
});
test('status retry recovers transient abort without replaying generation POST',async()=>{
 let statusCalls=0,postCalls=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status')){if(++statusCalls===1)throw Error('The operation was aborted.');return statusReply()}
  postCalls++;
  const b=JSON.parse(opts.body),model=models.find(x=>!b.exclude.includes(x));
  if(model===models[0])throw Error('POST connection lost');
  return {ok:true,status:200,json:async()=>({model,runtime_instance:'instance-a',text:JSON.stringify({calls:[JSON.parse(b.messages[1].content).question.includes('เปอร์เซ็นต์')?{kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'}:{kind:'count',scope:'all',metric:'active_students'}]})})};
 });
 const r=await h.run('smoke');
 assert.equal(postCalls,3);assert.equal(r.results[0].skipped,2);assert.equal(r.results[1].passed,2);
 assert.equal(r.gateway_requests,3);
});

test('cold start certification completes after initial 503 without spending generation quota while waiting',async()=>{
 let statuses=0,posts=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status')){
   statuses++;
   if(statuses<=3)return {ok:false,status:503,json:async()=>({runtime_protocol:2,runtime_instance:'instance-a',runtime_revision:'rev-a',ready:false,models:[],configured_models:models,certification:Object.fromEntries(models.map(m=>[m,{state:'checking',reason:'not_certified',retry_in_seconds:0}]))})};
   return statusReply();
  }
  assert.ok(statuses>=4);posts++;
  const b=JSON.parse(opts.body),model=models.find(x=>!b.exclude.includes(x));
  const tool=JSON.parse(b.messages[1].content).question.includes('เปอร์เซ็นต์')?{kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'}:{kind:'count',scope:'all',metric:'active_students'};
  return {ok:true,status:200,json:async()=>({model,runtime_instance:'instance-a',text:JSON.stringify({calls:[tool]})})};
 });
 const r=await h.run('smoke');
 assert.equal(posts,4);assert.equal(r.gateway_requests,4);assert.deepEqual(r.results.map(x=>x.passed),[2,2]);
 assert.match(h.nodes.get('results').textContent,/กำลังรับรองโมเดล/);
});
test('long certification backoff stays blocked without retrying provider',async()=>{
 let statuses=0,posts=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status')){statuses++;return {ok:false,status:503,json:async()=>({runtime_protocol:2,runtime_instance:'instance-a',runtime_revision:'rev-a',ready:false,models:[],configured_models:models,certification:Object.fromEntries(models.map(m=>[m,{state:'retry_wait',reason:'not_certified',retry_in_seconds:120}]))})}}
  posts++;throw Error('must not generate');
 });
 const r=await h.run('smoke');
 assert.equal(statuses,3);assert.equal(posts,0);assert.deepEqual(r.results.map(x=>x.skipped),[2,2]);
});
test('readiness polling is bounded and never treats a still-checking model as certified',async()=>{
 let statuses=0,posts=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status')){statuses++;return {ok:false,status:503,json:async()=>({runtime_protocol:2,runtime_instance:'instance-a',runtime_revision:'rev-a',ready:false,models:[],configured_models:models,certification:Object.fromEntries(models.map(m=>[m,{state:'checking',reason:'not_certified',retry_in_seconds:0}]))})}}
  posts++;throw Error('must not generate');
 });
 const r=await h.run('smoke');
 assert.equal(statuses,27);assert.equal(posts,0);assert.deepEqual(r.results.map(x=>x.skipped),[2,2]);
});

test('full resume defers rejected case and tests independent case after provider recovery',async()=>{
 const model=models[0],calls=[];let rejected=false,remainingCooldown=0;
 const h=setup(async(url,opts)=>{
  if(url.endsWith('status')){
   if(remainingCooldown>0){remainingCooldown--;return {ok:false,status:503,json:async()=>({runtime_protocol:2,runtime_instance:'instance-a',runtime_revision:'rev-a',ready:false,models:[],configured_models:models,certification:{[model]:{state:'cooldown',reason:'cooldown',retry_in_seconds:1}}})}}
   return statusReply('instance-a',[model]);
  }
  const body=JSON.parse(opts.body),question=JSON.parse(body.messages[1].content).question;calls.push(question);
  if(!rejected){rejected=true;remainingCooldown=1;return {ok:false,status:503,json:async()=>({reasons:['http_503']})}}
  const tool=question.includes('เปอร์เซ็นต์')?{kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'}:{kind:'count',scope:'all',metric:'active_students'};
  return {ok:true,status:200,json:async()=>({model,runtime_instance:'instance-a',text:JSON.stringify({calls:[tool]})})};
 });
 vm.runInContext("byId('model').value="+JSON.stringify(model),h.ctx);
 vm.runInContext("lastResult=safeImport({mode:'live',suite:'full',synthetic_only:true,results:"+JSON.stringify([{model,items:['query','search','navigate','filter','audit','evidence','read_source','compare','context','highlights','multi_tool'].map(id=>({id,pass:true}))}])+"})",h.ctx);
 const r=await h.run('resume');
 assert.equal(r.results[0].passed,13);assert.equal(r.gateway_requests,3);
 assert.equal(r.results[0].items.find(x=>x.id==='count').prior_attempts[0].blocked_code,'http_503');
 assert.match(calls[1],/เปอร์เซ็นต์/);
});
test('full resume does not replay ambiguous POST connection failures',async()=>{
 let posts=0;const model=models[0];
 const h=setup(async(url,opts)=>{if(url.endsWith('status'))return statusReply('instance-a',[model]);posts++;throw Error('connection lost')});
 vm.runInContext("byId('model').value="+JSON.stringify(model),h.ctx);
 vm.runInContext("lastResult=safeImport({mode:'live',suite:'full',synthetic_only:true,results:"+JSON.stringify([{model,items:['query','search','navigate','filter','audit','evidence','read_source','compare','context','highlights','multi_tool'].map(id=>({id,pass:true}))}])+"})",h.ctx);
 const r=await h.run('resume');assert.equal(posts,1);assert.equal(r.results[0].passed,11);assert.equal(r.results[0].skipped,2);
});
