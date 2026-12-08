import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handle} from './worker.mjs';
const env={WU_EDGE_AUTH_MODE:'basic',WU_EDGE_ACCESS_PASSWORD:'a'.repeat(24),ASSETS:{fetch:async req=>{assert.equal(req.headers.get('Authorization'),null);return new Response('asset')}}};
test('all old AI endpoints are disabled regardless of credentials',async()=>{
 for(const path of ['/api/health','/api/ready','/api/chat','/api/raw-analysis','/api/raw-synthesis','/api/edge-plan','/api/edge-analysis']){
  const r=await handle(new Request('https://example.test'+path),env,async()=>true);
  assert.equal(r.status,410);
 }
});
test('static site requires existing access authentication',async()=>{
 const r=await handle(new Request('https://example.test/'),env,async()=>false);
 assert.equal(r.status,401);
 assert.match(r.headers.get('WWW-Authenticate'),/Basic/);
});
test('authorized request serves assets without forwarding authorization',async()=>{
 const r=await handle(new Request('https://example.test/ai/device.js',{headers:{Authorization:'Basic fake'}}),env,async()=>true);
 assert.equal(r.status,200);assert.equal(await r.text(),'asset');assert.equal(r.headers.get('Cache-Control'),'private, no-store');
});
test('fails closed if authentication configuration is missing',async()=>{
 assert.equal((await handle(new Request('https://example.test/'),{},async()=>true)).status,503);
});

import {installModelDownloader} from './model-download.mjs';
const modelURL='https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC/resolve/main/params_shard_0.bin';
test('retry the actual cache.add download including interrupted body writes',async()=>{
 let downloads=0,writes=0,other=0;
 class FakeCache{async add(){other++}async put(req,r){writes++;if(writes===1)throw new TypeError('NetworkError while consuming body');assert.equal(await r.text(),'model fixture')}}
 const scope={Cache:FakeCache,fetch:async r=>{downloads++;assert.equal(r.credentials,'omit');return new Response('model fixture')}};
 installModelDownloader(scope,{sleep:async()=>{}});
 const c=new FakeCache();await c.add(modelURL);assert.equal(downloads,2);assert.equal(writes,2);
 await c.add('https://example.test/private');assert.equal(other,1);assert.equal(downloads,2);
});
test('quota failures are not retried and include the file name',async()=>{
 let downloads=0;
 class FakeCache{async add(){}async put(){throw new DOMException('disk full','QuotaExceededError')}}
 installModelDownloader({Cache:FakeCache,fetch:async()=>{downloads++;return new Response('x')}},{sleep:async()=>{}});
 await assert.rejects(new FakeCache().add(modelURL),/params_shard_0.bin.*disk full/);
 assert.equal(downloads,1);
});


test('hosted browser downloads via same origin but keeps original cache key',async()=>{
 let writes=0;
 class FakeCache{async add(){}async put(req,r){assert.equal(req.url,modelURL);assert.equal(await r.text(),'fixture');writes++}}
 const scope={location:{origin:'https://wu-score-edge.kra3810.workers.dev'},Cache:FakeCache,fetch:async req=>{
  assert.equal(req.url,scope.location.origin+'/model-assets/params_shard_0.bin');assert.equal(req.credentials,'same-origin');assert.equal(req.headers.get('Range'),'bytes=0-6');return new Response('fixture',{status:206,headers:{'Content-Range':'bytes 0-6/7'}})
 }};
 installModelDownloader(scope,{sleep:async()=>{},sizes:{'params_shard_0.bin':7}});
 await new FakeCache().add(modelURL);assert.equal(writes,1);
});



import {createWeightProgress} from './model-download.mjs';
test('weight progress counts cached and streaming bytes without double counting retries',()=>{
 let time=1000;const reports=[];
 const tracker=createWeightProgress({a:100,b:300},r=>reports.push(r),()=>time);
 tracker.seed(['a']);assert.equal(reports.at(-1).bytes,100);
 tracker.start('b');time+=500;tracker.chunk('b',120);
 assert.equal(reports.at(-1).bytes,220);
 tracker.fail('b');assert.equal(reports.at(-1).bytes,100);
 tracker.start('b');time+=500;tracker.chunk('b',60);
 assert.equal(reports.at(-1).bytes,160);
 tracker.finish('b');assert.equal(reports.at(-1).bytes,400);assert.equal(reports.at(-1).completed,2);
});

