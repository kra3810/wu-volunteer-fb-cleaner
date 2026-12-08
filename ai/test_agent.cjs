const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
function setup(responses){
 const calls=[];
 const ctx={window:{WUAIDevice:{generate:async(messages,options)=>{calls.push({messages,options});if(!responses.length)throw Error('unexpected call');return responses.shift()}}}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('ai/lite.js','utf8'),ctx);ctx.window.WUAILite=ctx.WUAILite;
 vm.runInContext(fs.readFileSync('ai/agent.js','utf8'),ctx);
 return {a:ctx.window.WUAIAgent,calls};
}
test('model selects original evidence rather than a summary, and cannot write',async()=>{
 const {a,calls}=setup(['{"calls":[{"kind":"raw_analysis","scope":"file","topic":"all","hiddenOnly":false}]}']);
 const r=await a.run('ตรวจคุณภาพใบงาน',{scope:'selected_file'},[]);
 assert.equal(r.action.kind,'raw_analysis');assert.equal(calls.length,1);
 assert.throws(()=>a.validatePlan({calls:[{kind:'delete'}]}));
 assert.throws(()=>a.validatePlan({calls:[{kind:'filter',filter:'all'},{kind:'audit'}]}));
});
test('exact feature counts distinguish rows from people',()=>{
 const {a}=setup([]);
 const r=a.query({scope:'all',conditions:[{field:'hidden',op:'eq',value:true}],group:'reply'},{features:[
 {hidden:true,reply:true,valid:true,student_ref:1,active:false},
 {hidden:true,reply:false,valid:true,student_ref:1,active:false},
 {hidden:false,reply:false,valid:true,student_ref:2,active:true}
 ]});
 assert.equal(r.rows,2);assert.equal(r.valid_ids,1);assert.equal(r.active_students,0);
});
test('raw analysis receives source text and rejects invalid citations',async()=>{
 const payload={question:'ตรวจข้อความ',threads:[{ref:'E1',comments:[{text:'synthetic source'}]}]};
 const {a,calls}=setup([JSON.stringify({findings:[{title:'ผลตรวจ',detail:'พบข้อความทดสอบ',evidence:[{ref:'E1',quote:'synthetic source'}]}],limitations:[]}),JSON.stringify({findings:[{title:'แต่งหลักฐาน',detail:'ข้อความไม่ตรง',evidence:[{ref:'E1',quote:'fabricated source'}]}],limitations:[]})]);
 const result=await a.analyzeRaw(payload,{});
 assert.equal(result.mode,'agent');assert.equal(result.refs[0],'E1');
 assert(calls[0].messages[1].content.includes('synthetic source'));
 await assert.rejects(a.analyzeRaw(payload,{}));
});
test('synthesis carries only real cross-batch evidence',async()=>{
 const {a}=setup(['a [B1:E1]\nb [B2:E1]']);
 const r=await a.synthesize({question:'ตรวจ',batches:[{index:1,mode:'agent',answer:'a [E1]',refs:['E1']},{index:2,mode:'agent',answer:'b [E1]',refs:['E1']}]},{});
 assert.equal(r.refs.length,2);
});

test('prompt-based JSON is still validated; malformed or unknown tools cannot execute',async()=>{
 const {a,calls}=setup(['{"calls":[{"kind":"delete"}]}','<think></think>\n'+String.fromCharCode(96,96,96)+'json\n{"calls":[{"kind":"help"}]}\n'+String.fromCharCode(96,96,96)]);
 const r=await a.run('สวัสดี คุณทำอะไรได้บ้าง',{scope:'selected_file'},[]);
 assert.equal(calls.length,2);assert.equal(r.tools[0].kind,'help');
});

test('agent can request a second tool after actual query results',async()=>{
 const {a,calls}=setup([
  '{"calls":[{"kind":"query","scope":"all","conditions":[],"group":"none"}]}',
  '{"calls":[{"kind":"count","scope":"all","metric":"active_students"}]}',
  '{"answer":"นักศึกษาที่ใช้งานจริง 1 คน"}'
 ]);
 const result=await a.run('ตรวจจำนวนคนและแถว',{scope:'selected_file',features:[{student_ref:1,valid:true,active:true}],groups:{all:{active_students:1}}},[]);
 assert.equal(result.tools.length,2);assert.equal(calls.length,3);
 assert(calls[1].messages[1].content.includes('"active_students":1'));
 assert(calls[2].messages[1].content.includes('นักศึกษาใช้งานจริงไม่ซ้ำ 1 คน'));
});
test('agent refuses a repeated tool plan instead of pretending it obtained more evidence',async()=>{
 const plan='{"calls":[{"kind":"query","scope":"all","conditions":[],"group":"none"}]}';
 const {a}=setup([plan,plan,plan]);
 await assert.rejects(a.run('ตรวจข้อมูล',{features:[]},[]),/เครื่องมือซ้ำ/);
});

