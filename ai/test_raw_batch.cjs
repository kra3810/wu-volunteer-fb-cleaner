const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('ai/sidebar.js','utf8');
const body=src.slice(src.indexOf('function rawRetryDelay('),src.indexOf('function rawButton('));
function setup(handler){
 const requests=[],history=[],reports=[];
 const msg={rawPreview:{batches:[0,1,2].map(n=>({payload:{threads:[{ref:'E1'}],index:n}}))},rawResults:[],expected:'same'};
 history.push(msg);
 const ctx={key:'room',chats:new Map([['room',history]]),pending:new Map(),viewState:()=> 'same',AbortController,DOMException,setTimeout:(fn)=>setTimeout(fn,0),clearTimeout,opened:false,refresh(){},draw(){},publishRawResult(m,h,complete){reports.push({complete,indices:m.rawResults.map(x=>x.batchIndex)})},synthesizeRawBatches:async()=>{},modelProgress(){},window:{WUAIRaw:{payloadForApproval:(p,i)=>p.batches[i].payload},WUAIAgent:{analyzeRaw:async(payload)=>{requests.push(payload.index);return handler(payload.index,requests)}}}};
 vm.createContext(ctx);vm.runInContext(body,ctx);
 return {ctx,msg,requests,reports};
}
const good=()=>({answer:'ผลจำลอง',mode:'agent',refs:[]});
test('one failed batch does not stop later batches; only failed batch retries',async()=>{
 const {ctx,msg,requests,reports}=setup((i,r)=>i===1&&r.filter(x=>x===1).length===1?{answer:'ตรวจโครงสร้าง',mode:'local',refs:[]}:good());
 await ctx.approveRaw(msg,false);
 assert.deepEqual(requests,[0,1,2,1]);
 assert.equal(msg.rawResults.length,3);
 assert.equal(msg.rawFailed,false);
 assert.equal(reports.at(-1).complete,true);
 assert.deepEqual(Array.from(reports.at(-1).indices),[0,1,2]);
});
test('permanent bad evidence is not marked as successfully analyzed and resume preserves other results',async()=>{
 let fail=true;
 const {ctx,msg,requests,reports}=setup(i=>{if(i===1&&fail)throw Error('invalid evidence');return good()});
 await ctx.approveRaw(msg,false);
 assert.deepEqual(requests,[0,1,2,1]);
 assert.equal(msg.rawFailed,true);assert.equal(reports.at(-1).complete,false);
 assert.deepEqual(Array.from(reports.at(-1).indices),[0,2]);
 fail=false;await ctx.approveRaw(msg,false);
 assert.deepEqual(requests,[0,1,2,1,1]);assert.equal(msg.rawFailed,false);
});
test('quota pauses before retrying and a daily local limit does not create an endless loop',async()=>{
 const {ctx,msg,requests}=setup((i,r)=>{if(i===0&&r.length===1){let e=Error('quota');e.reasons=['local_rpm'];throw e}return good()});
 assert.equal(ctx.rawRetryDelay([{reasons:['local_rpm'],message:'quota'}]),61000);
 assert.equal(ctx.rawRetryDelay([{reasons:['local_rpd'],message:'quota'}]),null);
 await ctx.approveRaw(msg,false);
 assert.deepEqual(requests,[0,0,1,2]);
 assert.equal(msg.rawFailed,false);
});
