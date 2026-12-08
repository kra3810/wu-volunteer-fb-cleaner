const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('ai/sidebar.js','utf8');
const ctx={};vm.createContext(ctx);
vm.runInContext(src.slice(src.indexOf('function isGeneralZeroScore('),src.indexOf("byId('wu-ai-form').addEventListener('submit'")),ctx);
const original={rawVersion:'v1',rawScope:'file',evidenceRoom:'room',rawReport:{complete:false,items:[{batchIndex:0,answer:'- พบข้อมูลไม่ครบ [E1]',refs:['E1']},{batchIndex:2,answer:'- แจ้งมาแทน [รหัส 3] [E2]',refs:['E2']}]}};
test('follow-up selects matching verified findings without making a fresh API call',()=>{
 const r=ctx.followupFromReport('แล้วคนที่มาแทนมีใครบ้าง',[original],'view','v1');
 assert.match(r.rawReport.synthesis.answer,/มาแทน/);
 assert.ok(!r.rawReport.synthesis.answer.includes('ข้อมูลไม่ครบ'));
 assert.deepEqual(Array.from(r.rawReport.synthesis.refs),['B3:E2']);
 assert.equal(r.rawReport.complete,false);
 assert.equal(r.privateSearch,true);
 const next=ctx.followupFromReport('เปิดรายการของคนเหล่านั้นให้ดู',[original,r],'view','v1');
 assert.deepEqual(Array.from(next.rawReport.synthesis.refs),['B3:E2']);
});
test('changed source or view prevents stale report reuse',()=>{
 assert.equal(ctx.followupFromReport('แล้วคนที่มาแทนมีใครบ้าง',[original],'view','v2'),null);
 assert.equal(ctx.followupFromReport('แล้วคนที่มาแทนมีใครบ้าง',[{...original,rawScope:'view',expectedView:'old'}],'view','v1'),null);
});

test('score check uses current row scores only and labels zero scores cautiously',()=>{
 ctx.allFilesData={file:[{'สายสนทนา':'2','รหัสนักศึกษา':'65000001','ประเภทงาน':'ใจอาสา',isIdValid:true,manualScore:0},{'สายสนทนา':'2','รหัสนักศึกษา':'65000002','ประเภทงาน':'ใจอาสา',isIdValid:true,manualScore:4}]};
 ctx.fileScores={file:{base:4,custom:{}}};ctx.getBonusScore=()=>0;
 const report={items:[{batchIndex:2,refs:['E2'],sourceRefs:new Map([['E2',{file:'file',thread:'2'}]])}]};
 const r=ctx.scoreFollowup(report,new Set(['B3:E2']));
 assert.match(r.answer,/65000001/);assert.ok(!r.answer.includes('65000002'));
 assert.match(r.answer,/ไม่ใช่ข้อยืนยัน/);
});

test('general zero-score question uses current table, not prior evidence',()=>{
 assert.equal(ctx.isGeneralZeroScore('มีใครที่ยังไม่ได้คะแนนบ้าง'),true);
 assert.equal(ctx.isGeneralZeroScore('แล้วคนเหล่านั้นมีใครยังไม่ได้คะแนนบ้าง'),false);
 assert.equal(ctx.followupFromReport('มีใครที่ยังไม่ได้คะแนนบ้าง',[original],'view','v1'),null);
 let action;
 ctx.applyView=(a)=>{action=a;return 'พบ 2 แถว'};
 ctx.window={WUAIData:{currentView:()=>({filtered:true}),evidenceViewRows:()=>[{'รหัสนักศึกษา':'65000001',isIdValid:true},{'รหัสนักศึกษา':'65000002',isIdValid:true}]}};
 const r=ctx.zeroScoreFromTable({room:'room',file:'file'},'view');
 assert.equal(action.query,'แถวใช้งานจริง คะแนน0');
 assert.match(r.text,/พบ 2 แถว/);assert.match(r.text,/65000002/);assert.equal(r.localOnly,true);
});
test('open cited records actually invokes the table filter, and empty refs do not show unrelated rows',()=>{
 let calls=0;ctx.applyView=a=>{calls++;assert.equal(a.query,'สายชุด:2,3');return 'พบ 4 แถว'};
 const report={items:[{batchIndex:2,refs:['E2','E3'],sourceRefs:new Map([['E2',{file:'file',thread:'2'}],['E3',{file:'file',thread:'3'}]])}]};
 assert.match(ctx.openPriorRecords(report,new Set(['B3:E2','B3:E3']),{file:'file'},'view'),/พบ 4 แถว/);
 assert.match(ctx.openPriorRecords(report,new Set(),{file:'file'},'view'),/ไม่ได้เปลี่ยนตาราง/);
 assert.equal(calls,1);
});
test('search set filters match any specified ID or thread and exclude inactive zero-score rows',()=>{
 const c={window:{}};vm.createContext(c);vm.runInContext(fs.readFileSync('ai/search.js','utf8'),c);
 const compile=c.window.WUSearch.compile;
 const row=(id,thread,score,hidden=false)=>({'รหัสนักศึกษา':id,'สายสนทนา':thread,'คะแนน':score,isFaded:hidden});
 assert.equal(compile('สายชุด:2,3')(row('65000001','3',1)),true);
 assert.equal(compile('สายชุด:2,3')(row('65000001','4',1)),false);
 assert.equal(compile('รหัสชุด:65000001,65000002')(row('65000002','4',1)),true);
 assert.equal(compile('แถวใช้งานจริง คะแนน0')(row('65000001','3',0,true)),false);
 assert.equal(compile('แถวใช้งานจริง คะแนน0')(row('65000001','3',0)),true);
 assert.equal(compile('แถวใช้งานจริง คะแนน0','totals')({_mergedScoreMap:{a:0,b:4}}),false);
});