import {rangedModelBody} from './model-download.mjs';
test('range downloader resumes the missing range without re-fetching completed bytes',async()=>{
 const ranges=[];let failed=false;
 const body=rangedModelBody(async req=>{
  const range=req.headers.get('Range');ranges.push(range);
  if(range==='bytes=4-7'&&!failed){failed=true;throw new TypeError('NetworkError')}
  const [a,b]=range.slice(6).split('-').map(Number);
  return new Response('abcdefgh'.slice(a,b+1),{status:206,headers:{'Content-Range':'bytes '+a+'-'+b+'/8'}});
 },new Request('https://example.test/shard'),8,{sleep:async()=>{},chunkSize:4});
 assert.equal(await new Response(body).text(),'abcdefgh');
 assert.deepEqual(ranges,['bytes=0-3','bytes=4-7','bytes=4-7']);
});


import {verifyWeight,repairWeightCache} from './model-download.mjs';
import {webcrypto,createHash} from 'node:crypto';
test('cache repair retains correct model files and removes only wrong size or hash',async()=>{
 const a='https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC/resolve/main/';
 const data=new Map([[a+'params_shard_0.bin','valid'],[a+'params_shard_1.bin','tiny'],[a+'params_shard_2.bin','wrong'],['https://example.test/private','private']]);
 const deleted=[];
 const cache={match:async k=>data.has(k)?new Response(data.get(k)):undefined,delete:async k=>{deleted.push(k);return data.delete(k)}};
 const sha=createHash('sha256').update('valid').digest('hex');
 const result=await repairWeightCache(cache,{sizes:{'params_shard_0.bin':5,'params_shard_1.bin':10,'params_shard_2.bin':5,'params_shard_3.bin':5},hashes:{'params_shard_0.bin':sha,'params_shard_2.bin':sha},cryptoApi:webcrypto});
 assert.deepEqual(result,{checked:4,valid:1,removed:2});
 assert.deepEqual(deleted,[a+'params_shard_1.bin',a+'params_shard_2.bin']);
 assert(data.has(a+'params_shard_0.bin'));assert(data.has('https://example.test/private'));
 assert.equal(await verifyWeight(new Response('valid'),5,sha,webcrypto),true);
});
test('new corrupt model write is deleted and retried before being marked successful',async()=>{
 let calls=0,deleted=0;const stored=new Map();
 class FakeCache{async add(){}async put(req,r){stored.set(req.url,await r.text())}async match(req){return new Response(stored.get(req.url))}async delete(req){deleted++;return stored.delete(req.url)}}
 const sha=createHash('sha256').update('valid').digest('hex');
 installModelDownloader({Cache:FakeCache,fetch:async()=>new Response(++calls===1?'wrong':'valid')},{sleep:async()=>{},sizes:{'params_shard_0.bin':5},hashes:{'params_shard_0.bin':sha},cryptoApi:webcrypto});
 await new FakeCache().add(modelURL);
 assert.equal(deleted,1);assert.equal(calls,2);
});

import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('local generation passes a string JSON schema, and retries grammar initialization without changing model',async()=>{
 const source=readFileSync(new URL('./device-runtime.mjs',import.meta.url),'utf8');
 const start=source.indexOf('export async function generate(');
 assert(start>=0);
 const requests=[];
 let failGrammar=false;
 const engine={chat:{completions:{create:async req=>{
  requests.push(req);
  if(failGrammar&&req.response_format)throw Error('GrammarMatcherInitError: Cannot pass non-string to std::string');
  return (async function*(){yield {choices:[{delta:{content:'{"calls":[{"kind":"help"}]}'},finish_reason:'stop'}]}})();
 }}}};
 const ctx={getEngine:async()=>engine,epoch:0,cancel:null,stop(){throw Error('unexpected stop')},DOMException,Error,Promise};
 vm.createContext(ctx);vm.runInContext(source.slice(start).replace('export async function','async function'),ctx);
 const result=await ctx.generate([{role:'user',content:'test'}],{json:true});
 assert.equal(JSON.parse(result).calls[0].kind,'help');
 assert.equal(typeof requests[0].response_format.schema,'string');
 assert.deepEqual(JSON.parse(requests[0].response_format.schema).required,['calls']);
 failGrammar=true;
 await ctx.generate([{role:'user',content:'test'}],{json:true});
 assert.equal(requests.length,3);
 assert.equal(requests[2].response_format,undefined);
});

import {PATH as GGUF_PATH,SIZE as GGUF_SIZE,ETAG as GGUF_ETAG,SOURCE as GGUF_SOURCE} from './gguf-model.mjs';
import {verifyGGUF} from './wasm-runtime.mjs';

test('GGUF streaming hash rejects truncated and modified files',async()=>{
 const sha=createHash('sha256').update('GGUF').digest('hex');
 assert.equal(await verifyGGUF(new Blob(['GGUF']),4,sha),true);
 assert.equal(await verifyGGUF(new Blob(['GGU']),4,sha),false);
 assert.equal(await verifyGGUF(new Blob(['HTML']),4,sha),false);
});



