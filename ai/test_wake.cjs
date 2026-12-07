/* WU AI page-load wake-up check: no Gemini or student data sent. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('ai/sidebar.js','utf8');
const start=source.indexOf('let backendMode=null;');
const end=source.indexOf('const launchLabel=',start);
assert(start!==-1&&end>start);
const block=source.slice(start,end);
async function test(hosted,fail=false){
 let calls=0,timers=[];
 let release;
 const response = new Promise(resolve=>release=resolve);
 const ctx={
  api:hosted?'':'http://127.0.0.1:8081',
  localHost:!hosted,
  status:{textContent:'initial'},
  edgeMode:false,edgeAvailable:false,fullBackend:false,renderProviders:[],fullControl:{style:{}},fullConsent:{checked:false},updateProviderControl:()=>{},providerNames:{gemini:'Gemini'},
  AbortSignal:{timeout:ms=>{timers.push(ms);return {}}}, 
  fetch:async(url,init)=>{
   calls++;
   assert.equal(url,hosted?'/api/health':'http://127.0.0.1:8081/api/health');
   assert.equal(init.cache,'no-store');
   await response;
   if(fail)throw Error('temporarily sleeping');
   return {ok:true,json:async()=>({ok:true,mode:'agent'})};
  },
  Promise
 };
 vm.createContext(ctx);
 vm.runInContext(block,ctx);
 // Health check starts without a click or submit.
 assert.equal(calls,1);
 assert(ctx.status.textContent.includes(hosted?'กำลังเริ่ม':'กำลังตรวจสอบ'));
 // Concurrent callers await one in-flight request.
 const a=ctx.checkBackend(),b=ctx.checkBackend();
 assert.equal(a,b);
 assert.equal(calls,1);
 release();
 await a;
 assert.equal(calls,1);
 assert.equal(timers[0],hosted?95000:3000);
 assert.equal(vm.runInContext('backendMode',ctx),fail?null:'agent');
 if(fail)assert(ctx.status.textContent.includes('ไม่สามารถเริ่ม'));
 else assert(ctx.status.textContent.includes('เชื่อมต่อ Backend'));
}
(async()=>{
 await test(true);
 await test(false);
 await test(true,true);
 // Backend process must be warmed only via health, never via /api/chat.
 assert(!block.includes('api/chat'));
 console.log('PASS: page-load health wake-up, free cold-start timeout, single-flight requests, safe offline status');
})().catch(err=>{console.error(err);process.exitCode=1});
