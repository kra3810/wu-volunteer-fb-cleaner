const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('ai/sidebar.js','utf8');
test('raw example uses the existing approval workflow without sending data on click',()=>{
 const message='วิเคราะห์ข้อความต้นฉบับทั้งหมดว่ามีปัญหาอะไรบ้าง';
 const buttons=Array.from({length:4},(_,i)=>({disabled:false,dataset:i===3?{prompt:message,rawAnalysis:'true'}:{prompt:'example'},addEventListener(event,fn){this.click=fn}}));
 const history=[];let calls=0;
 const ctx={panel:{querySelectorAll:()=>buttons},refresh(){},draw(){},pending:new Map(),key:'room',chats:new Map([['room',history]]),context:()=>({room:'room',file:'file'}),viewState:()=> 'same',queueRaw(h,action,q,view){calls++;assert.equal(h,history);assert.equal(q,message);assert.equal(view,'same');assert.equal(action.scope,'file');assert.equal(action.topic,'all');assert.equal(action.hiddenOnly,false);return {role:'assistant',rawPreview:{}}},window:{}};
 const body=src.slice(src.indexOf('const quickTools='),src.indexOf("byId('wu-ai-form').addEventListener('submit'"));
 vm.createContext(ctx);vm.runInContext(body,ctx);
 buttons[3].click();
 assert.equal(calls,1);assert.equal(history[0].text,message);assert.ok(history[1].rawPreview);
 buttons[3].disabled=true;buttons[3].click();assert.equal(calls,1);
 assert.ok(src.includes('data-prompt="'+message+'"'));
});
test('header details are collapsed by default and preserve privacy notice',()=>{
 assert.ok(src.includes('<details class="wu-ai-context '));
 assert.ok(src.includes("panel.querySelector('.wu-ai-context-extra').appendChild(privacyNotice)"));
 assert.ok(fs.readFileSync('ai/sidebar.css','utf8').includes('text-overflow:ellipsis'));
});
