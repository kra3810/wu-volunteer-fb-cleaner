const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const build=path.join(root,'cloudflare','build-benchmark.mjs');
const asset=path.join(root,'cloudflare','public','ai','benchmark-browser.js');
function setup(fetcher){
 const nodes=new Map(),document={getElementById:id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',disabled:false,addEventListener(){}});return nodes.get(id)}};
 const ctx={document,performance,AbortController,setTimeout:(fn,ms)=>setTimeout(fn,ms===55000?ms:0),clearTimeout,location:{origin:'https://wu-score-edge.kra3810.workers.dev'},fetch:fetcher};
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
  if(url.endsWith('status'))return {ok:true,status:200,json:async()=>({ready:true,models})};
  const b=JSON.parse(opts.body),model=models.find(x=>!b.exclude.includes(x));
  assert.equal(b.exclude.length,1);
  const question=JSON.parse(b.messages[1].content).question;
  const tool=question.includes('เปอร์เซ็นต์')?{kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'}:{kind:'count',scope:'all',metric:'active_students'};
  return {ok:true,status:200,json:async()=>({model,text:JSON.stringify({calls:[tool]})})};
 });
 const r=await h.run('smoke');
 assert.equal(r.gateway_requests,4);assert.deepEqual(r.results.map(x=>x.passed),[2,2]);assert.equal(calls.length,5);
});
test('authentication failure stops the run rather than retrying credentials',async()=>{
 let count=0;const h=setup(async()=>{count++;return {ok:false,status:401}});
 const r=await h.run('full');
 assert.equal(count,1);assert.equal(r.gateway_requests,0);assert.equal(r.results.length,0);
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
  if(url.endsWith('status'))return {ok:true,status:200,json:async()=>({ready:true,models:[models[1]]})};
  requests++;
  const b=JSON.parse(opts.body);assert.deepEqual(b.exclude,[models[0]]);
  return {ok:true,status:200,json:async()=>({model:models[1],text:JSON.stringify({calls:[{kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'}]})})};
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
  if(url.endsWith('status'))return {ok:true,status:200,json:async()=>({ready:true,models:['gemini:gemini-3.1-flash-lite']})};
  calls++;vm.runInContext('controller.abort()',h.ctx);
  throw Error('request aborted');
 });
 const r=await h.run('smoke');
 assert.equal(calls,1);
 assert.equal(r.results.reduce((n,x)=>n+x.failed,0),0);
 assert.equal(r.cancelled,true);
});
