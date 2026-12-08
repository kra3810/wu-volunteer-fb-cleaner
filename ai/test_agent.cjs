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
 const {a}=setup([plan,plan]);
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