test('synthesis rejects fabricated details even with real citation IDs',async()=>{
 const {a}=setup(['ทีม 7 มาแทนตามรหัสที่ระบุ [B1:E1]']);
 await assert.rejects(a.synthesize({question:'ตรวจ',batches:[{index:1,mode:'agent',answer:'ทีม 7 มาแทนสมาชิก [E1]',refs:['E1']},{index:2,mode:'agent',answer:'ทีม 9 ไม่ระบุรหัส [E1]',refs:['E1']}]},{}),/ไม่อยู่ในข้อค้นพบเดิม/);
});

test('calculate returns exact percentage without model arithmetic and rejects mixed units',async()=>{
 const {a}=setup(['{"calls":[{"kind":"calculate","scope":"all","numerator":"hidden","denominator":"rows"}]}']);
 const r=await a.run('ซ่อนกี่เปอร์เซ็นต์',{groups:{all:{hidden:3,rows:8}}},[]);
 assert.equal(r.percentage,37.5);
 assert.throws(()=>a.validatePlan({calls:[{kind:'calculate',scope:'all',numerator:'active_students',denominator:'rows'}]}));
});
test('compare routes to the original evidence consent workflow',async()=>{
 const {a}=setup(['{"calls":[{"kind":"compare","scope":"file","topic":"all","hiddenOnly":false}]}']);
 const r=await a.run('เปรียบเทียบต้นฉบับกับตาราง',{scope:'selected_file'},[]);
 assert.equal(r.action.kind,'raw_analysis');
 assert.equal(r.tools[0].kind,'compare');
});

test('one summary call selects important findings by immutable candidate ID',async()=>{
 const {a,calls}=setup(['{"selected":[6,2]}']);
 const batches=Array.from({length:6},(_,i)=>({index:i+1,mode:'agent',refs:['E1'],answer:'- ข้อมูลไม่ครบ '+(i+1)+' [E1]'}));
 const r=await a.selectHighlights({question:'ตรวจ',approved:true,allow_identifiers:false,batches});
 assert.equal(calls.length,1);
 assert.match(r.answer,/ข้อมูลไม่ครบ 6 \[B6:E1\]/);
 assert.equal(r.shown,2);assert.equal(r.totalFindings,6);
 assert.equal(r.displayOnly,false);
});
test('summary fallback selects at most five verified items and prioritizes discrepancies',async()=>{
 const {a}=setup(['{"selected":[999]}']);
 const batches=Array.from({length:6},(_,i)=>({index:i+1,mode:'agent',refs:['E1'],answer:'- '+(i===5?'รหัสผิด':'ข้อมูลไม่ครบ')+' [E1]'}));
 const r=await a.selectHighlights({question:'ตรวจ',batches});
 assert.equal(r.shown,5);assert.equal(r.displayOnly,true);
 assert.match(r.answer,/^- รหัสผิด \[B6:E1\]/);
});