test('local AI model routes are retired',async()=>{
 const r=await handle(new Request('https://example.test/model-assets/Qwen3-4B-Q4_K_M.gguf'),env,async()=>true);
 assert.equal(r.status,410);
});
test('runtime API requires website auth and denies cross-origin POST',async()=>{
 const url='https://example.test/api/runtime-generate';
 const config={...env,WU_AI_EDGE_SECRET:'b'.repeat(32)};
 const request=()=>new Request(url,{method:'POST',headers:{Origin:'https://other.test','Content-Type':'application/json'},body:'{}'});
 let calls=0;const fetcher=async()=>{calls++;throw Error('unexpected upstream')};
 assert.equal((await handle(request(),config,async()=>false,fetcher)).status,401);
 assert.equal((await handle(request(),config,async()=>true,fetcher)).status,403);
 assert.equal(calls,0);
});
test('runtime API forwards only dedicated path, sanitized headers and bounded JSON',async()=>{
 const url='https://example.test/api/runtime-generate';
 const config={...env,WU_AI_EDGE_SECRET:'b'.repeat(32)};
 const body=JSON.stringify({stage:'plan',messages:[]});
 let calls=0;
 const res=await handle(new Request(url,{method:'POST',headers:{Origin:'https://example.test','Content-Type':'application/json',Authorization:'Basic test',Cookie:'sensitive=1','X-WU-Edge-Secret':'forged'},body}),config,async()=>true,async(u,init)=>{
  calls++;assert.equal(u,'https://wu-volunteer-ai-oregon.onrender.com/api/runtime-generate');
  assert.equal(init.headers.get('X-WU-Edge-Secret'),config.WU_AI_EDGE_SECRET);
  assert.equal(init.headers.get('Authorization'),null);assert.equal(init.headers.get('Cookie'),null);assert.equal(init.headers.get('Origin'),null);
  assert.equal(new TextDecoder().decode(init.body),body);
  return Response.json({text:'synthetic',model:'gemini:test'});
 });
 assert.equal(res.status,200);assert.equal(calls,1);assert.equal((await res.json()).model,'gemini:test');
});
test('oversized runtime payload is rejected without calling provider',async()=>{
 const config={...env,WU_AI_EDGE_SECRET:'b'.repeat(32)};
 const req=new Request('https://example.test/api/runtime-generate',{method:'POST',headers:{Origin:'https://example.test','Content-Type':'application/json'},body:JSON.stringify({x:'a'.repeat(120001)})});
 const r=await handle(req,config,async()=>true,async()=>{throw Error('must not forward')});
 assert.equal(r.status,413);
});

test('runtime status forwards GET without body and handles upstream redirect without leaking secret',async()=>{
 const config={...env,WU_AI_EDGE_SECRET:'b'.repeat(32)};
 const request=new Request('https://example.test/api/runtime-status');
 const r=await handle(request,config,async()=>true,async(url,init)=>{
  assert.equal(init.method,'GET');
  assert.equal('body' in init,false);
  assert.equal(init.redirect,'manual');
  return Response.json({ready:true,models:['gemini:test']});
 });
 assert.equal(r.status,200);
 const redirected=await handle(request,config,async()=>true,async()=>new Response(null,{status:302,headers:{Location:'https://other.test'}}));
 assert.equal(redirected.status,503);
 assert.equal((await redirected.json()).code,'UPSTREAM_REDIRECT');
});

test('benchmark page and script require the same access authentication',async()=>{
 for(const path of ['/benchmark.html','/ai/benchmark-browser.js']){
  const req=new Request('https://example.test'+path);
  assert.equal((await handle(req,env,async()=>false)).status,401);
  const authorized=await handle(req,env,async()=>true);
  assert.equal(authorized.status,200);
  assert.equal(authorized.headers.get('Cache-Control'),'private, no-store');
 }
});

test('preserves structured unready status and nonempty failure reasons',async()=>{
 const config={...env,WU_AI_EDGE_SECRET:'b'.repeat(32)};
 const status={runtime_protocol:2,runtime_instance:'instance-a',ready:false,models:[],certification:{'gemini:test':{state:'checking',reason:'not_certified'}}};
 const result=await handle(new Request('https://example.test/api/runtime-status'),config,async()=>true,async()=>Response.json(status,{status:503}));
 assert.equal(result.status,503);assert.deepEqual(await result.json(),status);
 const req=new Request('https://example.test/api/runtime-generate',{method:'POST',headers:{Origin:'https://example.test','Content-Type':'application/json'},body:'{}'});
 const out=await handle(req,config,async()=>true,async()=>Response.json({reasons:['cooldown'],retry_after_seconds:15,runtime_instance:'instance-a'},{status:503}));
 assert.equal(out.status,503);const body=await out.json();assert.deepEqual(body.reasons,['cooldown']);assert.equal(body.retry_after_seconds,15);
});
