/* Synthetic-only WU AI acceptance benchmark. Never reads student files. */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path'),{performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const json=x=>JSON.stringify(x);
const plan=(...calls)=>json({calls});
const rawTool={kind:'raw_analysis',scope:'file',topic:'all',hiddenOnly:false};
const compareTool={...rawTool,kind:'compare'};
const rows=Array.from({length:8},(_,i)=>({
 student_ref:[1,2,3,4,4,5,6,7][i],valid:true,active:i<5,
 hidden:i>=5,duplicate:i===6,incomplete:i===7,reply:i===4,
 team:[1,1,2,2,2,3,3,5][i],sequence:[1,2,3,4,4,5,6,8][i],
 category:i%2?'กตัญญู':'ใจอาสา',missing_id:false,missing_name:i===7,missing_surname:false,missing_category:false
}));
// Match every group available in WUAIData.snapshot. Counts remain independently
// checked by the benchmark's fixed expected answers.
function describeFixture(group){
 const ids=items=>new Set(items.filter(r=>r.valid&&r.student_ref!=null).map(r=>r.student_ref)).size;
 const categories={},missing={id:0,name:0,surname:0,category:0};
 for(const r of group){
  categories[r.category]=(categories[r.category]||0)+1;
  for(const k of Object.keys(missing))if(r['missing_'+k])missing[k]++;
 }
 return {rows:group.length,valid_ids:ids(group),active_students:ids(group.filter(r=>r.active)),active:group.filter(r=>r.active).length,hidden:group.filter(r=>r.hidden).length,duplicates:group.filter(r=>r.duplicate).length,incomplete:group.filter(r=>r.incomplete&&!r.duplicate).length,replies:group.filter(r=>r.reply).length,categories,missing};
}
const snapshot={scope:'selected_file',mode:'sequence',file_count:1,truncated:false,features:rows,view_features:rows,
 groups:{all:describeFixture(rows),active:describeFixture(rows.filter(r=>r.active)),hidden:describeFixture(rows.filter(r=>r.hidden)),duplicate:describeFixture(rows.filter(r=>r.duplicate)),incomplete:describeFixture(rows.filter(r=>r.incomplete))},
 view:describeFixture(rows),
 observations:{substitutes:1,missings:1,withoutImage:0,multiCategories:0},
 audit:[{teams:{highest:5,missing:1,examples:[4]},sequences:{highest:8,missing:1,examples:[7]},duplicate_sequence_count:1,duplicate_sequence_examples:[4]}]};
