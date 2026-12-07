import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handle} from './worker.mjs';
import '../ai/lite.js';
const lite=globalThis.WUAILite;
const env={WU_EDGE_ENABLED:'1',WU_EDGE_MODEL:'@cf/meta/llama-3.1-8b-instruct',CF_ACCESS_TEAM_DOMAIN:'https://test.cloudflareaccess.com',CF_ACCESS_AUDIENCE:'sample-aud',AI:{async run(model,body){assert.equal(body.messages[1].content,'นับจำนวนแถว');return {response:'{"kind":"count","scope":"all","metric":"rows"}'}}}};
const url='https://example.workers.dev';
const req=(path,body,headers={})=>new Request(url+path,{method:'POST',headers:{Origin:url,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
test('local exact counts and read-only allowed plans',()=>{
 const p=lite.parse('{"kind":"count","scope":"view","metric":"valid_ids"}');
 assert.match(lite.execute(p,{view:{valid_ids:7}}).answer,/7 คน/);
 assert.match(lite.execute(p,null).answer,/ยังไม่มี/);
 assert.deepEqual(lite.execute({kind:'search',query:'ทีม65 คะแนน>2',filter:'all'},{groups:{}}).action,{kind:'search',query:'ทีม65 คะแนน>2',filter:'all'});
 for(const p of [{kind:'delete',id:1},{kind:'count',scope:'all',metric:'rows',answer:'invented'},{kind:'search',query:'a\nb',filter:'all'},{kind:'summary',scope:'bad'}])assert.throws(()=>lite.validate(p));
 assert.equal(lite.execute({kind:'defer'},{}).defer,true);
});
test('worker health does not call AI; disabled config fail closed',async()=>{
 const r=await handle(new Request(url+'/api/health'),env);assert.equal((await r.json()).edge,true);
 const disabled=await handle(req('/api/edge-plan',{message:'นับจำนวนแถว',approved:true}),{...env,WU_EDGE_ENABLED:'0'},async()=>true);
 assert.equal(disabled.status,503);
});
test('worker no auth, wrong origin and no approval rejected',async()=>{
 assert.equal((await handle(req('/api/edge-plan',{message:'นับจำนวนแถว',approved:true}),env)).status,401);
 assert.equal((await handle(req('/api/edge-plan',{message:'นับจำนวนแถว',approved:true},{Origin:'https://other.example'}),env,async()=>true)).status,403);
 assert.equal((await handle(req('/api/edge-plan',{message:'นับจำนวนแถว',approved:false}),env,async()=>true)).status,422);
 assert.equal((await handle(req('/api/edge-plan',{message:'นับจำนวนแถว',approved:true,raw:[{name:'PRIVATE'}]}),env,async()=>true)).status,422);
});
test('worker only sends question, validates result',async()=>{
 const r=await handle(req('/api/edge-plan',{message:'นับจำนวนแถว',approved:true}),env,async()=>true);assert.equal(r.status,200);assert.equal((await r.json()).plan.kind,'count');
 const bad={...env,AI:{run:async()=>({response:'{"kind":"delete"}'})}};
 assert.equal((await handle(req('/api/edge-plan',{message:'นับจำนวนแถว',approved:true}),bad,async()=>true)).status,503);
});
test('full proxy requires auth, consent and secret; fixed destination',async()=>{
 const e={...env,WU_RENDER_URL:'https://sample.onrender.com',WU_AI_EDGE_SECRET:'x'.repeat(40)};
 assert.equal((await handle(req('/api/chat',{message:'test'}),e)).status,401);
 assert.equal((await handle(req('/api/raw-analysis',{approved:false}),e,async()=>true)).status,422);
 let calls=0;
 const fetcher=async(u,o)=>{calls++;assert.equal(u,'https://sample.onrender.com/api/chat');assert.equal(o.headers['X-WU-Edge-Secret'],'x'.repeat(40));assert.equal(o.redirect,'error');return Response.json({answer:'synthetic'})};
 const r=await handle(req('/api/chat',{message:'test'}),e,async()=>true,fetcher);assert.equal(r.status,200);assert.equal((await r.json()).answer,'synthetic');assert.equal(calls,1);
 assert.equal((await handle(req('/api/chat',{message:'test'}),{...e,WU_RENDER_URL:'https://other.example'},async()=>true,fetcher)).status,503);
});