test('navigation intent repairs prose-style query before executing and accepts exact equivalent search',async()=>{
 const {a,calls}=setup([
  '{"calls":[{"kind":"query","scope":"all","conditions":[{"field":"team","op":"eq","value":2}],"group":"none"}]}',
  '{"calls":[{"kind":"search","query":"ทีม2","filter":"all"}]}'
 ]);
 const r=await a.run('เปิดรายการทีม 2 ให้ดู',{features:[]},[]);
 assert.equal(r.action.kind,'search');assert.equal(r.action.query,'ทีม2');assert.equal(calls.length,2);
 assert.match(calls[1].messages[0].content,/explicit requested numeric table conditions/);
});
test('search repair retains both numeric conditions rather than silently applying part',async()=>{
 const {a,calls}=setup([
  '{"calls":[{"kind":"number","field":"team","value":2}]}',
  '{"calls":[{"kind":"search","query":"ทีม2 คะแนน0","filter":"all"}]}'
 ]);
 const r=await a.run('ค้นหาแถวทีม 2 ที่มีคะแนน 0',{features:[]},[]);
 assert.equal(r.action.query,'ทีม2 คะแนน0');assert.equal(calls.length,2);
});
test('repeated review is corrected without re-executing the same tool',async()=>{
 const query={kind:'query',scope:'all',conditions:[{field:'hidden',op:'eq',value:true}],group:'none'};
 const count={kind:'count',scope:'all',metric:'active_students'};
 const plan=p=>JSON.stringify({calls:p});
 const {a,calls}=setup([plan([query]),plan([query]),plan([query,count]),'{"answer":"ซ่อน 1 แถว ใช้งานจริง 1 คน"}']);
 const r=await a.run('นับแถวซ่อนและนักศึกษาที่ใช้งานจริง',{features:[{hidden:true,valid:true,active:true,student_ref:1}],groups:{all:{active_students:1}}},[]);
 assert.equal(r.tools.length,2);assert.equal(calls.length,4);
 assert.match(calls[2].messages[0].content,/repeated an executed tool/);
});
test('compound question does not prematurely return a single count',async()=>{
 const count={kind:'count',scope:'all',metric:'active_students'};
 const {a,calls}=setup([JSON.stringify({calls:[count]}),'{"calls":[{"kind":"count","scope":"all","metric":"hidden"}]}','{"answer":"ใช้งานจริง 1 คน ซ่อน 1 แถว"}']);
 const r=await a.run('นับจำนวนนักศึกษาที่ใช้งานจริงและแถวซ่อน',{groups:{all:{active_students:1,hidden:1}}},[]);
 assert.equal(r.tools.length,2);assert.equal(calls.length,3);
});


test('live count-count-calculate trace returns exact numeric result without extra review',async()=>{
 const {a,calls}=setup([
  '{"calls":[{"kind":"count","scope":"all","metric":"hidden"},{"kind":"count","scope":"all","metric":"rows"}]}',
  '{"calls":[{"kind":"calculate","scope":"all","numerator":"hidden","denominator":"rows"}]}'
 ]);
 const r=await a.run('แถวที่ถูกซ่อนคิดเป็นกี่เปอร์เซ็นต์ของแถวทั้งหมดในไฟล์นี้',{groups:{all:{hidden:3,rows:8}}},[]);
 assert.equal(r.percentage,37.5);assert.equal(r.numerator,3);assert.equal(r.denominator,8);
 assert.match(r.answer,/37\.5%/);assert.equal(calls.length,2);
});
test('percentage request cannot end with a count or model-only arithmetic',async()=>{
 const {a,calls}=setup([
  '{"calls":[{"kind":"count","scope":"all","metric":"hidden"}]}',
  '{"answer":"99%"}',
  '{"calls":[{"kind":"calculate","scope":"all","numerator":"hidden","denominator":"rows"}]}'
 ]);
 const r=await a.run('แถวที่ซ่อนคิดเป็นร้อยละเท่าไร',{groups:{all:{hidden:3,rows:8}}},[]);
 assert.equal(r.percentage,37.5);assert.match(r.answer,/37\.5%/);assert.equal(calls.length,3);
});
test('compound calculation retains numeric evidence and answers additional request',async()=>{
 const {a,calls}=setup([
  '{"calls":[{"kind":"calculate","scope":"all","numerator":"hidden","denominator":"rows"}]}',
  '{"calls":[{"kind":"count","scope":"all","metric":"active_students"}]}',
  '{"answer":"ซ่อน 37.5% และนักศึกษา 4 คน"}'
 ]);
 const r=await a.run('ซ่อนกี่เปอร์เซ็นต์และมีคนใช้งานจริงกี่คน',{groups:{all:{hidden:3,rows:8,active_students:4}}},[]);
 assert.equal(r.percentage,37.5);assert.equal(r.calculations.length,1);assert.match(r.answer,/4 คน/);assert.equal(calls.length,3);
});

