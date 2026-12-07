/* Browser-tab chat continuity regression tests (synthetic-only). */
'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');

class MockStorage{
 constructor(){this.values=new Map()}
 getItem(key){return this.values.get(key)??null}
 setItem(key,value){this.values.set(key,value)}
 removeItem(key){this.values.delete(key)}
}
const storage=new MockStorage();
const script=fs.readFileSync('ai/history.js','utf8');
function launch(){
 const context={window:{sessionStorage:storage}};
 vm.createContext(context);
 vm.runInContext(script,context);
 return context.window.WUAIHistory;
}
const welcome={role:'assistant',text:'สวัสดีครับ! อยากให้ช่วยอะไร?'};
const user={role:'user',text:'สรุปข้อมูลในห้องนี้'};
const answer={role:'assistant',text:'มีข้อมูลทั้งหมด 12 แถว'};
const roomA=JSON.stringify(['ROOM-A','data-a.csv','sequence']);
const roomB=JSON.stringify(['ROOM-B','data-b.csv','review']);
const first=launch();
first.save(roomA,[welcome,user,answer]);
first.save(roomB,[welcome,{role:'user',text:'ตรวจสอบข้อมูลซ้ำ'},{role:'assistant',text:'พบแถวซ้ำ 2 แถว'}]);
const reloaded=launch();
assert.equal(reloaded.load(roomA).length,3);
assert.equal(reloaded.load(roomA)[2].text,answer.text);
assert.equal(reloaded.load(roomB)[2].text,'พบแถวซ้ำ 2 แถว');
assert.equal(reloaded.load('hub'),null);
// A private or personally identifying user turn and its assistant reply must never be saved.
const rawQuestion={role:'user',text:'ตรวจรหัสนักศึกษา 65000001',privateSearch:true};
const rawAnswer={role:'assistant',text:'รายชื่อและต้นฉบับของ 65000001',rawReport:{items:[{secret:'65000001'}]}};
reloaded.save(roomA,[welcome,user,answer,rawQuestion,rawAnswer]);
assert.equal(reloaded.load(roomA).length,3);
assert(!JSON.stringify([...storage.values.values()]).includes('65000001'));
// Incoming unflagged user text with a phone/email or identifiable terms must be skipped.
reloaded.save(roomA,[welcome,
 {role:'user',text:'ติดต่อ test@example.com'},
 {role:'assistant',text:'อีเมลนี้ไม่บันทึก'},
 user,answer]);
assert.equal(reloaded.load(roomA).length,3);
assert(!JSON.stringify([...storage.values.values()]).includes('test@example.com'));
// Unanswered transient requests are not restored.
reloaded.save(roomA,[welcome,user,answer,
 {role:'user',text:'จำนวนแถวเท่าไร'},
 {role:'assistant',text:'กำลังตรวจสอบข้อมูล...',transient:true}]);
assert.equal(reloaded.load(roomA).length,3);
// Current-context New Chat clears only that room.
reloaded.clear(roomA);
assert.equal(reloaded.load(roomA),null);
assert.equal(reloaded.load(roomB).length,3);
// Sessions are capped per context and globally.
const many=[welcome];
for(let i=0;i<50;i++){
 many.push({role:'user',text:'ถามข้อมูลรอบ '+i});
 many.push({role:'assistant',text:'ผลลัพธ์ '+i});
}
reloaded.save(roomB,many);
assert(reloaded.load(roomB).length<=30);
for(let i=0;i<15;i++){
 reloaded.save('context-'+i,[welcome,user,answer]);
}
const states=JSON.parse(storage.getItem('wu-ai-chat-session-v1'));
assert(states.contexts.length<=10);
// Expired tab entries must not be restored.
states.contexts[0].at=Date.now()-13*60*60*1000;
storage.setItem('wu-ai-chat-session-v1',JSON.stringify(states));
assert.equal(reloaded.load(states.contexts[0].key),null);
// Corrupt storage cannot break the page.
storage.setItem('wu-ai-chat-session-v1','{corrupt');
assert.equal(launch().load(roomB),null);
// Verify integration and module load-order.
const html=fs.readFileSync('index.html','utf8');
const sidebar=fs.readFileSync('ai/sidebar.js','utf8');
assert(html.indexOf('/ai/history.js?')>=0);
assert(html.indexOf('/ai/history.js?')<html.indexOf('/ai/sidebar.js?'));
assert(sidebar.includes('WUAIHistory?.save(key,chats.get(key)'));
assert(sidebar.includes('WUAIHistory?.load(key)'));
assert(sidebar.includes('WUAIHistory?.clear(key)'));
console.log('PASS: reload/navigation persistence, room isolation, new-chat clearing, privacy, expiry, bounds and corruption recovery');