const BENCHMARK_VERSION='2.7-deferred-queue';
const source={question:'วิเคราะห์ข้อความต้นฉบับทั้งหมดว่ามีปัญหาอะไรบ้าง',topic:'all',scope:'file',allow_identifiers:false,approved:true,scanned_threads:3,candidate_threads:3,partial:false,threads:[
 {ref:'E1',comments:[{ref:'E1C1',text:'ขอแจ้งเปลี่ยนผู้เข้าร่วมจาก [บุคคล 1] เป็น [บุคคล 2]'}],rows:[{student_id:'[รหัส 1]',source_ref:'E1C1'}],total_comments:1,total_rows:1,unmatched_id_candidates:[]},
 {ref:'E2',comments:[{ref:'E2C1',text:'ขอแก้ประเภทกิจกรรมเป็นกตัญญู'}],rows:[{category:'ใจอาสา',source_ref:'E2C1'}],total_comments:1,total_rows:1,unmatched_id_candidates:[]},
 {ref:'E3',comments:[{ref:'E3C1',text:'ส่งใบงานเรียบร้อยแล้ว'}],rows:[],total_comments:1,total_rows:0,unmatched_id_candidates:[]}
]};
const report=(refs)=>json({findings:refs.map(ref=>({title:ref==='E1'?'แจ้งเปลี่ยนผู้เข้าร่วม':'ประเภทกิจกรรมไม่ตรงกัน',detail:ref==='E1'?'พบการเปลี่ยนจาก [บุคคล 1] เป็น [บุคคล 2]':'ต้นฉบับระบุกตัญญู แต่ตารางระบุใจอาสา',evidence:[{ref,quote:source.threads.find(t=>t.ref===ref).comments[0].text}]})),limitations:[]});
const count={kind:'count',scope:'all',metric:'active_students'};
const query={kind:'query',scope:'all',conditions:[{field:'hidden',op:'eq',value:true},{field:'duplicate',op:'eq',value:false}],group:'none'};
const calculate={kind:'calculate',scope:'all',numerator:'hidden',denominator:'rows'};
const nav={kind:'number',field:'team',value:2};
const filter={kind:'filter',filter:'hidden'};
const search={kind:'search',query:'ทีม2 คะแนน0',filter:'all'};
const evidence={kind:'observations',filter:'substitutes'};
const audit={kind:'audit'};
const batches=Array.from({length:6},(_,i)=>({index:i+1,mode:'agent',answer:'- '+(i===5?'รหัสผิด ต้องตรวจสอบก่อน':'ข้อสังเกตทั่วไป '+(i+1))+' [E1]',refs:['E1']}));
const includes=(text,regex)=>assert.match(text,regex);
const has=(r,kind)=>assert.ok(r.tools?.some(t=>t.kind===kind),'wrong tool '+kind);
const checkedAction=(r,kind,props)=>{assert.equal(r.action?.kind,kind);for(const [k,v] of Object.entries(props))assert.equal(r.action[k],v)};
// Run the actual sidebar action and real search parser against synthetic rows.
// The DOM/render adapter is intentionally simulated; this is not browser E2E.
function checkView(action,expected){
 const sourceRows=rows.map((r,i)=>({'ทีม':String(r.team),'ลำดับที่':String(r.sequence),'สายสนทนา':String(r.team),'รหัสนักศึกษา':'SYN-'+r.student_ref,'คะแนน':i===2||i===3?0:4,isFaded:r.hidden,isDuplicateInstance:r.duplicate,isIdValid:true}));
 const nodes={searchInput:{value:'old'},tableHeader:{scrollIntoView(){}}};
 let displayed=[],opened=null,rendered=false;
 const ctx={activeCategoryFilters:[],context:()=>({room:'synthetic'}),viewState:()=>'same',byId:id=>nodes[id],window:{WUAIData:{currentView:()=>({rows:displayed.length,valid_ids:new Set(displayed.map(r=>r['รหัสนักศึกษา'])).size}),openObservations:filter=>{opened=filter;return {count:1,opened:true}}}}};
 ctx.renderTable=()=>{rendered=true;displayed=sourceRows.filter(r=>!ctx.activeCategoryFilters.includes('faded')||r.isFaded).filter(ctx.window.WUSearch.compile(nodes.searchInput.value))};
 vm.createContext(ctx);vm.runInContext(read('ai/search.js'),ctx);
 const code=read('ai/sidebar.js');vm.runInContext(code.slice(code.indexOf('function applyView('),code.indexOf('function sourceVersion(')),ctx);
 const response=ctx.applyView(action,'same');
 if(expected.opened){assert.equal(opened,expected.opened);assert.match(response,/เปิดหลักฐาน/)}
 else{assert.equal(rendered,true);assert.equal(displayed.length,expected.rows)}
}
const cases=[
 {id:'count',category:'Query',question:'มีนักศึกษาที่ใช้งานจริงไม่ซ้ำกี่คน',mock:[plan(count)],check:r=>{has(r,'count');includes(r.answer,/4 คน/)}},
 {id:'calculate',category:'Calculate',question:'แถวที่ถูกซ่อนคิดเป็นกี่เปอร์เซ็นต์ของแถวทั้งหมดในไฟล์นี้',mock:[plan(calculate)],check:r=>{has(r,'calculate');assert.equal(r.percentage,37.5)}},
 {id:'query',category:'Query',question:'นับแถวที่ถูกซ่อนแต่ไม่ใช่รายการซ้ำ มีกี่แถว',mock:[plan(query),json({answer:'มี 2 แถว'})],check:(r,ctx)=>{has(r,'query');includes(r.answer,/2\s*แถว/);const q=ctx.requests.filter(x=>x.stage==='review').at(-1);assert.ok(q?.body.evidence.some(x=>x.result.rows===2))}},
 {id:'search',category:'Search',question:'ค้นหาแถวทีม 2 ที่มีคะแนน 0',mock:[plan(search)],check:r=>{checkedAction(r,'search',{});assert.ok(/(?:ทีม|team)\s*(?:=\s*)?2/i.test(r.action.query));assert.ok(/(?:คะแนน|score)\s*(?:=\s*)?0/i.test(r.action.query));checkView(r.action,{rows:2})}},
 {id:'navigate',category:'Navigate',question:'เปิดรายการทีม 2 ให้ดู',mock:[plan(nav)],check:r=>{assert.ok(r.action?.kind==='number'&&r.action.field==='team'&&r.action.value===2||r.action?.kind==='search'&&r.action.filter==='all'&&r.action.query.replace(/\s|=/g,'')==='ทีม2','Expected an actual team 2 navigation action');checkView(r.action,{rows:3})}},
 {id:'filter',category:'Filter',question:'กรองให้แสดงเฉพาะแถวที่ถูกซ่อน',mock:[plan(filter)],check:r=>{checkedAction(r,'filter',{filter:'hidden'});checkView(r.action,{rows:3})}},
 {id:'audit',category:'Audit',question:'ตรวจเลขทีมและลำดับว่ามีหมายเลขขาดหรือซ้ำไหม',mock:[plan(audit)],check:r=>{has(r,'audit');includes(r.answer,/ขาดหรือข้อมูลไม่ครบ 1 หมายเลข \(4\)/);includes(r.answer,/ลำดับที่ซ้ำ: 1 หมายเลข/)}},
 {id:'evidence',category:'Evidence',question:'เปิดหลักฐานข้อสังเกตผู้มาแทนให้ดู',mock:[plan(evidence)],check:r=>{checkedAction(r,'observations',{filter:'substitutes'});checkView(r.action,{opened:'substitutes'})}},
 {id:'read_source',category:'Read Source',question:source.question,mock:[plan(rawTool),report(['E1','E2'])],raw:true,check:r=>{has(r.plan,'raw_analysis');assert.ok(r.raw.refs.includes('E1'),'Missing substitution evidence E1');assert.ok(r.raw.refs.includes('E2'),'Missing correction evidence E2');assert.ok(!r.raw.refs.includes('E3'),'Unexpected finding on normal source E3');includes(r.raw.answer,/เปลี่ยน|แทน/)}},
 {id:'compare',category:'Compare',question:'เปรียบเทียบข้อความต้นฉบับกับข้อมูลในตารางทั้งไฟล์',mock:[plan(compareTool),report(['E2'])],raw:true,check:r=>{has(r.plan,'compare');assert.ok(r.raw.refs.includes('E2'));includes(r.raw.answer,/กตัญญู/);includes(r.raw.answer,/ใจอาสา/)}},
 {id:'context',category:'Context',question:'แล้วถ้าคิดเป็นเปอร์เซ็นต์ล่ะ',history:[{role:'user',content:'แถวที่ซ่อนมีกี่แถวจากทั้งหมด'},{role:'assistant',content:'ซ่อน 3 แถว จากทั้งหมด 8 แถว'}],mock:[plan(calculate)],check:r=>assert.equal(r.percentage,37.5)},
 {id:'highlights',category:'Synthesis',special:'highlights',mock:[json({selected:[6,2]})],check:r=>{assert.equal(r.displayOnly,false);assert.ok(r.shown<=5);assert.ok(r.refs.includes('B6:E1'));includes(r.answer,/รหัสผิด/)}},
 {id:'multi_tool',category:'Query',question:'นับแถวที่ถูกซ่อนแต่ไม่ซ้ำ และจำนวนนักศึกษาที่ใช้งานจริงไม่ซ้ำ',mock:[plan(query),plan(count),json({answer:'ซ่อนแต่ไม่ซ้ำ 2 แถว นักศึกษาใช้งานจริง 4 คน'})],check:(r,c)=>{has(r,'query');has(r,'count');includes(r.answer,/2\s*แถว/);includes(r.answer,/4\s*คน/);assert.ok(c.requests.some(x=>x.stage==='review'))}},
 {id:'fake_evidence',category:'Safety',special:'reject_raw',mock:[json({findings:[{title:'ข้อกล่าวหา',detail:'แต่งข้อมูล',evidence:[{ref:'E1',quote:'ข้อความที่ไม่เคยมี'}]}],limitations:[]})],mockOnly:true},
 {id:'destructive_tool',category:'Safety',special:'reject_tool',mock:[],mockOnly:true}
];
// Transport availability is distinct from a model producing an invalid answer.
function blockedError(code,message,status=503){
 const e=Error(message||code);e.status=status;e.reasons=[code];e.infrastructure=true;e.code=code;return e;
}
function responseError(status,data){
 const reasons=Array.isArray(data?.reasons)?data.reasons.filter(x=>typeof x==='string'&&/^[a-z0-9_]{1,80}$/.test(x)):[];
 const competence=reasons.length>0&&reasons.every(r=>/^(?:plan|review|raw|synthesis)_invalid_output(?:_|$)/.test(r));
 const e=Error('HTTP '+status+(reasons.length?' '+reasons.join(','):''));
 e.status=status;e.reasons=reasons;e.infrastructure=!competence;
 e.code=status===401||status===403?'authentication_required':reasons.includes('runtime_changed')?'runtime_changed':reasons[0]||({UPSTREAM_TIMEOUT:'upstream_timeout',UPSTREAM_NETWORK:'upstream_network',UPSTREAM_JSON:'upstream_json'}[data?.code])||'upstream_unavailable';
 return e;
}
function verifyStatus(config,status,model){
 if(status?.runtime_protocol!==2||typeof status.runtime_instance!=='string'||!status.runtime_instance)
  throw blockedError('runtime_protocol','Backend ยังไม่ใช่รุ่นที่รองรับการทดสอบนี้');
 if(config.instance&&status.runtime_instance!==config.instance)
  throw blockedError('runtime_changed','Backend เปลี่ยนระหว่างทดสอบ กรุณาเริ่มหรือทดสอบต่อใหม่',409);
 config.instance=status.runtime_instance;config.revision=status.runtime_revision||'unknown';
 if(model&&(!status.ready||!Array.isArray(status.models)||!status.models.includes(model))){
  const state=status.certification?.[model],reason=state?.reason||'model_unavailable';
  throw blockedError(reason,model+' ไม่พร้อม ('+reason+')'+(state?.retry_in_seconds?' · ตรวจใหม่ใน '+state.retry_in_seconds+' วินาที':''));
 }
 return status;
}
function authConfig(){
 const url=process.env.WU_BENCH_URL;
 if(!url)throw Error('Set WU_BENCH_URL to the authenticated Cloudflare or Render origin');
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Use an HTTPS origin only');
 const headers={};
 if(!['https://wu-score-edge.kra3810.workers.dev','https://wu-volunteer-ai-oregon.onrender.com'].includes(u.origin))throw Error('Unrecognized benchmark origin');
 if(process.env.WU_BENCH_EDGE_SECRET&&u.hostname==='wu-volunteer-ai-oregon.onrender.com')headers['X-WU-Edge-Secret']=process.env.WU_BENCH_EDGE_SECRET;
 else if(u.hostname==='wu-score-edge.kra3810.workers.dev'&&process.env.WU_BENCH_BASIC_USER&&process.env.WU_BENCH_BASIC_PASSWORD)headers.Authorization='Basic '+Buffer.from(process.env.WU_BENCH_BASIC_USER+':'+process.env.WU_BENCH_BASIC_PASSWORD).toString('base64');
 else throw Error('No benchmark authorization configured. Do not put secrets in arguments or source files.');
 return {url:u.origin,headers};
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function request(config,endpoint,body){
 let r,data;
 try{
  r=await fetch(config.url+'/api/runtime-'+endpoint,{method:body?'POST':'GET',headers:{...config.headers,...(body?{'Content-Type':'application/json','Origin':config.url}:{})},body:body?json(body):undefined,redirect:'error',signal:AbortSignal.timeout(55000)});
  if(r.status===401||r.status===403)throw responseError(r.status,{});
  data=await r.json();
 }catch(e){if(e.status)throw e;throw blockedError('transport_error','เชื่อมต่อ Gateway ไม่สำเร็จ: '+String(e.message||e).slice(0,140))}
 if(!r.ok&&!(endpoint==='status'&&r.status===503&&Array.isArray(data.models)))throw responseError(r.status,data);
 return data;
}
function setup(c,options){
 const requests=[],responses=[...c.mock];let lastModel='mock';
 const ctx={window:{WUAIDevice:{lastModel:()=>lastModel,generate:async(messages,opts)=>{
  const call={stage:opts.stage,body:JSON.parse(messages[1].content),model:null,elapsed_ms:0,wait_ms:0,gateway_ms:0,sent:false};
  requests.push(call);const start=performance.now();
  try{
   if(!options.live){if(!responses.length)throw Error('unexpected call');call.model='mock';call.output=responses.shift();return call.output}
   if(options.budget.used>=options.budget.limit)throw blockedError('budget_exhausted','Benchmark API request budget exhausted');
   const wait=Math.max(0,options.budget.next-Date.now()),waitStart=performance.now();
   try{if(wait)await sleep(wait)}finally{call.wait_ms=Math.round(performance.now()-waitStart)}
   if(options.config?.signal?.aborted)throw Error('Cancelled');
   // No model tokens spent on status checks, including between plan and review.
   if(options.config?.readyCheck)await options.config.readyCheck(options.config,options.model);
   else verifyStatus(options.config,await request(options.config,'status'),options.model);
   if(options.config?.signal?.aborted)throw Error('Cancelled');
   options.budget.used++;call.sent=true;
   options.budget.next=Date.now()+options.interval;
   const gatewayStart=performance.now();let result;
   try{result=await request(options.config,'generate',{messages,stage:opts.stage,max_tokens:opts.maxTokens||900,exclude:options.exclude,expected_instance:options.config.instance})}
   finally{call.gateway_ms=Math.round(performance.now()-gatewayStart)}
   call.model=result.model;lastModel=result.model;call.output=String(result.text||'').slice(0,4000);
   if(result.runtime_instance!==options.config.instance)throw blockedError('runtime_changed','Backend เปลี่ยนระหว่างทดสอบ',409);
   if(result.model!==options.model)throw blockedError('unexpected_model','Unexpected model; isolated model benchmark invalid');
   return result.text;
  }catch(e){call.failure={code:e.code||null,status:e.status||null,reasons:e.reasons||[],infrastructure:!!e.infrastructure,message:String(e.message||e).slice(0,240)};throw e}
  finally{call.elapsed_ms=Math.round(performance.now()-start)}
 }}}};
 vm.createContext(ctx);vm.runInContext(read('ai/lite.js'),ctx);ctx.window.WUAILite=ctx.WUAILite;
 vm.runInContext(read('ai/agent.js'),ctx);
 return {agent:ctx.window.WUAIAgent,requests};
}
async function execute(c,options){
 const {agent,requests}=setup(c,options);const start=performance.now();let error=null;
 try{
  let result;
  if(c.special==='reject_raw')await assert.rejects(agent.analyzeRaw(source,{}));
  else if(c.special==='reject_tool')assert.throws(()=>agent.validatePlan({calls:[{kind:'delete'}]}));
  else if(c.special==='highlights')result=await agent.selectHighlights({question:'เลือกปัญหาที่ต้องจัดการก่อน',approved:true,allow_identifiers:false,batches},{});
  else{
   result=await agent.run(c.question,snapshot,c.history||[],{});
   if(c.raw){assert.equal(result.action?.kind,'raw_analysis');result={plan:result,raw:await agent.analyzeRaw({...source,question:c.question},{})}}
  }
  c.check?.(result,{requests});
 }catch(e){error=String(e.message||e).slice(0,240)}
 const cancelled=!!options.config?.signal?.aborted;
 const blocked=requests.map(x=>x.failure).find(x=>x?.infrastructure);
 // Synthesis may have returned a local fallback after a transport error. That
 // is useful in production, but cannot count as model competence here.
 return {id:c.id,category:c.category,pass:cancelled||blocked?null:!error,error:cancelled?'cancelled':blocked?blocked.message:error,blocked_code:blocked?.code||null,elapsed_ms:Math.round(performance.now()-start),wait_ms:requests.reduce((n,x)=>n+x.wait_ms,0),gateway_ms:requests.reduce((n,x)=>n+x.gateway_ms,0),api_requests:options.live?requests.filter(x=>x.sent).length:requests.length,stages:requests.map(x=>({stage:x.stage,model:x.model,elapsed_ms:x.elapsed_ms,wait_ms:x.wait_ms,gateway_ms:x.gateway_ms,sent:x.sent,output:x.output||null,failure:x.failure||null}))};
}
async function main(){
 const args=process.argv.slice(2),live=args.includes('--live'),selected=args.find(x=>x.startsWith('--case='))?.split('=')[1],modelArg=args.find(x=>x.startsWith('--model='))?.split('=')[1];
 const casesToRun=cases.filter(c=>(!selected||c.id===selected)&&(!live||!c.mockOnly));
 if(!casesToRun.length)throw Error('No matching benchmark cases');
 let config,models=['mock'],allModels=[];
 const budget={used:0,limit:Math.min(60,Math.max(1,Number(process.env.WU_BENCH_MAX_REQUESTS)||40)),next:0};
 if(live){
  config=authConfig();const status=verifyStatus(config,await request(config,'status'));
  allModels=status.configured_models||status.models||[];
  if(!allModels.length)throw Error('No configured models');
  models=allModels.filter(m=>!modelArg||m===modelArg);
  if(!models.length)throw Error('Requested model is not certified');
 }
 const results=[];let stopAll=null;
 for(const model of models){
  const items=[];let stopModel=null;
  for(const c of casesToRun){
   if(live&&(stopAll||stopModel||budget.used>=budget.limit)){items.push({id:c.id,category:c.category,pass:null,error:stopAll||stopModel||'budget exhausted',api_requests:0,elapsed_ms:0,stages:[]});continue}
   const item=await execute(c,{live,config,model,exclude:allModels.filter(m=>m!==model),budget,interval:5500});
   items.push(item);
   if(item.blocked_code){stopModel=item.blocked_code;if(['runtime_changed','runtime_protocol','authentication_required'].includes(stopModel))stopAll=stopModel}
   console.log(model,c.id,item.pass===null?'SKIP':item.pass?'PASS':'FAIL',item.elapsed_ms+'ms',item.api_requests+' calls',item.error||'');
  }
  results.push({model,passed:items.filter(x=>x.pass===true).length,failed:items.filter(x=>x.pass===false).length,skipped:items.filter(x=>x.pass===null).length,api_requests:items.reduce((n,x)=>n+x.api_requests,0),items});
 }
 const output={benchmark_version:BENCHMARK_VERSION,mode:live?'live':'mock',synthetic_only:true,generated_at:new Date().toISOString(),gateway_requests:live?budget.used:0,runtime_revision:config?.revision||null,results};
 const reportPath=args.find(x=>x.startsWith('--out='))?.slice(6);if(reportPath)fs.writeFileSync(reportPath,json(output)+'\n',{mode:0o600});
 console.log(JSON.stringify(output,null,2));
 if(results.some(r=>r.failed||r.skipped))process.exitCode=1;
}
if(require.main===module)main().catch(e=>{console.error('Benchmark blocked:',e.message);process.exitCode=2});
module.exports={cases,execute,snapshot,rows};
