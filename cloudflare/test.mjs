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


import {sessionAuthorized} from './access-ui.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const pinEnv={...env,WU_EDGE_AUTH_MODE:'pin',WU_EDGE_PIN:'87654321',WU_LOGIN_LIMITER:{limit:async()=>({success:true})}};
const site='https://example.test';
const loginRequest=(pin='87654321',remember=true,next='/benchmark.html',origin=site)=>new Request(site+'/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded','CF-Connecting-IP':'192.0.2.1'},body:new URLSearchParams({pin,next,...(remember?{remember:'1'}:{})})});
test('PIN screen is self-contained and never reveals secret or protected assets',async()=>{
 const r=await handle(new Request(site+'/'),pinEnv),body=await r.text();
 assert.equal(r.status,200);assert.match(body,/รหัสคอมคีย์คะแนน/);assert.match(body,/จดจำการเข้าสู่ระบบ/);assert.doesNotMatch(body,/87654321/);
 assert.equal(r.headers.get('WWW-Authenticate'),null);
 for(const path of ['/ai/device.js','/supabase/config.js','/api/runtime-status']){
  const blocked=await handle(new Request(site+path),pinEnv);
  assert.equal(blocked.status,401);
 }
});
test('incorrect PIN is rejected and no session cookie is issued',async()=>{
 const r=await handle(loginRequest('00000000'),pinEnv);
 assert.equal(r.status,401);assert.equal(r.headers.get('Set-Cookie'),null);assert.match(await r.text(),/รหัสผ่านไม่ถูกต้อง/);
});
test('remembered login creates signed secure 30-day cookie usable across reload and benchmark',async()=>{
 const r=await handle(loginRequest(),pinEnv);
 assert.equal(r.status,303);assert.equal(r.headers.get('Location'),'/benchmark.html');
 const set=r.headers.get('Set-Cookie');assert.match(set,/HttpOnly/);assert.match(set,/Secure/);assert.match(set,/Max-Age=2592000/);assert.match(set,/SameSite=Lax/);assert.doesNotMatch(set,/87654321/);
 const Cookie=set.split(';')[0];
 for(const path of ['/','/benchmark.html','/supabase/config.js']){
  const loaded=await handle(new Request(site+path,{headers:{Cookie}}),pinEnv);
  assert.equal(await loaded.text(),'asset');
 }
 const api=await handle(new Request(site+'/api/runtime-status',{headers:{Cookie}}),{...pinEnv,WU_AI_EDGE_SECRET:'s'.repeat(32)},undefined,async()=>Response.json({ok:true}));
 assert.equal(api.status,200);
 assert.equal(await sessionAuthorized(new Request(site,{headers:{Cookie}}),pinEnv,Date.now()+31*86400000),false);
 assert.equal(await sessionAuthorized(new Request(site,{headers:{Cookie}}),{...pinEnv,WU_EDGE_PIN:'87654322'}),false);
 const tampered=Cookie.slice(0,-1)+(Cookie.endsWith('a')?'b':'a');
 assert.equal(await sessionAuthorized(new Request(site,{headers:{Cookie:tampered}}),pinEnv),false);
});
test('unremembered login uses browser session cookie and logout clears it',async()=>{
 const r=await handle(loginRequest('87654321',false),pinEnv);
 const cookie=r.headers.get('Set-Cookie');assert.ok(cookie);assert.doesNotMatch(cookie,/Max-Age/);
 const out=await handle(new Request(site+'/auth/logout',{method:'POST',headers:{Origin:site,Cookie:cookie.split(';')[0]}}),pinEnv);
 assert.equal(out.status,303);assert.match(out.headers.get('Set-Cookie'),/Max-Age=0/);
});
test('login blocks cross-origin, external redirect and rate limited requests',async()=>{
 assert.equal((await handle(loginRequest('87654321',true,'/','https://evil.test'),pinEnv)).status,403);
 assert.equal((await handle(loginRequest('87654321',true,'//evil.test/'),pinEnv)).headers.get('Location'),'/');
 assert.equal((await handle(loginRequest(),{...pinEnv,WU_LOGIN_LIMITER:{limit:async()=>({success:false})}})).status,429);
 assert.equal((await handle(loginRequest(),{...pinEnv,WU_LOGIN_LIMITER:{limit:async()=>{throw Error('offline')}}})).status,503);
 assert.equal((await handle(new Request(site+'/'),{...pinEnv,WU_EDGE_PIN:undefined})).status,503);
});
test('legacy strong Basic credentials still work only on runtime API, not browser documents',async()=>{
 const Authorization='Basic '+btoa('wu-ai:'+env.WU_EDGE_ACCESS_PASSWORD);
 const req=new Request(site+'/api/runtime-status',{headers:{Authorization}});
 const r=await handle(req,{...pinEnv,WU_AI_EDGE_SECRET:'s'.repeat(32)},undefined,async()=>Response.json({ok:true}));
 assert.equal(r.status,200);
 const doc=await handle(new Request(site+'/',{headers:{Authorization}}),pinEnv);
 assert.match(await doc.text(),/รหัสคอมคีย์คะแนน/);
});