test('negated duplicate condition must survive query planning',async()=>{
 const {a,calls}=setup([
  '{"calls":[{"kind":"count","scope":"hidden","metric":"rows"}]}',
  '{"calls":[{"kind":"query","scope":"all","conditions":[{"field":"hidden","op":"eq","value":true},{"field":"duplicate","op":"eq","value":false}],"group":"none"}]}',
  '{"answer":"มี 2 แถว"}'
 ]);
 const features=[{hidden:true,duplicate:false},{hidden:true,duplicate:true},{hidden:true,duplicate:false}];
 const r=await a.run('นับแถวที่ถูกซ่อนแต่ไม่ใช่รายการซ้ำ มีกี่แถว',{features},[]);
 assert.equal(r.tools[0].kind,'query');assert.equal(calls.length,3);
 assert.match(calls[1].messages[0].content,/BOTH conditions/);
 assert.equal(JSON.parse(calls[2].messages[1].content).evidence[0].result.rows,2);
});
test('ordinary unique-person count is not treated as a negative duplicate row query',async()=>{
 const {a,calls}=setup(['{"calls":[{"kind":"count","scope":"all","metric":"active_students"}]}']);
 const r=await a.run('นับจำนวนนักศึกษาที่ใช้งานจริงไม่ซ้ำ',{groups:{all:{active_students:4}}},[]);
 assert.equal(calls.length,1);assert.match(r.answer,/4 คน/);
});
test('broad raw audit rechecks overlooked explicit change request using real quotes only',async()=>{
 const threads=[
  {ref:'E1',comments:[{text:'ขอแจ้งเปลี่ยนผู้เข้าร่วมจาก [บุคคล 1] เป็น [บุคคล 2]'}],rows:[]},
  {ref:'E2',comments:[{text:'ขอแก้ประเภทกิจกรรมเป็นกตัญญู'}],rows:[{category:'ใจอาสา'}]},
  {ref:'E3',comments:[{text:'ส่งใบงานเรียบร้อยแล้ว'}],rows:[]}
 ];
 const report=refs=>JSON.stringify({findings:refs.map(ref=>({title:'ข้อสังเกต',detail:'ตรวจสอบการจับคู่',evidence:[{ref,quote:threads.find(t=>t.ref===ref).comments[0].text}]})),limitations:[]});
 const {a,calls}=setup([report(['E2','E3']),report(['E1','E2'])]);
 const r=await a.analyzeRaw({topic:'all',question:'วิเคราะห์ข้อความต้นฉบับทั้งหมดว่ามีปัญหาอะไรบ้าง',threads},{});
 assert.deepEqual(Array.from(r.refs),['E1','E2']);assert.equal(calls.length,2);
 assert.match(calls[1].messages[0].content,/E1/);
});
test('unresolved broad audit explicitly discloses omitted change instead of fabricating evidence',async()=>{
 const threads=[{ref:'E1',comments:[{text:'แจ้งเปลี่ยนสมาชิก'}]}];
 const response='{"findings":[],"limitations":["ยังตรวจสอบไม่ได้"]}';
 const {a,calls}=setup([response,response]);
 const r=await a.analyzeRaw({topic:'all',question:'ตรวจสอบปัญหาทั้งหมด',threads},{});
 assert.equal(calls.length,2);assert.equal(r.refs.length,0);assert.match(r.answer,/ไม่ควรสรุปว่าตรวจประเด็นเหล่านี้ครบแล้ว/);
});

test('routine acknowledgement without a table row is a limitation, not an established anomaly',async()=>{
 const threads=[
  {ref:'E7',comments:[{text:'ส่งใบงานเรียบร้อยแล้ว'}],rows:[],total_comments:1,total_rows:0,unmatched_id_candidates:[]},
  {ref:'E8',comments:[{text:'ขอแก้ประเภทกิจกรรมเป็นกตัญญู'}],rows:[{category:'ใจอาสา'}]},
  {ref:'E9',comments:[{text:'ส่งใบงานแล้ว แต่ชื่อไม่ขึ้น'}],rows:[],total_rows:0}
 ];
 const report=JSON.stringify({findings:threads.map(t=>({title:'ตรวจข้อมูล',detail:'ควรตรวจสอบข้อมูลที่บันทึก',evidence:[{ref:t.ref,quote:t.comments[0].text}]})),limitations:[]});
 const {a}=setup([report]);
 const r=await a.analyzeRaw({topic:'all',question:'วิเคราะห์ข้อความต้นฉบับว่ามีปัญหาอะไรบ้าง',threads},{});
 assert.deepEqual(Array.from(r.refs),['E8','E9']);
 assert.match(r.answer,/E7 มีเพียงข้อความยืนยันส่งงาน/);
 assert.doesNotMatch(r.answer,/\[E7\]/);
});
test('routine acknowledgement is retained for a submission question and not mistaken for an anomaly',async()=>{
 const threads=[{ref:'E7',comments:[{text:'ส่งใบงานเรียบร้อยแล้วครับ'}],rows:[],total_comments:1,total_rows:0}];
 const report=JSON.stringify({findings:[{title:'ส่งงาน',detail:'มีข้อความยืนยันการส่งงาน',evidence:[{ref:'E7',quote:threads[0].comments[0].text}]}],limitations:[]});
 const {a}=setup([report]);
 const r=await a.analyzeRaw({topic:'all',question:'มีใครยืนยันส่งใบงานบ้าง',threads},{});
 assert.deepEqual(Array.from(r.refs),['E7']);
});
