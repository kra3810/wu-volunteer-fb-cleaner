/* Synthetic frontend regression suite; no external services or real student data. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const threads={}, rows=[];
for(let i=1;i<=39;i++){
 const id='ref-'+i;
 threads[String(i)]={comment:{id,text:'ตัวอย่างกิจกรรมของ สมชาย 65000001',author:'สมชาย',isReply:false}};
 rows.push({fileName:'fixture.csv','สายสนทนา':String(i),commentId:id,
  'รหัสนักศึกษา':'65000001','ชื่อ':'สมชาย','นามสกุล':'ทดสอบ',
  'ประเภทงาน':'ใจอาสา','ลำดับที่':String(i),'ทีม':'1'});
}
const data={window:{WUAIData:{evidenceViewRows:()=>null}},
 rawThreadsData:{'fixture.csv':threads},allFilesData:{'fixture.csv':rows}};
vm.createContext(data);
vm.runInContext(fs.readFileSync('ai/raw.js','utf8'),data);
const api=data.window.WUAIRaw;
const result=api.collect({room:'fixture',file:'fixture.csv',combined:false},
 {topic:'all',scope:'file'},'วิเคราะห์ข้อความต้นฉบับ');
assert.equal(result.summary.scanned_threads,39);
assert.equal(result.summary.candidate_threads,39);
assert.equal(result.summary.selected_threads,39);
assert.equal(result.summary.skipped_threads,0);
assert.equal(result.summary.truncated_threads,0);
assert.equal(result.batches.length,5);
let sources=0;
for(const batch of result.batches){
 assert(batch.payload.threads.length<=8);
 assert(JSON.stringify(batch.payload.threads).length<=4310);
 for(const thread of batch.payload.threads){
  sources++;
  assert(batch.refs.has(thread.ref));
  assert.equal(thread.rows[0].source_ref,thread.comments[0].ref);
 }
}
assert.equal(sources,39);
const first=api.payloadForApproval(result,0,false);
const last=api.payloadForApproval(result,4,false);
assert.equal(first.threads[0].rows[0].student_id,last.threads[0].rows[0].student_id);
assert.equal(api.displayAliases(result,0).get('E1')['[รหัส 1]'],'65000001');
assert.equal(api.payloadForApproval(result,0,true).approved,true);
for(const masked of [first,last]){
 const text=JSON.stringify(masked);
 assert(!text.includes('65000001'));
 assert(!text.includes('สมชาย'));
 assert(!text.includes('ทดสอบ'));
 assert.equal(masked.allow_identifiers,false);
}
assert.equal(api.payloadForApproval(result,0,true).threads[0].rows[0].student_id,'65000001');

// Validate the summary UI without loading the full application or network.
// Home-screen data prompts are handled before any external model request.
const sidebarScript=fs.readFileSync('ai/sidebar.js','utf8');
const intentCode=sidebarScript.slice(sidebarScript.indexOf('function needsRoomContext('),
 sidebarScript.indexOf('const welcome=',sidebarScript.indexOf('function needsRoomContext(')));
const roomContext={};
vm.createContext(roomContext);
vm.runInContext(intentCode+'\nthis.needsRoomContext=needsRoomContext;',roomContext);
for(const prompt of ['สรุปข้อมูลในห้องนี้','ตรวจสอบข้อมูลซ้ำ','ตรวจสอบเลขทีมและลำดับ']){
 assert(roomContext.needsRoomContext(prompt),prompt);
}
assert(!roomContext.needsRoomContext('วิธีใช้งานเว็บเป็นอย่างไร'));
// UI must short-circuit these requests before fetching /api/chat.
assert(sidebarScript.indexOf('needsRoomContext(message)')<
 sidebarScript.indexOf("window.WUAIAgent.run(message"));
const code=fs.readFileSync('ai/sidebar.js','utf8');
const section=code.slice(code.indexOf('function renderRawReport('),code.indexOf('function renderRawExtras('));
class El{
 constructor(tag){this.tag=tag;this.children=[];this._text='';this.className='';this.classList={add:()=>{}};}
 set textContent(v){this._text=String(v)}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join(' ')}
 append(...items){this.children.push(...items)}
 appendChild(item){this.children.push(item);return item}
 insertBefore(item,before){this.children.splice(this.children.indexOf(before),0,item);return item}
 addEventListener(){}
}
const sandbox={
 document:{createElement:tag=>new El(tag)},
 formatAnswer:(node,str)=>{node.textContent=str},
 rawButton:label=>{const b=new El('button');b.textContent=label;return b},
};
vm.createContext(sandbox);
vm.runInContext(section+'\nthis.renderRawReport=renderRawReport;',sandbox);
const report={
 complete:true,scanned:39,candidate:39,processed:39,skipped:0,truncated:0,
 batches:2,ai:2,local:0,identified:false,
 synthesis:{answer:'ตรวจ [รหัส 1] [B1:E1] และ [B2:E1]',refs:['B1:E1','B2:E1']},
 items:[1,2].map(i=>({
  mode:'agent',count:i===1?8:7,answer:'มีข้อมูลสมมติให้ตรวจ [E1]',refs:['E1'],
  aliases:new Map([['E1',{'[รหัส 1]':'65000001'}]]),
  sourceRefs:new Map([['E1',{file:'fixture.csv',thread:String(i)}]]),
  threads:[{ref:'E1',studentIds:[i===1?'65000001':'65000002'],checkedComments:2,total_comments:2,checkedRows:1,total_rows:1,linked:1,unmatched:0}]
 }))
};
const container=new El('div');
sandbox.renderRawReport(container,{rawReport:report,evidenceRoom:'fixture'});
const flatten=node=>[node,...node.children.flatMap(flatten)];
const nodes=flatten(container);
assert.equal(nodes.filter(node=>node.tag==='details').length,3);
assert(nodes.some(node=>node.textContent.includes('ประเด็นสำคัญที่ควรตรวจสอบก่อน')));
assert(nodes.some(node=>node.tag==='button'&&node.textContent.includes('65000002')));
assert(nodes.some(node=>node.textContent.includes('รหัส 65000001')));
assert(nodes.some(node=>node.textContent.includes('ไม่ได้แปลว่าทุกคนมีปัญหา')));
assert(!nodes.some(node=>node.tag==='button'&&node.textContent.includes('หลักฐาน B2:E1')));
assert(nodes.some(node=>node.textContent.includes('2 จาก 2 แถว')));
console.log('PASS: 39 synthetic threads in 5 batches; no skipped data; stable masked IDs; verified UI citations');

// Hidden-reason evidence selection must not send unrelated threads.
rows[3].isFaded=true;
const hidden=api.evidenceIntent('ทำไมถึงมีรายการที่ถูกซ่อนด้วยเหตุผลอะไร');
assert(hidden&&hidden.hiddenOnly&&hidden.scope==='file');
const targeted=api.collect({room:'fixture',file:'fixture.csv',combined:false},hidden,'เหตุผลที่ซ่อน');
assert.equal(targeted.summary.selected_threads,1);
assert.equal(targeted.batches[0].refs.get('E1').thread,'4');
assert.equal(targeted.batches[0].payload.threads[0].rows[0].hidden,true);
assert.equal(api.intent('ตรวจต้นฉบับของแถวที่ถูกซ่อน').hiddenOnly,true);
assert.equal(api.evidenceIntent('ไม่ต้องอ่านต้นฉบับของแถวที่ซ่อน'),null);
assert.equal(api.evidenceIntent('ขอดูแถวซ่อน'),null);

assert.deepEqual(api.intent('ทำไมถึงมีรายการที่ถูกซ่อนด้วยเหตุผลอะไร'),hidden);
assert.equal(api.intent('ขอดูแถวซ่อน'),null);
assert.equal(api.intent('ไม่ต้องอ่านต้นฉบับของแถวที่ซ่อน'),null);
const sidebarSource=require('node:fs').readFileSync('ai/sidebar.js','utf8');
assert(!sidebarSource.includes('WUAIRaw?.intent(message)'));

assert.equal(JSON.stringify(api.intent('วิเคราะห์ว่าใบงานนี้มีจุดไหนที่ควรปรับปรุง')),JSON.stringify({topic:'all',scope:'file'}));
assert.equal(JSON.stringify(api.intent('ตรวจสอบความถูกต้องของรายชื่อในใบงาน')),JSON.stringify({topic:'all',scope:'file'}));
assert.equal(api.intent('สรุปจำนวนคนในใบงาน'),null);
assert.equal(api.intent('วิเคราะห์เว็บไซต์ว่าควรปรับปรุงอะไร'),null);