test('migration retains Basic gate until PIN is configured, rejects malformed PIN secret',async()=>{
 const pending={...env,WU_EDGE_AUTH_MODE:'pin_pending',WU_LOGIN_LIMITER:pinEnv.WU_LOGIN_LIMITER};
 const old=await handle(new Request(site+'/'),pending);
 assert.equal(old.status,401);assert.match(old.headers.get('WWW-Authenticate'),/Basic/);
 const active=await handle(new Request(site+'/'),{...pending,WU_EDGE_PIN:'87654321'});
 assert.equal(active.status,200);assert.match(await active.text(),/รหัสคอมคีย์คะแนน/);
 assert.equal((await handle(new Request(site+'/'),{...pending,WU_EDGE_PIN:''})).status,503);
});

import {publicVerificationKey,verifyDatabase} from './db-access.mjs';
const dbEnv={...env,WU_EDGE_AUTH_MODE:'db_pin',WU_AI_EDGE_SECRET:'b'.repeat(40),WU_LOGIN_LIMITER:pinEnv.WU_LOGIN_LIMITER};
test('database gate signs request and retains private signing material',async()=>{
 const key=await publicVerificationKey(dbEnv);
 assert.deepEqual(Object.keys(key).sort(),['crv','kty','x']);
 const pub=await crypto.subtle.importKey('jwk',key,{name:'Ed25519'},false,['verify']);
 const fetcher=async(url,options)=>{
  assert.match(url,/website-access-verify$/);
  const sig=options.headers['X-WU-Access-Signature'];
  const bytes=Uint8Array.from(atob(sig.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  assert.equal(await crypto.subtle.verify('Ed25519',pub,bytes,new TextEncoder().encode('WU Score access RPC v1\n'+options.body)),true);
  const body=JSON.parse(options.body);
  assert.equal(body.pin,'87654321');assert.equal(body.device,'unknown');assert.ok(body.nonce);
  return Response.json({valid:true});
 };
 const r=await handle(loginRequest(),dbEnv,undefined,fetcher);
 assert.equal(r.status,303);
 const cookie=r.headers.get('Set-Cookie').split(';')[0];
 assert.equal(await sessionAuthorized(new Request(site,{headers:{Cookie:cookie}}),dbEnv),true);
 assert.equal(await sessionAuthorized(new Request(site,{headers:{Cookie:cookie}}),{...dbEnv,WU_SESSION_EPOCH:'2'}),false);
 const fail=await handle(loginRequest(),dbEnv,undefined,async()=>Response.json({valid:false}));
 assert.equal(fail.status,401);assert.equal(fail.headers.get('Set-Cookie'),null);
 const unavailable=await handle(loginRequest(),dbEnv,undefined,async()=>new Response('bad',{status:503}));
 assert.equal(unavailable.status,503);
 const disabled=await handle(new Request(site+'/auth/verification-key'),dbEnv);
 assert.equal(disabled.status,404);
});
test('arbitrary invalid input is not sent to database',async()=>{
 const valid=await verifyDatabase(new Request(site),dbEnv,'not a pin',async(url,options)=>{
  assert.equal(JSON.parse(options.body).pin,null);
  return Response.json({valid:false});
 });
 assert.equal(valid,false);
});

test('legacy fallback never grants unauthenticated access and accepts only prior strong Basic credentials',async()=>{
 const unauth=await handle(new Request(site+'/auth/legacy'),dbEnv);
 assert.equal(unauth.status,401);assert.equal(unauth.headers.get('Set-Cookie'),null);
 const wrong=await handle(new Request(site+'/auth/legacy',{headers:{Authorization:'Basic '+btoa('wu-ai:wrong')}}),dbEnv);
 assert.equal(wrong.status,401);
 const old=await handle(new Request(site+'/auth/legacy',{headers:{Authorization:'Basic '+btoa('wu-ai:'+env.WU_EDGE_ACCESS_PASSWORD)}}),dbEnv);
 assert.equal(old.status,303);assert.doesNotMatch(old.headers.get('Set-Cookie'),/Max-Age/);
 assert.equal(await sessionAuthorized(new Request(site,{headers:{Cookie:old.headers.get('Set-Cookie').split(';')[0]}}),dbEnv),true);
});

test('locked homepage uses the actual index markup with an overlaid modal',async()=>{
 const {readFile}=await import('node:fs/promises');
 const source=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const presentationEnv={...dbEnv,ASSETS:{fetch:async req=>{
  assert.equal(new URL(req.url).pathname,'/index.html');
  return new Response(source,{headers:{'Content-Type':'text/html'}});
 }}};
 const response=await handle(new Request(site+'/'),presentationEnv);
 const html=await response.text();
 assert.equal(response.status,200);
 assert.ok(html.includes('id="mainSidebar"'));
 assert.ok(html.includes('id="fullScreenLoader"'));
 assert.ok(html.includes('id="wu-locked-app" inert'));
 assert.ok(html.includes('id="wu-access-modal"'));
 assert.ok(!html.includes('class="shell-side"'));
 assert.ok(!html.includes('src="./supabase/config.js"'));
 assert.ok(!html.includes('src="./ai/sidebar.js'));
 const scripts=html.match(/<script[^>]*>/gi)||[];
 assert.equal(scripts.length,3);
 assert.ok(scripts.every(tag=>tag.includes('nonce=')));
 assert.ok(response.headers.get('Content-Security-Policy').includes("script-src 'nonce-"));
});
