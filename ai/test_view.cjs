const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
require('./lite.js');
test('hidden navigation invokes the same table action as an AI plan',()=>{
 const lite=globalThis.WUAILite;
 const action=lite.directViewIntent('พาไปดูที่ซ่อนไว้');
 assert.deepEqual(action,{kind:'filter',filter:'hidden'});
 for(const q of ['ทำไมถึงซ่อนไว้','ยกเลิกซ่อน','ซ่อนแถวนี้','ขอดูที่ซ่อนไว้และลบออก','เปรียบเทียบแถวซ่อน'])assert.equal(lite.directViewIntent(q),null);
 const src=fs.readFileSync('ai/sidebar.js','utf8');
 const code=src.slice(src.indexOf('function applyView('),src.indexOf('function queueRaw('));
 let scrolled=false, count=0;
 const nodes={searchInput:{value:'old'},tableHeader:{scrollIntoView(){scrolled=true}}};
 const ctx={activeCategoryFilters:['old'],context:()=>({room:'synthetic'}),viewState:()=>'same',byId:id=>nodes[id],window:{WUAIData:{currentView:()=>({rows:count})}},renderTable:()=>{count=ctx.activeCategoryFilters.includes('faded')?1:7}};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 assert.match(ctx.applyView(action,'same'),/1 แถว/);
 assert.equal(JSON.stringify(ctx.activeCategoryFilters),'["faded"]');assert.equal(nodes.searchInput.value,'');assert.equal(scrolled,true);
 assert.match(ctx.applyView(action,'changed'),/เปลี่ยนไปแล้ว/);
 assert.deepEqual(lite.execute(action,{groups:{}}).action,action);
});

test('shared evidence navigation supports all four native groups and refuses destructive requests',()=>{
 const lite=globalThis.WUAILite;
 const examples=[
 ['พาไปดูคนที่มาแทน','substitutes'],['เปิดดูรายการแจ้งรายชื่อตกหล่น','missings'],['ขอดูคนที่ยังไม่ส่งรูป','withoutImage'],['แสดงรายการขอคะแนนหลายด้าน','multiCategories']
 ];
 for(const [q,filter] of examples){
  const plan={kind:'observations',filter};
  assert.deepEqual(lite.directViewIntent(q),plan);
  assert.deepEqual(lite.execute(lite.parse(JSON.stringify(plan)),{observations:{[filter]:2}}).action,plan);
  assert.equal(lite.needsFull(q,{kind:'summary',scope:'all'}),true);
  assert.equal(lite.needsFull(q,plan),false);
  assert.match(lite.execute({kind:'observation_count',filter},{observations:{[filter]:2}}).answer,/2 รายการ/);
 }
 for(const q of ['ลบคนที่มาแทน','พาไปดูคนที่มาแทนและลบออก','ทำไมคนนี้มาแทน','คนมาแทนกี่คน'])assert.equal(lite.directViewIntent(q),null);
 assert.throws(()=>lite.validate({kind:'observations',filter:'unknown'}));
 const src=fs.readFileSync('ai/data.js','utf8');
 const snippet=src.slice(src.indexOf('const observationKeys='),src.indexOf('// Same eligibility'));
 const details={open:false};
 let scrolled=null;
 const nodes={fileSelectDropdown:{value:'test.csv'},substitutionStatsBar:{querySelector:()=>details}};
 for(const [,filter] of examples)nodes['wu-ai-evidence-'+filter]={scrollIntoView(){scrolled=filter}};
 const ctx={currentRoomId:'test',currentMode:'separate',document:{getElementById:id=>nodes[id]}};
 vm.createContext(ctx);vm.runInContext(snippet,ctx);
 ctx.captureObservations(Object.fromEntries(examples.map(([,k])=>[k,[{},{}]])));
 for(const [,filter] of examples){
  details.open=false;
  const result=ctx.openObservations(filter);
  assert.equal(result.count,2);assert.equal(result.opened,true);
  assert.equal(details.open,true);assert.equal(scrolled,filter);
 }
 delete nodes['wu-ai-evidence-substitutes'];
 assert.equal(ctx.openObservations('substitutes').opened,false);
 nodes.fileSelectDropdown.value='another.csv';
 assert.equal(ctx.openObservations('missings'),null);
});
