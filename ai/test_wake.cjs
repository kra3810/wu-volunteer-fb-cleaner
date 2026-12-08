const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('ai/sidebar.js','utf8');
const block=src.slice(src.indexOf('// Inference and tools run only'),src.indexOf('const launchLabel='));
test('model prepares only when asked and no backend route exists',async()=>{
 let loads=0,stops=0;
 const node=()=>({append(){},appendChild(){},after(){},addEventListener(){},textContent:''});
 const ctx={panel:{querySelector:()=>node()},document:{createElement:node},status:node(),pending:new Map(),window:{WUAIDevice:{ready:()=>loads>0,prepare:async()=>{loads++},stop:()=>{stops++}}}};
 vm.createContext(ctx);vm.runInContext(block,ctx);
 assert.equal(loads,0);
 await ctx.checkBackend();await ctx.checkBackend();
 assert.equal(loads,1);assert.match(ctx.status.textContent,/พร้อมใช้งาน/);
 ctx.stopModel();assert.equal(stops,1);
 assert(!/fetch\(|\/api\/|localhost:8081|runCloud/.test(src));
});
