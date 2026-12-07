(() => {
'use strict';
const byId=id=>document.getElementById(id);
const sidebar=byId('mainSidebar'), trigger=byId('wu-ai-launch');
if(!sidebar||!trigger||byId('wu-ai-panel'))return;
const panel=document.createElement('section');
panel.id='wu-ai-panel';panel.setAttribute('aria-label','WU AI Assistant');
panel.innerHTML=`
<header class="wu-ai-header border-b border-slate-200/50 dark:border-white/5 relative overflow-hidden">
 <div class="absolute top-0 right-0 w-32 h-32 bg-indigo-500/10 rounded-full blur-2xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
 <div class="relative flex items-center justify-between gap-2">
  <h2 class="flex items-center gap-2.5 min-w-0">
   <span class="w-8 h-8 shrink-0 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 shadow-lg shadow-indigo-500/30 flex items-center justify-center text-white">
    <svg class="w-5 h-5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M10.5 2.5l2.3 6.2 6.2 2.3-6.2 2.3-2.3 6.2-2.3-6.2L2 11l6.2-2.3zM19 2v5m-2.5-2.5h5M19.5 16v4m-2-2h4"/></svg>
   </span>
   <span class="wu-ai-heading text-xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-purple-600 dark:from-indigo-400 dark:to-purple-400">WU AI</span>
  </h2>
  <button type="button" id="wu-ai-back" class="shrink-0 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/50 rounded-xl px-2.5 py-2 transition-colors"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7"/></svg>เมนูหลัก</button>
 </div>
 <div id="wu-ai-status" class="text-xs text-slate-500 dark:text-slate-400 mt-2 font-medium" role="status">กำลังตรวจสอบ Backend...</div>
 <div class="wu-ai-context relative mt-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-white/5 overflow-hidden">
  <div class="absolute inset-0 bg-gradient-to-br from-transparent to-indigo-500/5 pointer-events-none"></div>
  <div class="relative flex items-start gap-2.5">
   <svg class="w-4 h-4 mt-0.5 shrink-0 text-indigo-500 dark:text-indigo-400" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>
   <div class="min-w-0"><strong id="wu-ai-context" class="block text-sm font-bold text-slate-700 dark:text-slate-200">หน้าหลัก</strong><div id="wu-ai-detail" class="text-xs mt-0.5 text-slate-500 dark:text-slate-400">ยังไม่ได้เลือกห้อง</div></div>
  </div>
 </div>
</header>
<div id="wu-ai-chat" class="custom-scrollbar" role="log" aria-live="polite" aria-label="บทสนทนา"></div>
<div class="wu-ai-suggestions">
 <div class="w-full text-xs font-semibold text-slate-500 dark:text-slate-400 mb-0.5">ตัวอย่างคำถาม</div>
 <button class="wu-ai-prompt px-3 py-2 rounded-xl text-xs font-semibold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors" type="button" data-prompt="สรุปข้อมูลในห้องนี้">สรุปข้อมูล</button>
 <button class="wu-ai-prompt px-3 py-2 rounded-xl text-xs font-semibold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors" type="button" data-prompt="ตรวจสอบข้อมูลซ้ำ">ตรวจสอบข้อมูลซ้ำ</button>
 <button class="wu-ai-prompt px-3 py-2 rounded-xl text-xs font-semibold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors" type="button" data-prompt="ตรวจสอบเลขทีมและลำดับ">ตรวจสอบทีม</button>
</div>
<footer class="wu-ai-footer border-t border-slate-200/50 dark:border-white/5">
 <form id="wu-ai-form" class="flex items-end gap-2 p-1.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-white/10 focus-within:ring-2 focus-within:ring-indigo-500/30 transition-shadow">
  <textarea id="wu-ai-input" class="bg-transparent text-sm text-slate-700 dark:text-slate-200 placeholder-slate-400 outline-none" rows="1" maxlength="4000" aria-label="ข้อความ" placeholder="พิมพ์คำถาม..."></textarea>
  <button class="wu-ai-send shrink-0 flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-bold text-sm px-3.5 py-2.5 shadow-lg shadow-indigo-500/25 hover:from-indigo-600 hover:to-purple-700 transition-all active:scale-95" type="submit" aria-label="ส่งข้อความ">ส่ง <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2L9 15m13-13-8 20-5-7-7-5z"/></svg></button>
 </form>
 <div class="flex items-center justify-between gap-2 mt-2 text-xs font-semibold">
  <button class="text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg px-2 py-1.5 transition-colors" type="button" id="wu-ai-new">+ แชตใหม่</button>
  <button class="text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 rounded-lg px-2 py-1.5 transition-colors" type="button" id="wu-ai-feedback">แจ้งปัญหา / ติชม</button>
 </div>
</footer>
<div id="wu-ai-resize" role="separator" tabindex="0" aria-label="ปรับขนาด Sidebar" aria-orientation="vertical"></div>`;
sidebar.appendChild(panel);
const input=byId('wu-ai-input'), log=byId('wu-ai-chat'), handle=byId('wu-ai-resize');
const chats=new Map();
const pending=new Map();
const status=byId("wu-ai-status");
const providerControl=document.createElement('label');
providerControl.className='mt-2 flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400';
providerControl.hidden=true;
providerControl.style.display='none';
const providerConsent=document.createElement('input');
providerConsent.type='checkbox';
providerConsent.className='mt-0.5';
providerConsent.setAttribute('aria-label','อนุญาตผู้ให้บริการ AI สำรองสำหรับแชตทั่วไป');
const providerLabel=document.createElement('span');
providerControl.append(providerConsent,providerLabel);
status.after(providerControl);
const deviceControl=document.createElement('label');
deviceControl.className='mt-2 flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400';
const deviceLabel=document.createElement('span');deviceLabel.textContent='ช่องทาง AI';
const deviceMode=document.createElement('select');
deviceMode.className='rounded-md border border-slate-300 bg-transparent p-1 text-xs dark:border-slate-600';
deviceMode.setAttribute('aria-label','เลือกช่องทาง AI');
for(const [value,label] of [['cloud','Cloud เท่านั้น'],['auto','Cloud + AI บนอุปกรณ์ (สำรอง)'],['device','AI บนอุปกรณ์เท่านั้น']]){
 const option=document.createElement('option');option.value=value;option.textContent=label;deviceMode.appendChild(option)
}
const deviceHint=document.createElement('span');
deviceHint.textContent='โหมดบนอุปกรณ์รองรับเฉพาะค้นหาและนับข้อมูลเบื้องต้น ต้องใช้ WebGPU และดาวน์โหลดโมเดลครั้งแรกเมื่อเริ่มใช้';
deviceControl.append(deviceLabel,deviceMode,deviceHint);
providerControl.after(deviceControl);
let edgeMode=false,edgeAvailable=false,fullBackend=false,renderProviders=[];
const fullControl=document.createElement('label');fullControl.className='mt-2 flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400';fullControl.style.display='none';
const fullConsent=document.createElement('input');fullConsent.type='checkbox';fullConsent.className='mt-0.5';
const fullLabel=document.createElement('span');fullLabel.textContent='อนุญาตส่งงานที่โหมดเบื้องต้นทำไม่ได้ไป Agent เต็มบน Render (อาจต้องรอเซิร์ฟเวอร์ตื่น ข้อมูลสรุปและแชตอาจถูกส่งไป Gemini)';
fullControl.append(fullConsent,fullLabel);deviceControl.after(fullControl);


const providerNames={gemini:'Gemini',groq:'Groq',openrouter:'OpenRouter',cloudflare:'Cloudflare Workers AI',device:'WebLLM บนอุปกรณ์'};
let externalProviders=[];
function updateProviderControl(providers){
 const next=(Array.isArray(providers)?providers:[]).filter(p=>p!=='gemini'&&Object.hasOwn(providerNames,p));
 if(next.join(',')!==externalProviders.join(','))providerConsent.checked=false;
 externalProviders=next;
 providerControl.hidden=!next.length;
 providerControl.style.display=next.length?'flex':'none';
 providerLabel.textContent='อนุญาตสลับไป '+next.map(p=>providerNames[p]).join(', ')+' สำหรับแชตทั่วไป (อาจส่งคำถาม ประวัติ และข้อมูลสรุปที่ไม่มีรายชื่อไปยังบริการเหล่านี้ ไม่รวมต้นฉบับ)';
}

const localHost=["localhost","127.0.0.1"].includes(location.hostname);
// When the website is served by the deployed FastAPI app, the API shares
// its HTTPS origin. GitHub Pages still shows the existing offline status.
const api=localHost?(location.port==="8081"?"": "http://"+location.hostname+":8081")
  :(location.protocol==="https:"?location.origin:null);
let backendMode=null;
let backendCheck=null;
// Start checking as soon as a visitor opens the site; this makes no Gemini
// request and requires no chat interaction. Render Free still needs cold-start
// time after an idle suspension. Coalesce concurrent checks into one request.
function checkBackend(){
 if(api===null){
  status.textContent="AI ยังไม่เปิดใช้งานบนเว็บไซต์นี้";
  return Promise.resolve();
 }
 if(backendCheck)return backendCheck;
 status.textContent=localHost?"กำลังตรวจสอบ Backend...":"กำลังเริ่มระบบ AI (เซิร์ฟเวอร์ฟรีอาจใช้เวลาสักครู่)...";
 backendCheck=(async()=>{
  try{
   const r=await fetch(api+"/api/health",{
    cache:"no-store",
    // Render Free may need much longer than the old 3-second timeout.
    signal:AbortSignal.timeout(localHost?3000:95000)
   });
   if(!r.ok)throw Error("HTTP "+r.status);
   const d=await r.json();
   if(!d?.ok)throw Error("Unhealthy backend");
   backendMode=d.mode;
   edgeMode=d.edge===true;
   edgeAvailable=edgeMode&&d.edge_available===true;
   fullBackend=edgeMode&&d.full_backend===true;
   renderProviders=fullBackend&&Array.isArray(d.render_providers)?d.render_providers.filter(p=>['groq','openrouter','cloudflare'].includes(p)):[];
   fullControl.style.display=fullBackend?'flex':'none';if(!fullBackend)fullConsent.checked=false;
   updateProviderControl(d.providers);
   status.textContent=d.mode==="agent"
    ?"เชื่อมต่อ Backend แล้ว · "+(Array.isArray(d.providers)?d.providers.map(p=>providerNames[p]||p).join(', '):'Gemini')+" (ยังไม่ได้ยืนยันโควตา)"
    :"โหมดตรวจข้อมูลพื้นฐาน · ยังไม่มี API Key";
  }catch(_){
   backendMode=null;
   status.textContent=localHost
    ?"ยังไม่เชื่อมต่อ Backend (พอร์ต 8081)"
    :"ไม่สามารถเริ่ม AI Server ได้ในตอนนี้ · เปิดแชตเพื่อลองเชื่อมต่อใหม่";
  }finally{
   backendCheck=null;
  }
 })();
 return backendCheck;
}
// Run once at site load, even if the visitor never opens WU AI.
checkBackend();
const launchLabel=byId('wu-ai-launch-label');
let seen=false;
try{seen=localStorage.getItem('wu-ai-intro-seen')==='1'}catch(_){}
if(!seen){
 trigger.classList.add('wu-ai-invite');
}
function markSeen(){
 seen=true;
 trigger.classList.remove('wu-ai-invite');
 try{localStorage.setItem('wu-ai-intro-seen','1')}catch(_){}
}

let opened=false,timer=null,key=null,width=380,height=0;
try{width=Number(localStorage.getItem('wu-ai-width'))||380}catch(_){}
const mobile=()=>innerWidth<768;
const clamp=(n,min,max)=>Math.min(Math.max(n,min),Math.max(min,max));
function size(){
 sidebar.style.setProperty('--wu-ai-width',clamp(width,280,Math.min(620,innerWidth-380))+'px');
 const h=clamp(height||innerHeight*.46,Math.min(260,innerHeight*.45),innerHeight*.65)+'px';
 sidebar.style.setProperty('--wu-ai-height',h);
 document.body.style.setProperty('--wu-ai-height',h);
 handle.setAttribute('aria-orientation',mobile()?'horizontal':'vertical');
}
function context(){
 const inRoom=!!byId('workspaceContainer')&&!byId('workspaceContainer').classList.contains('hidden');
 const room=inRoom&&typeof currentRoomId!=='undefined'?currentRoomId:null;
 const combined=typeof currentMode!=='undefined'&&currentMode!=='separate';
 return {room,name:inRoom?byId('currentRoomNameDisplay')?.textContent.trim():'',file:inRoom&&!combined?byId('fileSelectDropdown')?.value:'',combined,mode:inRoom&&typeof workMode!=='undefined'?workMode:''};
}
function needsRoomContext(message){
 const targets=['ข้อมูล','รายชื่อ','นักศึกษา','คะแนน','เลขทีม','ลำดับ','แถว',
  'คอมเมนต์','สายสนทนา','ตาราง','ไฟล์','ห้องนี้'];
 const verbs=['สรุป','ตรวจ','เช็ก','ค้น','กรอง','แสดง','ดู','วิเคราะห์','นับ',
  'เทียบ','คำนวณ','จำนวน','กี่','มีใครบ้าง','ตกหล่น'];
 if(!targets.some(word=>message.includes(word))||!verbs.some(word=>message.includes(word)))return false;
 const help=['วิธีใช้','วิธีการ','วิธีตรวจ','ใช้งานอย่างไร','คู่มือ',
  'สอนใช้','ฟังก์ชัน','ระบบทำงานอย่างไร'];
 if(help.some(word=>message.includes(word))&&
   !['ห้องนี้','ไฟล์นี้','ตารางนี้','ที่แสดง'].some(word=>message.includes(word)))return false;
 return true;
}
const welcome=()=>[{role:'assistant',text:'สวัสดีครับ! อยากให้ช่วยอะไร?\nพิมพ์คำถามหรือเลือกตัวอย่างด้านล่างได้เลย'}];
// Render a small, safe subset of Markdown using text nodes, never innerHTML.
function formatAnswer(node,text){
 const cleaned=String(text).replace(/^(?:\s*WU AI(?: Assistant)?\s*[:：]?\s*\n)+/i,'').trim();
 for(const part of cleaned.split(/(\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60)/g)){
  if(part.startsWith('**')&&part.endsWith('**')){const b=document.createElement('strong');b.textContent=part.slice(2,-2);node.appendChild(b)}
  else if(part.startsWith('\x60')&&part.endsWith('\x60')){const b=document.createElement('code');b.textContent=part.slice(1,-1);node.appendChild(b)}
  else node.appendChild(document.createTextNode(part.replace(/^[-*] /gm,'• ')));
 }
}
function viewState(){
 const c=context();
 return JSON.stringify([c.room,c.file,c.combined,c.mode,typeof activeCategoryFilters!=='undefined'?activeCategoryFilters:[],byId('searchInput')?.value||'',typeof activeThread!=='undefined'?activeThread:null,typeof isStudentIdDrilldown!=='undefined'?isStudentIdDrilldown:false]);
}
function applyView(action,expected){
 if(!action||typeof action!=='object')return null;
 if(viewState()!==expected||!context().room)return 'ยังไม่ได้ปรับตาราง เพราะห้อง ไฟล์ หรือตัวกรองเปลี่ยนไปแล้ว กรุณาสั่งอีกครั้ง';
 if(typeof renderTable!=='function'||typeof activeCategoryFilters==='undefined'||!byId('searchInput'))return 'ไม่พบตารางที่สามารถปรับตัวกรองได้';
 if((typeof activeThread!=='undefined'&&activeThread!==null)||(typeof isStudentIdDrilldown!=='undefined'&&isStudentIdDrilldown))return 'กรุณากลับจากมุมมองสายสนทนาหรือรายบุคคลก่อน แล้วลองสั่งอีกครั้ง';
 if(action.kind==='observations'){
  const result=window.WUAIData?.openObservations(action.filter);
  if(!result)return 'ยังไม่พบผลตรวจจากหน้าเว็บ กรุณาโหลดไฟล์ใหม่';
  return result.opened?'เปิดข้อสังเกตเพิ่มเติมแล้ว — ตรวจชื่อและข้อความต้นฉบับในรายการด้านขวา':'ไม่พบรายการที่ต้องเปิด หรือแผงหลักฐานยังไม่พร้อม';
 }
 const categories={hidden:'faded',duplicate:'duplicate',incomplete:'ai_incomplete',sequence_duplicate:'ai_sequence_duplicate',all:null};
 const labels={hidden:'แถวที่ถูกซ่อน',duplicate:'แถวที่ส่งซ้ำ',incomplete:'แถวข้อมูลไม่ครบ',sequence_duplicate:'แถวที่มีเลขลำดับซ้ำ',all:'ข้อมูลทั้งหมด'};
 const fields={team:'ทีม',sequence:'ลำดับ',score:'คะแนน',likes:'ไลก์',thread:'สาย'};
 let filters=[],query='',label='';
 if(action.kind==='filter'&&Object.hasOwn(categories,action.filter)){
  if(categories[action.filter])filters=[categories[action.filter]];
  label=labels[action.filter];
 }else if(action.kind==='search'&&typeof action.query==='string'&&action.query.trim()&&action.query.length<=500&&Object.hasOwn(categories,action.filter||'all')){
  if(typeof window.WUSearch?.compile!=='function')return 'ไฟล์ระบบค้นหาโหลดไม่ครบ กรุณารีโหลดหน้าเว็บ';
  if(categories[action.filter])filters=[categories[action.filter]];
  query=action.query.trim();label='ผลการค้นหา';
 }else if(action.kind==='number'&&Object.hasOwn(fields,action.field)&&Number.isInteger(action.value)&&action.value>=0&&action.value<=1000000){
  query=fields[action.field]+action.value;label=query;
 }else return 'หน้าเว็บไม่รองรับคำสั่งนี้ กรุณารีโหลดหน้าเว็บเพื่อให้ตรงกับ Backend';
 if(action.filter==='sequence_duplicate'&&typeof window.WUAIData?.duplicateSequenceRows!=='function')return 'ไฟล์ AI โหลดไม่ครบ กรุณารีโหลดหน้าเว็บ';
 const previousFilters=[...activeCategoryFilters],previousQuery=byId('searchInput').value;
 try{
  activeCategoryFilters=filters;byId('searchInput').value=query;renderTable();
  // Existing UI shows its own filter banner and supports clearing filters.
  const actual=window.WUAIData?.currentView();
  if(action.filter==='sequence_duplicate'&&actual&&actual.rows===0)return 'ไม่พบแถวที่มีเลขลำดับซ้ำในข้อมูลปัจจุบัน';
  if(action.kind==='search'){
   if(!actual)return 'ส่งคำค้นแล้ว แต่ยังยืนยันผลจากตารางไม่ได้';
   return actual.rows?'พบ '+actual.rows+' แถว · รหัสนักศึกษาที่ถูกต้องไม่ซ้ำ '+actual.valid_ids+' คน (แสดงในตารางแล้ว)':'ไม่พบรายการที่ตรงกับคำค้น';
  }
  return 'แสดง'+label+'ในตารางด้านขวาแล้ว'+(actual?' — '+actual.rows+' แถว':'');
 }catch(_){
  activeCategoryFilters=previousFilters;byId('searchInput').value=previousQuery;
  try{renderTable()}catch(_){}
  return 'ปรับตารางไม่สำเร็จ กรุณาลองใหม่';
 }
}
function queueRaw(history,action,message,expected){
 if(viewState()!==expected)return {role:'assistant',text:'มุมมองเปลี่ยนแล้ว กรุณาสั่งวิเคราะห์อีกครั้ง'};
 const result=window.WUAIRaw?.collect(context(),action,message);
 if(!result||result.error)return {role:'assistant',text:result?.error||'ยังไม่มีข้อมูลต้นฉบับในห้องนี้'};
 const s=result.summary;
 if(!s.selected_threads)return {role:'assistant',text:s.candidate_threads?'พบ '+s.candidate_threads+' สายที่เข้าข่าย แต่ยังจัดชุดหลักฐานไม่ได้ กรุณาลดขอบเขตการวิเคราะห์':'ไม่พบต้นฉบับที่ตรงเงื่อนไขจาก '+s.scanned_threads+' สายสนทนา (คำสำคัญอาจตรวจไม่ครบ)'};
 const notices=[];
 if(s.truncated_threads)notices.push(s.truncated_threads+' สายมีข้อความหรือแถวที่ถูกตัดตามข้อจำกัด');
 if(s.skipped_threads)notices.push(s.skipped_threads+' สายไม่สามารถส่งได้');
 return {
  role:'assistant',
  text:'ตรวจพบ '+s.candidate_threads+' สายสนทนาที่เข้าข่าย จาก '+s.scanned_threads+' สายที่ค้นหา\n'+
       'เตรียมส่ง '+s.selected_threads+' สาย แบ่งวิเคราะห์เป็น '+result.batches.length+' ชุด'+
       (notices.length?'\nข้อจำกัด: '+notices.join(' · '):'')+
       '\nยังไม่มีการส่งข้อมูล กรุณาเลือกระหว่างปกปิดข้อมูลระบุตัวตน หรืออนุญาตให้ส่งข้อมูลจริงสำหรับคำขอนี้',
  rawPreview:result,rawResults:[],rawApproved:false,rawFailed:false,rawAllowIdentifiers:false,rawRoom:context().room,expected,privateSearch:true
 };
}
function publishRawResult(msg,history,complete){
 const prepared=msg.rawPreview,s=prepared.summary;
 const total=prepared.batches.length,done=msg.rawResults.length;
 if(!done)return;
 const items=msg.rawResults.map((item,i)=>({
  ...item,
  threads:prepared.batches[i].payload.threads.map(thread=>({
   ref:thread.ref,checkedComments:thread.comments.length,total_comments:thread.total_comments,
   checkedRows:thread.rows.length,total_rows:thread.total_rows,
   linked:thread.rows.filter(row=>row.source_ref!==null).length,
   unmatched:thread.unmatched_id_candidates.length
  })),
  sourceRefs:prepared.batches[i].refs
 }));
 const report={
  complete,
  scanned:s.scanned_threads,candidate:s.candidate_threads,
  processed:items.reduce((n,item)=>n+item.count,0),
  skipped:s.skipped_threads,truncated:s.truncated_threads,
  batches:total,ai:items.filter(x=>x.mode==='agent').length,
  local:items.filter(x=>x.mode==='local').length,
  identified:!!msg.rawAllowIdentifiers,
  synthesis:msg.rawSynthesis||null,
  synthesisFailure:msg.rawSynthesisFailure||null,
  items
 };
 const next={role:'assistant',text:'',rawReport:report,privateSearch:true,failed:!complete,evidenceRoom:msg.rawRoom};
 if(msg.rawResultMessage&&history.includes(msg.rawResultMessage))Object.assign(msg.rawResultMessage,next);
 else {msg.rawResultMessage=next;history.push(next)}
}
async function synthesizeRawBatches(msg,controller){
 const source=msg.rawPreview,results=msg.rawResults;
 const aiCount=results.filter(item=>item.mode==='agent').length;
 if(aiCount<2)return; // Never turn structural-only checks into semantic claims.
 const batches=results.map((item,index)=>({
  index:index+1,mode:item.mode,
  answer:String(item.answer||'').slice(0,2000),
  refs:item.mode==='agent'?item.refs.filter(ref=>source.batches[index].refs.has(ref)):[]
 }));
 const question=window.WUAIRaw.payloadForApproval(source,0,msg.rawAllowIdentifiers).question.slice(0,1000);
 const body={question,approved:true,allow_identifiers:msg.rawAllowIdentifiers,
  candidate_threads:source.summary.candidate_threads,
  processed_threads:results.reduce((n,item)=>n+item.count,0),
  skipped_threads:source.summary.skipped_threads,
  truncated_threads:source.summary.truncated_threads,batches};
 const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(40000)]);
 const response=await fetch(api+'/api/raw-synthesis',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(body),signal
 });
 if(!response.ok)throw Error('ไม่สามารถรวบรวมผลวิเคราะห์จากแต่ละชุดได้ (HTTP '+response.status+')');
 const output=await response.json();
 if(output.mode==='agent'&&typeof output.answer==='string'&&Array.isArray(output.refs)){
  const valid=new Set(batches.flatMap(batch=>batch.mode==='agent'?batch.refs.map(ref=>'B'+batch.index+':'+ref):[]));
  if(!output.refs.length||!output.refs.every(ref=>valid.has(ref)))throw Error('ข้อสรุปไม่มีหลักฐานอ้างอิงที่ตรวจสอบได้');
  msg.rawSynthesis={
   answer:msg.rawAllowIdentifiers?output.answer:output.answer.replace(/(?<!\d)\d{7,16}(?!\d)/g,'[รหัสปกปิด]'),
   refs:output.refs
  };
 }else{
  msg.rawSynthesisFailure=output.reason||'ยังไม่สามารถสังเคราะห์ข้อค้นพบได้';
 }
}
async function approveRaw(msg,allowIdentifiers=false){
 const requestKey=key,history=chats.get(key);
 if(!history?.includes(msg)||!msg.rawPreview||pending.has(key))return;
 if(viewState()!==msg.expected){msg.rawState='มุมมองเปลี่ยนแล้ว กรุณาสั่งใหม่';msg.rawFailed=true;draw();return}
 if(deviceMode.value==='device'||api===null||(edgeMode&&!fullBackend)){msg.rawState='โหมดนี้ยังไม่รองรับการวิเคราะห์ต้นฉบับ กรุณาเลือก Cloud ที่มี Agent แบบเต็ม';msg.rawFailed=true;draw();return}
 const prepared=msg.rawPreview;
 if(msg.rawApproved && msg.rawAllowIdentifiers!==!!allowIdentifiers)return; // Resume cannot change permission.
 msg.rawAllowIdentifiers=!!allowIdentifiers;
 msg.rawApproved=true;msg.rawFailed=false;
 const controller=new AbortController();
 pending.set(requestKey,controller);
 refresh();draw();
 try{
  let modelUnavailable=msg.rawResults.some(result=>result.mode==='local');
  for(let i=msg.rawResults.length;i<prepared.batches.length;i++){
   if(viewState()!==msg.expected)throw Error('มุมมองข้อมูลเปลี่ยนระหว่างวิเคราะห์ จึงหยุดเพื่อป้องกันการใช้ข้อมูลคนละชุด');
   msg.rawState='กำลังวิเคราะห์ชุด '+(i+1)+'/'+prepared.batches.length+'…';
   if(opened&&key===requestKey)draw();
   const batch=prepared.batches[i];
   const outbound=window.WUAIRaw.payloadForApproval(prepared,i,msg.rawAllowIdentifiers);
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(48000)]);
   const r=await fetch(api+'/api/raw-analysis',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...outbound,approved:true,local_only:modelUnavailable}),signal
   });
   if(!r.ok){
    const err=await r.json().catch(()=>({}));
    throw Error(typeof err.detail==='string'?err.detail:r.status===422?'โครงสร้างหลักฐานไม่ตรงกับ Backend (HTTP 422)':'การวิเคราะห์ชุด '+(i+1)+' ไม่สำเร็จ (HTTP '+r.status+')');
   }
   const data=await r.json();
   if(!data||typeof data.answer!=='string'||!data.answer.trim())throw Error('Gemini ไม่ส่งผลวิเคราะห์กลับมา');
   if(chats.get(requestKey)!==history)return;
   const answer=msg.rawAllowIdentifiers?data.answer:data.answer.replace(/(?<!\d)\d{7,16}(?!\d)/g,'[รหัสปกปิด]');
   msg.rawResults.push({count:batch.payload.threads.length,answer,refs:Array.isArray(data.refs)?data.refs:[],mode:data.mode==='local'?'local':'agent'});
   if(data.mode==='local')modelUnavailable=true;
  }
  if(chats.get(requestKey)!==history)return;
  publishRawResult(msg,history,true); // Show finished batch results immediately.
  if(opened&&key===requestKey)draw();
  if(msg.rawResults.filter(item=>item.mode==='agent').length>=2){
   msg.rawState='กำลังสรุปประเด็นร่วมจากผลวิเคราะห์หลายชุด…';
   if(opened&&key===requestKey)draw();
   try{await synthesizeRawBatches(msg,controller)}
   catch(error){
    msg.rawSynthesisFailure=error?.name==='TimeoutError'
     ?'สรุปรวมเกินเวลาที่กำหนด แสดงผลรายชุดแทน'
     :'สรุปรวมไม่ได้ แสดงผลรายชุดแทน';
   }
   if(chats.get(requestKey)!==history)return;
   publishRawResult(msg,history,true);
  }
  msg.rawPreview=null; // Discard approved raw payload after successful completion.
  msg.rawState=null;
 }catch(err){
  if(chats.get(requestKey)!==history)return;
  if(controller.signal.aborted)return;
  msg.rawFailed=true;
  const reason=err.name==='TimeoutError'||err.name==='AbortError'?'ชุดปัจจุบันใช้เวลานานเกินกำหนด':String(err.message||'วิเคราะห์ไม่สำเร็จ');
  msg.rawState='สำเร็จ '+msg.rawResults.length+'/'+prepared.batches.length+' ชุด · '+reason;
  publishRawResult(msg,history,false);
 }finally{
  if(pending.get(requestKey)===controller)pending.delete(requestKey);
  if(opened&&key===requestKey){refresh();draw()}
 }
}
function rawButton(label,fn){
 const button=document.createElement('button');button.type='button';button.className='wu-ai-raw-button';button.textContent=label;button.addEventListener('click',fn);return button;
}
function renderRawReport(bubble,msg){
 const report=msg.rawReport;
 bubble.classList.add('wu-ai-report-message');
 const header=document.createElement('div');
 header.className='wu-ai-report-header';
 const title=document.createElement('strong');
 title.textContent='สรุปการตรวจข้อมูลต้นฉบับ';
 const status=document.createElement('span');
 status.className='wu-ai-report-status';
 status.textContent=report.complete?'ตรวจเสร็จตามชุดที่เลือก':'ตรวจยังไม่ครบ';
 header.append(title,status);bubble.appendChild(header);

 const intro=document.createElement('p');
 intro.className='wu-ai-report-intro';
 intro.textContent=report.local
  ?'มีบางชุดที่ Gemini ไม่สามารถวิเคราะห์ได้ จึงใช้การตรวจความเชื่อมโยงของข้อมูลแทน'
  :'ตรวจข้อมูลที่เลือกแล้ว โดยแยกผลแต่ละชุดไว้ด้านล่าง';
 bubble.appendChild(intro);

 const stats=document.createElement('div');
 stats.className='wu-ai-report-stats';
 const addStat=(number,label)=>{
  const card=document.createElement('div');card.className='wu-ai-report-stat';
  const value=document.createElement('b');value.textContent=String(number);
  const caption=document.createElement('span');caption.textContent=label;
  card.append(value,caption);stats.appendChild(card);
 };
 addStat(report.processed+'/'+report.candidate,'สายที่เข้าข่ายและตรวจแล้ว');
 addStat(report.items.length+'/'+report.batches,'ชุดที่ประมวลผล');
 addStat(report.ai,'ชุดที่ใช้ Gemini');
 addStat(report.local,'ชุดที่ระบบตรวจแทน');
 bubble.appendChild(stats);

 const threads=report.items.flatMap(item=>item.threads);
 const rows=threads.reduce((count,thread)=>count+thread.checkedRows,0);
 const linked=threads.reduce((count,thread)=>count+thread.linked,0);
 const possible=threads.reduce((count,thread)=>count+thread.unmatched,0);
 const findings=document.createElement('div');findings.className='wu-ai-report-findings';
 const findingTitle=document.createElement('strong');findingTitle.textContent='ข้อสังเกตเบื้องต้น';
 findings.appendChild(findingTitle);
 const lines=[
  'จับคู่แถวตารางกับข้อความต้นฉบับได้ '+linked+' จาก '+rows+' แถว (ยังไม่ยืนยันความถูกต้องของเนื้อหา)'
 ];
 if(rows>linked)lines.push('มี '+(rows-linked)+' แถวที่ยังจับคู่กับข้อความในชุดนี้ไม่ได้ ควรเปิดหลักฐานตรวจต่อ');
 if(possible)lines.push('พบเลข 8 หลักที่ยังไม่ตรงกับแถว '+possible+' ค่า เป็นเพียงจุดให้ตรวจต่อ ไม่ใช่ข้อยืนยันว่ารายชื่อตกหล่น');
 if(report.truncated||report.skipped)lines.push('ข้อมูลไม่ครบ: ถูกตัด '+report.truncated+' สาย · ไม่ได้ตรวจ '+report.skipped+' สาย');
 if(report.local)lines.push('ผลจากการตรวจในเครื่องบอกได้เพียงการเชื่อมโยงข้อมูล ไม่ยืนยันว่าใครมาแทนหรือข้อมูลถูกต้อง');
 const ul=document.createElement('ul');
 for(const line of lines){const li=document.createElement('li');li.textContent=line;ul.appendChild(li)}
 findings.appendChild(ul);bubble.appendChild(findings);

 if(report.synthesis?.answer){
  const section=document.createElement('section');
  section.className='wu-ai-report-synthesis';
  const heading=document.createElement('strong');
  heading.textContent='สรุปประเด็นร่วมจาก Gemini';
  section.appendChild(heading);
  const answer=document.createElement('div');
  answer.className='wu-ai-report-answer';
  formatAnswer(answer,report.synthesis.answer);
  section.appendChild(answer);
  const links=document.createElement('div');
  links.className='wu-ai-raw-controls';
  for(const citation of report.synthesis.refs){
   const match=/^B(\d+):(E[1-8])$/.exec(citation);
   if(!match)continue;
   const item=report.items[Number(match[1])-1];
   const original=item?.sourceRefs.get(match[2]);
   if(!original)continue;
   links.appendChild(rawButton('หลักฐาน '+citation,()=>{
    if(context().room===msg.evidenceRoom&&typeof openFbPopup==='function')
     openFbPopup(original.file,original.thread);
   }));
  }
  section.appendChild(links);
  bubble.appendChild(section);
 }else if(report.synthesisFailure){
  const note=document.createElement('p');
  note.className='wu-ai-report-subnote';
  note.textContent='ยังไม่มีข้อสรุปข้ามชุด: '+report.synthesisFailure;
  bubble.appendChild(note);
 }

 // Show brief per-batch highlights without pretending they are a verified
 // cross-batch conclusion. The full cited answer stays under its batch.
 const highlights=report.items.flatMap((item,i)=>{
  if(item.mode!=='agent')return [];
  const line=String(item.answer).split('\n')
   .map(text=>text.replace(/^[\s*•\-0-9.()]+/,'').replace(/\*\*/g,'').trim())
   .find(text=>text.length>=12&&!/^(?:ข้อจำกัด|หมายเหตุ|ผลตรวจ|ผลการวิเคราะห์|สรุปผล)$/i.test(text));
  return line?[{index:i+1,text:line.length>145?line.slice(0,145)+'…':line}]:[];
 }).slice(0,3);
 if(highlights.length){
  const section=document.createElement('div');section.className='wu-ai-report-highlights';
  const heading=document.createElement('strong');heading.textContent='ประเด็นจาก Gemini (ยังต้องตรวจหลักฐาน)';
  section.appendChild(heading);
  for(const item of highlights){
   const note=document.createElement('p');note.textContent='ชุด '+item.index+' · '+item.text;
   section.appendChild(note);
  }
  bubble.appendChild(section);
 }

 const detailsTitle=document.createElement('div');
 detailsTitle.className='wu-ai-report-section-title';
 detailsTitle.textContent='รายละเอียดรายชุด (กดเพื่อขยาย)';
 bubble.appendChild(detailsTitle);
 report.items.forEach((item,i)=>{
  const section=document.createElement('details');
  section.className='wu-ai-report-batch';
  const summary=document.createElement('summary');
  summary.textContent='ชุด '+(i+1)+' · '+item.count+' สาย · '+(item.mode==='agent'?'วิเคราะห์ด้วย Gemini':'ตรวจในเครื่อง');
  section.appendChild(summary);
  const body=document.createElement('div');body.className='wu-ai-report-batch-body';
  if(item.mode==='agent'){
   const answer=document.createElement('div');answer.className='wu-ai-report-answer';
   formatAnswer(answer,item.answer);
   body.appendChild(answer);
  }else{
   const reason=String(item.answer).split('\n').find(line=>line.startsWith('สาเหตุที่ไม่ได้ใช้ Gemini:'));
   if(reason){const info=document.createElement('p');info.className='wu-ai-report-subnote';info.textContent=reason;body.appendChild(info)}
   for(const thread of item.threads){
    const line=document.createElement('div');line.className='wu-ai-report-thread';
    const text=document.createElement('span');
    text.textContent=thread.ref+' · ข้อความ '+thread.checkedComments+'/'+thread.total_comments+' · แถว '+thread.checkedRows+'/'+thread.total_rows+' · จับคู่ '+thread.linked;
    line.appendChild(text);
    const source=item.sourceRefs.get(thread.ref);
    if(source)line.appendChild(rawButton('เปิดหลักฐาน',()=>{if(context().room===msg.evidenceRoom&&typeof openFbPopup==='function')openFbPopup(source.file,source.thread)}));
    body.appendChild(line);
   }
  }
  if(item.mode==='agent'&&item.refs.length){
   const links=document.createElement('div');links.className='wu-ai-raw-controls';
   for(const ref of item.refs){
    const source=item.sourceRefs.get(ref);
    if(source)links.appendChild(rawButton('หลักฐาน '+ref,()=>{if(context().room===msg.evidenceRoom&&typeof openFbPopup==='function')openFbPopup(source.file,source.thread)}));
   }
   body.appendChild(links);
  }
  section.appendChild(body);bubble.appendChild(section);
 });
 const footer=document.createElement('p');footer.className='wu-ai-report-footer';
 footer.textContent=report.identified
  ?'การวิเคราะห์นี้ได้รับอนุญาตให้ส่งข้อมูลระบุตัวตนจริงแล้ว'
  :'การวิเคราะห์นี้ใช้ข้อมูลที่ปกปิดรหัสและชื่อที่ตรวจพบ';
 bubble.appendChild(footer);
}
function renderRawExtras(bubble,msg){
 if(msg.rawPreview){
  const preview=msg.rawPreview;
  const details=document.createElement('details');
  details.className='wu-ai-raw-preview';
  const summary=document.createElement('summary');
  summary.textContent='ตรวจข้อมูลที่จะส่ง ('+preview.batches.length+' ชุด)';
  details.appendChild(summary);
  const note=document.createElement('p');
  note.textContent='โหมดปกปิดจะเปลี่ยนรหัสและชื่อที่ระบบตรวจพบเป็นชื่อแทน แต่ข้อความอิสระอาจยังมีข้อมูลส่วนบุคคล กรุณาตรวจตัวอย่างก่อนอนุญาต';
  details.appendChild(note);
  preview.batches.forEach((batch,i)=>{
   const item=document.createElement('details');
   const label=document.createElement('summary');
   label.textContent='ชุด '+(i+1)+' · '+batch.payload.threads.length+' สาย (ปกปิดตัวตน)';
   item.appendChild(label);
   item.addEventListener('toggle',()=>{
    if(item.open&&!item.querySelector('pre')){
     const code=document.createElement('pre');
     code.textContent=JSON.stringify(window.WUAIRaw.payloadForApproval(preview,i,false),null,2);
     item.appendChild(code);
    }
   });
   details.appendChild(item);
  });
  bubble.appendChild(details);
  if(!pending.has(key)&&(!msg.rawApproved||msg.rawFailed)){
   const controls=document.createElement('div');controls.className='wu-ai-raw-controls';
   if(msg.rawApproved){
    controls.append(rawButton('วิเคราะห์ต่อ',()=>approveRaw(msg,msg.rawAllowIdentifiers)));
   }else{
    controls.append(rawButton('วิเคราะห์แบบปกปิดรหัส',()=>approveRaw(msg,false)));
    controls.append(rawButton('อนุญาตส่งรหัส/ชื่อจริงครั้งนี้',()=>approveRaw(msg,true)));
   }
   controls.append(rawButton('ยกเลิก',()=>{msg.rawPreview=null;msg.rawState='ยกเลิกการส่งข้อมูลแล้ว';draw()}));
   bubble.appendChild(controls);
  }
 }
 if(msg.rawState){
  const note=document.createElement('div');note.className='wu-ai-raw-note';
  note.textContent=msg.rawState;bubble.appendChild(note);
 }
}
function draw(){
 log.replaceChildren();
 for(const msg of chats.get(key)||[]){
  const bubble=document.createElement('div');bubble.className='wu-ai-message '+msg.role+(msg.role==='user'?' bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-sm':' bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-white/5 text-slate-700 dark:text-slate-200');
  if(msg.rawReport)renderRawReport(bubble,msg);
  else if(msg.role==='assistant')formatAnswer(bubble,msg.text);
  else bubble.textContent=msg.text;
  if(msg.viewResult){const note=document.createElement('div');note.className='mt-2 pt-2 border-t border-slate-200/60 dark:border-white/10 text-xs font-semibold text-indigo-600 dark:text-indigo-300';note.textContent=msg.viewResult;bubble.appendChild(note)}
  renderRawExtras(bubble,msg);
  log.appendChild(bubble)
 }
 log.scrollTop=log.scrollHeight;
 if(key)window.WUAIHistory?.save(key,chats.get(key)||[]);
}
function refresh(){
 const c=context(), next=c.room?JSON.stringify([c.room,c.combined?'all_files':c.file,c.mode]):'hub';
 const title=c.room?(c.name||c.room):'หน้าหลัก';
 const detail=c.room?[c.room,c.file||(c.combined?'ทุกไฟล์':'ยังไม่ได้เลือกไฟล์'),c.mode==='review'?'ตรวจคะแนน':'ทำรายชื่อ'].join(' · '):'ยังไม่ได้เลือกห้อง';
 const readyForData=!!c.room&&(c.combined||!!c.file);
 const promptTitle=panel.querySelector('.wu-ai-suggestions > div');
 if(promptTitle)promptTitle.textContent=readyForData?'ตัวอย่างคำถาม':'เลือกห้องและไฟล์ข้อมูลก่อนใช้คำถามตัวอย่าง';
 panel.querySelectorAll('[data-prompt]').forEach(button=>{
  if(button.disabled===!readyForData)return;
  button.disabled=!readyForData;
  button.classList.toggle('opacity-50',!readyForData);
  button.classList.toggle('cursor-not-allowed',!readyForData);
  button.title=readyForData?'':'โปรดเลือกห้องและไฟล์ข้อมูลก่อน';
 });
 if(byId('wu-ai-context').textContent!==title)byId('wu-ai-context').textContent=title;
 if(byId('wu-ai-detail').textContent!==detail)byId('wu-ai-detail').textContent=detail;
 if(next!==key){
  key=next;
  if(!chats.has(key))chats.set(key,window.WUAIHistory?.load(key)||welcome());
  input.value='';draw();
 }
 const send=byId('wu-ai-form').querySelector('button[type=submit]');send.disabled=pending.has(key);send.setAttribute('aria-busy',String(pending.has(key)));
}
function setOpen(value){
 if(opened===value)return;
 opened=value;
 if(opened&&typeof isSidebarOpen!=='undefined'&&!isSidebarOpen&&typeof toggleSidebar==='function')toggleSidebar();
 sidebar.classList.toggle('wu-ai-active',opened);document.body.classList.toggle('wu-ai-docked',opened);
 trigger.setAttribute('aria-expanded',String(opened));
 trigger.setAttribute('aria-label',opened?'ปิด AI Assistant':'เปิด AI Assistant ในแถบด้านซ้าย');
 trigger.title=opened?'กลับไปที่เมนูหลัก':'เปิด AI Assistant ในแถบด้านซ้าย';
 if(launchLabel)launchLabel.textContent=opened?'ปิด AI':'ถาม AI ได้เลย';
 if(opened){markSeen();size();refresh();checkBackend();timer=setInterval(refresh,500)}else{clearInterval(timer);timer=null}
}
trigger.addEventListener('click',()=>setOpen(!opened));
byId('wu-ai-back').addEventListener('click',()=>setOpen(false));
byId('wu-ai-feedback').addEventListener('click',()=>{if(typeof openFeedbackModal==='function')openFeedbackModal()});
byId('wu-ai-new').addEventListener('click',()=>{
 refresh();pending.get(key)?.abort();pending.delete(key);
 window.WUAIHistory?.clear(key);
 chats.set(key,welcome());input.value='';draw();refresh();
});
panel.querySelectorAll('[data-prompt]').forEach(btn=>btn.addEventListener('click',()=>{input.value=btn.dataset.prompt;input.focus()}));
byId('wu-ai-form').addEventListener('submit',async e=>{
 e.preventDefault();const message=input.value.trim();if(!message)return;
 const previous=key;refresh();if(previous!==key||pending.has(key))return;
 // Context-specific questions must not use Gemini without actual room data.
 const current=context();
 if((!current.room||(!current.combined&&!current.file))&&needsRoomContext(message)){
  const history=chats.get(key);
  history.push({role:'user',text:message});
  history.push({role:'assistant',text:!current.room
    ?'ยังไม่ได้เลือกห้องครับ กรุณาเปิดห้องที่ต้องการก่อน แล้วเลือกไฟล์ข้อมูลเพื่อให้ผมสรุปจากข้อมูลจริงได้'
    :'ยังไม่ได้เลือกไฟล์ข้อมูลครับ กรุณาเลือกไฟล์ในห้องนี้ก่อน แล้วลองถามอีกครั้ง'});
  input.value='';draw();return;
 }
 const rawIntent=window.WUAIRaw?.intent(message);
 if(rawIntent){
  const history=chats.get(key);
  history.push({role:'user',text:message,privateSearch:true});
  input.value='';
  history.push(deviceMode.value==='device'?{role:'assistant',text:'AI บนอุปกรณ์รุ่นนี้ยังไม่รองรับการวิเคราะห์ต้นฉบับ กรุณาเปลี่ยนเป็น Cloud ที่มี Agent แบบเต็ม',privateSearch:true}:queueRaw(history,rawIntent,message,viewState()));
  draw();return;
 }
 const localQuery=window.WUSearch?.localIntent(message);
 if(localQuery){
  const history=chats.get(key), expected=viewState();
  history.push({role:'user',text:message,privateSearch:true});
  input.value='';
  const result=applyView({kind:'search',query:localQuery,filter:'all'},expected);
  history.push({role:'assistant',text:result||'ไม่สามารถค้นหาได้'});
  draw();return;
 }
 if(api!==null&&backendMode===null&&deviceMode.value==='cloud'){await checkBackend();refresh();if(previous!==key||pending.has(key))return;}
 const requestKey=key, history=chats.get(key), c=context(), expectedView=viewState();
 const snapshot=window.WUAIData?.snapshot(c)??null;
 const prior=history.slice(1).filter(m=>!m.transient&&!m.failed).map(m=>({role:m.role,content:m.privateSearch?'[มีการค้นหาหรือวิเคราะห์ข้อมูลส่วนบุคคลในเบราว์เซอร์ รายละเอียดไม่ส่งซ้ำ]':[m.text,m.viewResult].filter(Boolean).join('\n').trim().slice(0,4000)})).filter(m=>m.content).slice(-8);
 history.push({role:'user',text:message,privateSearch:deviceMode.value==='device'});input.value='';draw();
 const selectedMode=deviceMode.value;
 const allowDevice=selectedMode!=='cloud';
 const cloudReady=api!==null&&backendMode!==null;
 const useDevice=selectedMode==='device'||(!cloudReady&&allowDevice)||(edgeMode&&allowDevice&&(!providerConsent.checked||!edgeAvailable||backendMode!=='agent')&&!(fullBackend&&fullConsent.checked));
 if(!cloudReady&&!useDevice){history.push({role:'assistant',text:'Cloud AI ยังไม่พร้อม · สามารถเลือก AI บนอุปกรณ์เป็นทางสำรองได้'});draw();return}
 const controller=new AbortController();pending.set(requestKey,controller);refresh();
 const waiting={role:'assistant',text:'กำลังตรวจสอบข้อมูล...',transient:true};history.push(waiting);draw();
 const timeout=setTimeout(()=>controller.abort(),allowDevice?300000:edgeMode&&fullBackend&&fullConsent.checked?160000:50000);
 let usedDevice=false;
 async function runDevice(){
  usedDevice=true;
  for(let i=history.length-1;i>=0;i--)if(history[i].role==='user'){history[i].privateSearch=true;break}
  waiting.text='กำลังเตรียม WebLLM บนอุปกรณ์...';if(opened&&key===requestKey)draw();
  const plan=await window.WUAIDevice.plan(message,(percent)=>{waiting.text='กำลังโหลดโมเดลบนอุปกรณ์ '+percent+'%';if(opened&&key===requestKey)draw()},controller.signal);
  if(viewState()!==expectedView)throw Error('มุมมองเปลี่ยนแล้ว กรุณาสั่งใหม่');
  const result=window.WUAILite.execute(plan,window.WUAIData?.snapshot(c)??null);
  return {...result,mode:'agent',provider_used:'device',model_used:'Qwen2.5-1.5B',fallback_model:selectedMode==='auto'};
 }
 async function runCloud(){
  const fullAllowed=edgeMode&&fullBackend&&fullConsent.checked;
  const standardPayload={message,snapshot,history:prior,...(providerConsent.checked&&(edgeMode?renderProviders.length:externalProviders.length)?{allow_provider_fallback:true}:{})};
  async function request(path,payload,ms){
   const signal=typeof AbortSignal.any==='function'?AbortSignal.any([controller.signal,AbortSignal.timeout(ms)]):controller.signal;
   const r=await fetch(api+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
   if(!r.ok){const error=await r.json().catch(()=>({}));const err=Error(typeof error.detail==='string'?error.detail:r.status===422?'รูปแบบข้อมูลไม่ตรงกับ Backend กรุณารีโหลดหน้าเว็บ':'HTTP '+r.status);err.status=r.status;throw err}
   return await r.json();
  }
  async function full(){
   waiting.text='กำลังเรียก Agent แบบเต็ม (Render อาจต้องตื่นจาก Cold Start)...';if(opened&&key===requestKey)draw();
   return await request('/api/chat',standardPayload,125000);
  }
  if(!edgeMode)return await request('/api/chat',standardPayload,45000);
  if(!providerConsent.checked||!edgeAvailable){
   if(fullAllowed)return await full();
   throw Error('กรุณาอนุญาต Cloudflare AI หรือ Agent แบบเต็ม หรือเลือก AI บนอุปกรณ์');
  }
  let data;
  try{data=await request('/api/edge-plan',{message,approved:true},25000)}
  catch(err){
   if(fullAllowed&&!controller.signal.aborted&&([429,500,502,503,504].includes(err.status)||err instanceof TypeError||err.name==='TimeoutError'))return await full();
   throw err;
  }
  if(viewState()!==expectedView)throw Error('มุมมองเปลี่ยนแล้ว กรุณาสั่งใหม่');
  const result=window.WUAILite.execute(data.plan,window.WUAIData?.snapshot(c)??null);
  if(result.defer&&fullAllowed)return await full();
  return {...result,mode:'agent',provider_used:'cloudflare',model_used:data.model_used};
 }
 try{
  let data;
  if(useDevice)data=await runDevice();
  else {
   try{data=await runCloud()}
   catch(err){
    if(!allowDevice||controller.signal.aborted||!([429,500,502,503,504].includes(err.status)||err instanceof TypeError||err.name==='TimeoutError'))throw err;
    data=await runDevice();
   }
  }
  if(chats.get(requestKey)!==history)return;
  history.splice(history.indexOf(waiting),1);
  const source=data.needs_context?'':data.fallback?'Gemini ตอบไม่สำเร็จ · ผลตรวจจากระบบโดยตรง\n':data.mode==='local'?'ตรวจด้วยกฎของระบบ (ไม่ใช่ AI)\n':'';
  const modelInfo=data.mode==='agent'&&typeof data.model_used==='string'
   ?(providerNames[data.provider_used]||'Gemini')+' · '+data.model_used+(data.fallback_model?' (สำรอง)':'')+'\n':'';
  if(data.action?.kind==='raw_analysis'){
   history.push(opened&&key===requestKey?queueRaw(history,data.action,message,expectedView):{role:'assistant',text:'ยังไม่ได้เตรียมต้นฉบับ เพราะไม่ได้เปิดแชตเดิมอยู่'});
   backendMode=data.mode;return;
  }
  const viewResult=data.action?(opened&&key===requestKey?applyView(data.action,expectedView):'ยังไม่ได้ปรับตาราง เพราะไม่ได้เปิดแชตเดิมอยู่'):null;
  history.push({role:'assistant',text:modelInfo+source+(data.answer||viewResult||'ไม่ได้รับข้อความตอบกลับ'),viewResult:data.answer?viewResult:null,privateSearch:usedDevice});
  if(!usedDevice)backendMode=data.mode;
 }catch(err){
  if(chats.get(requestKey)!==history)return;
  const i=history.indexOf(waiting);if(i>=0)history.splice(i,1);
  history.push({role:'assistant',failed:true,text:err.name==='AbortError'?'ระบบตอบกลับช้าเกินกำหนด กรุณาลองใหม่':err instanceof TypeError?'เชื่อมต่อ Backend ไม่ได้ กรุณาตรวจสอบพอร์ต 8081':String(err.message||'ไม่สามารถรับคำตอบได้')});
 }finally{
  clearTimeout(timeout);
  if(pending.get(requestKey)===controller)pending.delete(requestKey);
  if(opened&&key===requestKey){refresh();draw();checkBackend()}
 }
});
window.addEventListener('pagehide',()=>{
 for(const [contextKey,messages] of chats)window.WUAIHistory?.save(contextKey,messages);
});
input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();byId('wu-ai-form').requestSubmit()}});
window.addEventListener('resize',()=>{if(opened)size()});
function resizeAt(x,y){if(mobile())height=y;else width=x;size()}
function finish(){document.body.classList.remove('wu-ai-resizing');try{localStorage.setItem('wu-ai-width',String(width))}catch(_){}}
handle.addEventListener('pointerdown',e=>{e.preventDefault();handle.setPointerCapture(e.pointerId);document.body.classList.add('wu-ai-resizing')});
handle.addEventListener('pointermove',e=>{if(handle.hasPointerCapture(e.pointerId))resizeAt(e.clientX,e.clientY)});
handle.addEventListener('lostpointercapture',finish);
handle.addEventListener('keydown',e=>{const d=['ArrowRight','ArrowDown'].includes(e.key)?20:['ArrowLeft','ArrowUp'].includes(e.key)?-20:0;if(!d)return;e.preventDefault();const r=sidebar.getBoundingClientRect();resizeAt(r.width+d,r.height+d);finish()});
})();