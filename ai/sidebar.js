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
 <div id="wu-ai-status" class="text-xs text-slate-500 dark:text-slate-400 mt-2 font-medium" role="status">AI ทำงานบนอุปกรณ์ของคุณ · เปิด AI เพื่อเตรียมโมเดล</div>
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
// Inference and tools run only in this browser.
const modelName='WU AI · Cloud API';
const readyLabel=()=>modelName+' · พร้อมใช้งาน';
let modelLoad=null,modelGeneration=0;
const controls=document.createElement('div');controls.className='flex flex-wrap gap-2 mt-2 text-xs';
const release=document.createElement('button');release.type='button';release.textContent='ตัดการเชื่อมต่อ AI';release.className='wu-ai-raw-button';
const cancel=document.createElement('button');cancel.type='button';cancel.textContent='หยุดงาน AI';cancel.className='wu-ai-raw-button';cancel.hidden=true;
const retry=document.createElement('button');retry.type='button';retry.textContent='ตรวจสอบ API อีกครั้ง';retry.className='wu-ai-raw-button';retry.hidden=true;controls.append(cancel,retry);status.after(controls);
const privacyNotice=document.createElement("p");privacyNotice.className="text-xs text-slate-500 mt-1";privacyNotice.textContent="คำถามส่งไปประมวลผลผ่าน Gemini API โปรดไม่พิมพ์ชื่อจริง รหัสนักศึกษา เบอร์โทร หรือข้อมูลส่วนบุคคล ต้นฉบับจะส่งเมื่อยืนยันเท่านั้น";controls.after(privacyNotice);
function modelProgress(percent,stage){status.textContent='WU AI'+(Number.isFinite(percent)?' · '+percent.toFixed(1)+'%':'')+(stage?' · '+String(stage).slice(0,220):' · กำลังเตรียมโมเดล');}
function checkBackend(){
 retry.hidden=true;
 if(window.WUAIDevice?.ready()){status.textContent=readyLabel();return Promise.resolve(true);}
 if(modelLoad)return modelLoad;
 const generation=modelGeneration;
 status.textContent='กำลังตรวจสอบ API...';
 modelLoad=(async()=>{
  try{await window.WUAIDevice.prepare(modelProgress);if(generation!==modelGeneration)return false;status.textContent=readyLabel();return true;}
  catch(e){if(generation===modelGeneration){retry.hidden=false;status.textContent='API ไม่พร้อม: '+String(e?.message||e||'ไม่ทราบสาเหตุ').slice(0,400)+(/QuotaExceeded|NS_ERROR_DOM_QUOTA|disk full/i.test(String(e?.message||e))?' · ตรวจพื้นที่ว่างและโควตาแคชของเบราว์เซอร์':'');}return false;}
  finally{if(generation===modelGeneration)modelLoad=null;}
 })();return modelLoad;
}
function stopModel(){
 modelGeneration++;for(const job of pending.values())job.abort();
 window.WUAIDevice?.stop();modelLoad=null;status.textContent='ยกเลิกการเชื่อมต่อ AI แล้ว';
}
release.addEventListener('click',stopModel);
retry.addEventListener('click',()=>{if(!pending.size)checkBackend()});
cancel.addEventListener('click',()=>{for(const job of pending.values())job.abort();});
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
  if(result.count===0)return 'ไม่พบข้อสังเกตประเภทนี้ในใบงานปัจจุบัน';
  return result.opened?'เปิดหลักฐานข้อสังเกต '+result.count+' รายการแล้ว — ตรวจชื่อและข้อความต้นฉบับด้านขวา (ยังไม่ใช่ข้อยืนยัน)':'พบข้อสังเกต '+result.count+' รายการ แต่ยังเปิดแผงหลักฐานไม่ได้';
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
  if(action.kind==='filter'&&action.filter==='hidden'){
   byId('tableHeader')?.scrollIntoView?.({block:'start',behavior:'smooth'});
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
 if(s.skipped_threads)notices.push(s.skipped_threads+' สายเกินขอบเขตที่จัดชุดได้');
 return {
  role:'assistant',
  text:'คำถามนี้ต้องตรวจข้อความต้นฉบับและแถวที่เกี่ยวข้องก่อนสรุปสาเหตุ\n'+
       'ตรวจพบ '+s.candidate_threads+' สายสนทนาที่เข้าข่าย จาก '+s.scanned_threads+' สายที่ค้นหา\n'+
       'เตรียมอ่าน '+s.selected_threads+' สาย แบ่งวิเคราะห์เป็น '+result.batches.length+' ชุด'+
       (notices.length?'\nข้อจำกัด: '+notices.join(' · '):'')+
       '\nเลือกโหมดส่งข้อมูลด้านล่าง ระบบจะแสดงข้อค้นพบสำคัญพร้อมรหัสนักศึกษาและหลักฐานในสรุปเดียว โปรดตรวจข้อมูลและยืนยันว่ามีสิทธิ์ส่งก่อนเริ่มวิเคราะห์',
  rawPreview:result,rawResults:[],rawApproved:false,rawFailed:false,rawAllowIdentifiers:false,rawRoom:context().room,expected,privateSearch:true
 };
}
function publishRawResult(msg,history,complete){
 const prepared=msg.rawPreview,s=prepared.summary;
 const total=prepared.batches.length,done=msg.rawResults.length;
 if(!done)return;
 const items=msg.rawResults.map((item,i)=>({
  ...item,
  aliases:msg.rawAllowIdentifiers?new Map():window.WUAIRaw.displayAliases(prepared,i),
  threads:prepared.batches[i].payload.threads.map(thread=>({
   ref:thread.ref,studentIds:[...new Set(thread.rows.map(row=>String(row.student_id||'').trim()).filter(id=>/^\d{8}$/.test(id)))],checkedComments:thread.comments.length,total_comments:thread.total_comments,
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
 if(!aiCount)return;
 const batches=results.map((item,index)=>({
  index:index+1,mode:item.mode,
  answer:String(item.answer||''),
  refs:item.mode==='agent'?item.refs.filter(ref=>source.batches[index].refs.has(ref)):[]
 }));
 const question=window.WUAIRaw.payloadForApproval(source,0,msg.rawAllowIdentifiers).question.slice(0,1000);
 const body={question,approved:true,allow_identifiers:msg.rawAllowIdentifiers,
  candidate_threads:source.summary.candidate_threads,
  processed_threads:results.reduce((n,item)=>n+item.count,0),
  skipped_threads:source.summary.skipped_threads,
  truncated_threads:source.summary.truncated_threads,batches};
 const output=await window.WUAIAgent.selectHighlights(body,{signal:controller.signal,progress:modelProgress});
 if(output.mode==='agent'&&typeof output.answer==='string'&&Array.isArray(output.refs)){
  const valid=new Set(batches.flatMap(batch=>batch.mode==='agent'?batch.refs.map(ref=>'B'+batch.index+':'+ref):[]));
  if((!output.refs.length&&!output.no_findings)||!output.refs.every(ref=>valid.has(ref)))throw Error('ข้อสรุปไม่มีหลักฐานอ้างอิงที่ตรวจสอบได้');
  msg.rawSynthesis={
   answer:msg.rawAllowIdentifiers?output.answer:output.answer.replace(/(?<!\d)\d{7,16}(?!\d)/g,'[รหัสปกปิด]'),
   refs:output.refs,displayOnly:!!output.displayOnly,totalFindings:output.totalFindings||0,shown:output.shown||0
  };
 }else{
  msg.rawSynthesisFailure=output.reason||'ยังไม่สามารถสังเคราะห์ข้อค้นพบได้';
 }
}
async function approveRaw(msg,allowIdentifiers=false){
 if(allowIdentifiers&&!window.WUAIDevice?.identifiedAllowed?.())throw Error("โหมดส่งข้อมูลจริงยังไม่เปิดใช้กับบริการนี้");
 const requestKey=key,history=chats.get(key);
 if(!history?.includes(msg)||!msg.rawPreview||pending.has(key))return;
 if(viewState()!==msg.expected){msg.rawState='มุมมองเปลี่ยนแล้ว กรุณาสั่งใหม่';msg.rawFailed=true;draw();return}
 if(pending.size){msg.rawState='AI กำลังทำงานอื่นอยู่';draw();return}
 const prepared=msg.rawPreview;
 if(msg.rawApproved && msg.rawAllowIdentifiers!==!!allowIdentifiers)return; // Resume cannot change permission.
 msg.rawAllowIdentifiers=!!allowIdentifiers;
 msg.rawApproved=true;msg.rawFailed=false;
 const controller=new AbortController();
 pending.set(requestKey,controller);
 refresh();draw();
 try{
  // A transient failure in one batch must not disable AI for later batches.
  for(let i=msg.rawResults.length;i<prepared.batches.length;i++){
   if(viewState()!==msg.expected)throw Error('มุมมองข้อมูลเปลี่ยนระหว่างวิเคราะห์ จึงหยุดเพื่อป้องกันการใช้ข้อมูลคนละชุด');
   msg.rawState='กำลังวิเคราะห์ชุด '+(i+1)+'/'+prepared.batches.length+'…';
   if(opened&&key===requestKey)draw();
   const batch=prepared.batches[i];
   const outbound=window.WUAIRaw.payloadForApproval(prepared,i,msg.rawAllowIdentifiers);
   const data=await window.WUAIAgent.analyzeRaw(outbound,{signal:controller.signal,progress:modelProgress});
   if(!data||data.mode!=='agent'||typeof data.answer!=='string'||!data.answer.trim())throw Error('AI ผ่าน API ยังวิเคราะห์ชุดนี้ไม่สำเร็จ');
   if(chats.get(requestKey)!==history)return;
   const answer=msg.rawAllowIdentifiers?data.answer:data.answer.replace(/(?<!\d)\d{7,16}(?!\d)/g,'[รหัสปกปิด]');
   msg.rawResults.push({count:batch.payload.threads.length,answer,refs:Array.isArray(data.refs)?data.refs:[],mode:data.mode==='local'?'local':'agent'});

  }
  if(chats.get(requestKey)!==history)return;
  publishRawResult(msg,history,msg.rawResults.length===1); // Synthesis still pending for multiple batches.
  if(opened&&key===requestKey)draw();
  const hasFindings=msg.rawResults.some(item=>item.mode==='agent'&&item.refs.length);
  if(msg.rawResults.length>=2&&!hasFindings)publishRawResult(msg,history,true);
  if(hasFindings){
   msg.rawState='กำลังสรุปประเด็นร่วมจากผลวิเคราะห์หลายชุด…';
   if(opened&&key===requestKey)draw();
   try{msg.rawSynthesisFailure=null;await synthesizeRawBatches(msg,controller)}
   catch(error){
    if(controller.signal.aborted)throw error;
    const lines=[],refs=new Set();
    msg.rawResults.forEach((item,i)=>{
     if(item.mode!=='agent')return;
     const valid=new Set(item.refs);
     for(const line of String(item.answer||'').split('\n')){
      if(!line.startsWith('- '))continue;
      const citations=[...line.matchAll(/\[(E\d+)\]/g)].map(m=>m[1]);
      if(!citations.length||citations.some(ref=>!valid.has(ref)))continue;
      const rewritten=line.replace(/\[(E\d+)\]/g,(_,ref)=>{
       const full='B'+(i+1)+':'+ref;refs.add(full);return '['+full+']';
      });
      lines.push(rewritten);
     }
    });
    if(lines.length){
     const top=lines.slice(0,5);
     msg.rawSynthesis={answer:top.join('\n'),refs:[...new Set(top.flatMap(line=>[...line.matchAll(/\[(B\d+:E\d+)\]/g)].map(m=>m[1])))],displayOnly:true,totalFindings:lines.length,shown:top.length};
     msg.rawSynthesisFailure=null;
    }else msg.rawSynthesisFailure='สรุปรวมไม่ได้ · ผลรายชุดยังแสดงด้านล่าง';
   }
   if(chats.get(requestKey)!==history)return;
   publishRawResult(msg,history,!!msg.rawSynthesis);
  }
  if(hasFindings&&!msg.rawSynthesis){msg.rawFailed=true;msg.rawState='วิเคราะห์รายชุดแล้ว แต่ยังสรุปรวมไม่สำเร็จ · กดวิเคราะห์ต่อ';}
  else{msg.rawPreview=null;msg.rawState=null;}
 }catch(err){
  if(chats.get(requestKey)!==history)return;
  msg.rawFailed=true;
  const reason=err.name==='AbortError'?'ยกเลิกแล้ว · กดวิเคราะห์ต่อได้':err.name==='TimeoutError'?'ชุดปัจจุบันใช้เวลานานเกินกำหนด':String(err.message||'วิเคราะห์ไม่สำเร็จ');
  msg.rawState='สำเร็จ '+msg.rawResults.length+'/'+prepared.batches.length+' ชุด · '+reason;
  publishRawResult(msg,history,false);
 }finally{
  if(pending.get(requestKey)===controller)pending.delete(requestKey);
  if(opened&&key===requestKey){refresh();draw();if(window.WUAIDevice?.ready())status.textContent=readyLabel()}
 }
}
function rawButton(label,fn){
 const button=document.createElement('button');button.type='button';button.className='wu-ai-raw-button';button.textContent=label;button.addEventListener('click',fn);return button;
}
function renderRawReport(bubble,msg){
 const report=msg.rawReport;
 // Resolve source references locally for display only. Never attribute a finding to
 // every student in a multi-person thread; the IDs are navigation context.
 const idsFor=(item,ref)=>item?.threads?.find(t=>t.ref===ref)?.studentIds||[];
 const labelFor=(item,ref)=>{
  const ids=idsFor(item,ref);
  const source=item?.sourceRefs?.get(ref);
  return ids.length?'รหัสในสาย '+ids.join(', '):source?.thread?'สายสนทนา '+source.thread:'หลักฐาน '+ref;
 };
 const display=(text,item)=>String(text||'').split('\n').map(line=>{
  const citations=[...line.matchAll(/\[(?:B(\d+):)?(E\d+)\]/g)];
  const known=new Map();
  for(const [,batch,ref] of citations){
   const target=batch?report.items[Number(batch)-1]:item;
   for(const [alias,id] of Object.entries(target?.aliases?.get(ref)||{})){
    if(!known.has(alias))known.set(alias,new Set());
    known.get(alias).add(id);
   }
  }
  const restored=line.replace(/\[(?:รหัส|บุคคล) \d+\]/g,alias=>{
   const ids=known.get(alias);return ids?.size===1?'รหัส '+[...ids][0]:alias;
  });
  return restored.replace(/\[(?:B(\d+):)?(E\d+)\]/g,(all,batch,ref)=>{
   const target=batch?report.items[Number(batch)-1]:item;
   if(!target)return all;
   const source=target.sourceRefs?.get(ref);
   return '('+labelFor(target,ref)+')';
  });
 }).join('\n');
 bubble.classList.add('wu-ai-report-message');
 const header=document.createElement('div');
 header.className='wu-ai-report-header';
 const title=document.createElement('strong');
 title.textContent='สรุปการตรวจข้อมูลต้นฉบับ';
 const status=document.createElement('span');
 status.className='wu-ai-report-status';
 status.textContent=!report.complete?'AI วิเคราะห์ยังไม่ครบ / รอสรุปรวม':report.local?(report.ai?'AI วิเคราะห์บางส่วน':'ตรวจโครงสร้างเท่านั้น'):(report.truncated||report.skipped?'AI วิเคราะห์ข้อมูลบางส่วน':'AI วิเคราะห์ครบทุกชุดที่เลือก');
 header.append(title,status);bubble.appendChild(header);

 const intro=document.createElement('p');
 intro.className='wu-ai-report-intro';
 intro.textContent=report.local
  ?'มีบางชุดที่ AI ผ่าน API ไม่สามารถวิเคราะห์ได้ จึงใช้การตรวจความเชื่อมโยงของข้อมูลแทน'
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
 addStat(report.ai+'/'+report.batches,'ชุดที่ AI วิเคราะห์สำเร็จ');
 addStat(report.local,'ชุดตรวจโครงสร้างเท่านั้น');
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
  heading.textContent='ประเด็นสำคัญที่ควรตรวจสอบก่อน';
  section.appendChild(heading);
  const answer=document.createElement('div');
  answer.className='wu-ai-report-answer';
  formatAnswer(answer,display(report.synthesis.answer));
  section.appendChild(answer);
  const summaryNote=document.createElement('p');summaryNote.className='wu-ai-report-subnote';
  summaryNote.textContent=(report.synthesis.totalFindings?'แสดง '+report.synthesis.shown+' จาก '+report.synthesis.totalFindings+' ข้อค้นพบ · ':'')+(report.synthesis.displayOnly?'จัดลำดับจากผลวิเคราะห์ที่มีหลักฐานโดยระบบ':'คัดเลือกโดย AI จากผลทุกชุด');
  section.appendChild(summaryNote);
  const links=document.createElement('div');
  links.className='wu-ai-raw-controls';
  for(const citation of report.synthesis.refs){
   const match=/^B(\d+):(E[1-8])$/.exec(citation);
   if(!match)continue;
   const item=report.items[Number(match[1])-1];
   const original=item?.sourceRefs.get(match[2]);
   if(!original)continue;
   links.appendChild(rawButton(idsFor(item,match[2]).length?'เปิดหลักฐาน · '+labelFor(item,match[2]):'หลักฐาน '+citation,()=>{
    if(context().room===msg.evidenceRoom&&typeof openFbPopup==='function')
     openFbPopup(original.file,original.thread);
   }));
  }
  section.appendChild(links);
  bubble.insertBefore(section,stats);
 }else if(report.synthesisFailure){
  const note=document.createElement('p');
  note.className='wu-ai-report-subnote';
  note.textContent='ยังไม่มีข้อสรุปข้ามชุด: '+report.synthesisFailure;
  bubble.appendChild(note);
 }

 // Show brief per-batch highlights without pretending they are a verified
 // cross-batch conclusion. The full cited answer stays under its batch.
 const highlights=report.items.flatMap((item,i)=>{
  if(item.mode!=='agent'||!item.refs.length)return [];
  const line=String(item.answer).split('\n')
   .map(text=>text.replace(/^[\s*•\-0-9.()]+/,'').replace(/\*\*/g,'').trim())
   .find(text=>text.length>=12&&!/^(?:ข้อจำกัด|หมายเหตุ|ผลตรวจ|ผลการวิเคราะห์|สรุปผล)$/i.test(text));
  return line?[{index:i+1,text:display(line,item)}]:[];
 }).slice(0,3);
 if(highlights.length&&!report.synthesis?.answer){
  const section=document.createElement('div');section.className='wu-ai-report-highlights';
  const heading=document.createElement('strong');heading.textContent='ประเด็นจาก AI ผ่าน API (ยังต้องตรวจหลักฐาน)';
  section.appendChild(heading);
  for(const item of highlights){
   const note=document.createElement('p');note.textContent='ชุด '+item.index+' · '+item.text;
   section.appendChild(note);
  }
  bubble.appendChild(section);
 }

 const allDetails=document.createElement('details');
 allDetails.className='wu-ai-report-batch';
 const detailsTitle=document.createElement('summary');
 detailsTitle.className='wu-ai-report-section-title';
 detailsTitle.textContent='ดูรายละเอียดทุกชุด ('+report.items.length+' ชุด)';
 allDetails.appendChild(detailsTitle);bubble.appendChild(allDetails);
 report.items.forEach((item,i)=>{
  const section=document.createElement('details');
  section.className='wu-ai-report-batch';
  const summary=document.createElement('summary');
  summary.textContent='ชุด '+(i+1)+' · '+item.count+' สาย · '+(item.mode==='agent'?'วิเคราะห์ด้วย AI ผ่าน API':'ตรวจในเครื่อง');
  section.appendChild(summary);
  const body=document.createElement('div');body.className='wu-ai-report-batch-body';
  if(item.mode==='agent'){
   const answer=document.createElement('div');answer.className='wu-ai-report-answer';
   formatAnswer(answer,display(item.answer,item));
   body.appendChild(answer);
  }else{
   const reason=String(item.answer).split('\n').find(line=>line.startsWith('สาเหตุที่ไม่ได้ใช้ AI ผ่าน API:'));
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
    if(source)links.appendChild(rawButton(idsFor(item,ref).length?'เปิดหลักฐาน · '+labelFor(item,ref):'หลักฐาน '+ref,()=>{if(context().room===msg.evidenceRoom&&typeof openFbPopup==='function')openFbPopup(source.file,source.thread)}));
   }
   body.appendChild(links);
  }
  section.appendChild(body);allDetails.appendChild(section);
 });
 const footer=document.createElement('p');footer.className='wu-ai-report-footer';
 footer.textContent=report.identified
  ?'การวิเคราะห์นี้ได้รับอนุญาตให้ส่งข้อมูลระบุตัวตนจริงแล้ว'
  :'API ใช้ข้อมูลที่ปกปิดตัวตน รหัสที่ AI ระบุจะถูกแปลงกลับจากหลักฐานในเบราว์เซอร์ รหัสในสายหลักฐานอาจมีหลายคน ไม่ได้แปลว่าทุกคนมีปัญหา';
 bubble.appendChild(footer);
}
function renderRawExtras(bubble,msg){
 if(msg.rawPreview){
  const preview=msg.rawPreview;
  const actualAllowed=!!window.WUAIDevice?.identifiedAllowed?.();
  const actual=msg.rawApproved?msg.rawAllowIdentifiers:!!msg.rawUseActual&&actualAllowed;
  const details=document.createElement('details');
  details.className='wu-ai-raw-preview';
  const summary=document.createElement('summary');
  summary.textContent='ตรวจข้อมูลที่จะวิเคราะห์ ('+preview.batches.length+' ชุด)';
  details.appendChild(summary);
  const note=document.createElement('p');
  note.textContent=actual?'โหมดข้อมูลจริง: ข้อความ ชื่อ และรหัสจะถูกส่งไปยังบริการ AI เมื่อยืนยัน':'โหมด Free Tier: ใช้รหัสแทนที่คงความสัมพันธ์เดิมและแปลงกลับในหน้าเว็บ ข้อความอิสระอาจยังมีข้อมูลส่วนบุคคล โปรดตรวจและไม่ส่งข้อมูลที่มีข้อจำกัด';
  details.appendChild(note);
  preview.batches.forEach((batch,i)=>{
   const item=document.createElement('details');
   const label=document.createElement('summary');
   label.textContent='ชุด '+(i+1)+' · '+batch.payload.threads.length+' สาย ('+(actual?'ข้อมูลจริง':'ปกปิดตัวตน')+')';
   item.appendChild(label);
   item.addEventListener('toggle',()=>{
    if(item.open&&!item.querySelector('pre')){
     const code=document.createElement('pre');
     code.textContent=JSON.stringify(window.WUAIRaw.payloadForApproval(preview,i,actual),null,2);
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
    if(actualAllowed){
     const toggle=rawButton(actual?'เปลี่ยนเป็นโหมดปกปิด':'เลือกโหมดส่งข้อมูลจริง',()=>{msg.rawUseActual=!actual;draw()});
     controls.append(toggle);
    }else{
     const info=document.createElement('p');info.className='wu-ai-report-subnote';
     info.textContent='โหมดส่งข้อมูลจริงยังไม่เปิด: Gemini Free Tier ไม่อนุญาตให้ส่งข้อมูลส่วนบุคคล';
     bubble.appendChild(info);
    }
    const outboundPreview=document.createElement('details');
    const previewHeading=document.createElement('summary');previewHeading.textContent=actual?'ตรวจข้อมูลจริงที่จะส่งไป API':'ตรวจข้อมูลที่ปกปิดแล้วก่อนส่ง';outboundPreview.appendChild(previewHeading);
    const previewText=document.createElement('pre');previewText.style.whiteSpace='pre-wrap';previewText.style.maxHeight='260px';previewText.style.overflow='auto';
    outboundPreview.addEventListener('toggle',()=>{if(outboundPreview.open&&!previewText.textContent){previewText.textContent=preview.batches.map((_,i)=>JSON.stringify(window.WUAIRaw.payloadForApproval(preview,i,actual),null,2)).join('\n\n')}});
    outboundPreview.appendChild(previewText);bubble.appendChild(outboundPreview);
    controls.append(rawButton(actual?'อนุญาตส่งข้อมูลจริง (ยืนยันว่ามีสิทธิ์)':'อนุญาตวิเคราะห์และแสดงรหัสจริงในผลสรุป',()=>approveRaw(msg,actual)));

   }
   controls.append(rawButton('ยกเลิก',()=>{msg.rawPreview=null;msg.rawState='ยกเลิกการวิเคราะห์แล้ว';draw()}));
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
 const send=byId('wu-ai-form').querySelector('button[type=submit]');send.disabled=pending.size>0;send.setAttribute('aria-busy',String(pending.size>0));cancel.hidden=pending.size===0;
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
 if(opened){markSeen();size();refresh();if(!window.WUAIDevice?.ready()&&!modelLoad&&!pending.size){status.textContent='พร้อมใช้เครื่องมือตรวจข้อมูล · AI ประมวลผลผ่าน API';retry.hidden=false;retry.textContent='ตรวจสอบ API';}timer=setInterval(refresh,500)}else{clearInterval(timer);timer=null}
}
trigger.addEventListener('click',()=>setOpen(!opened));
byId('wu-ai-back').addEventListener('click',()=>setOpen(false));
byId('wu-ai-feedback').addEventListener('click',()=>{if(typeof openFeedbackModal==='function')openFeedbackModal()});
byId('wu-ai-new').addEventListener('click',()=>{
 refresh();pending.get(key)?.abort();
 window.WUAIHistory?.clear(key);
 chats.set(key,welcome());input.value='';draw();refresh();
});
const quickTools=[
 {kind:'summary',scope:'all'},
 {kind:'count',scope:'all',metric:'duplicates'},
 {kind:'audit'}
];
panel.querySelectorAll('[data-prompt]').forEach((btn,i)=>btn.addEventListener('click',()=>{
 refresh();if(pending.size||btn.disabled)return;
 const c=context(),snapshot=window.WUAIData?.snapshot(c);
 if(!snapshot)return;
 const tool=quickTools[i];if(!tool)return;
 const result=tool.kind==='audit'?window.WUAILite.auditNumbers(snapshot):window.WUAILite.execute(tool,snapshot);
 const history=chats.get(key);
 history.push({role:'user',text:btn.dataset.prompt,privateSearch:!!c.room});
 history.push({role:'assistant',text:'ผลตรวจจากเครื่องมือโดยตรง (ไม่ใช้ LLM)\n'+result.answer,privateSearch:!!c.room});
 draw();refresh();
}));
byId('wu-ai-form').addEventListener('submit',async e=>{
 e.preventDefault();const message=input.value.trim();if(!message)return;
 if(/(?<!\d)\d{7,16}(?!\d)|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(message)){const h=chats.get(key);h?.push({role:'assistant',text:'เพื่อความเป็นส่วนตัว กรุณาค้นหารหัสหรือข้อมูลส่วนบุคคลจากช่องค้นหาในตารางโดยตรง ไม่ส่งให้ AI'});draw();return;}
 const previous=key;refresh();if(previous!==key||pending.size)return;
 // Context-specific questions must not use AI ผ่าน API without actual room data.
 const current=context();
 if((!current.room||(!current.combined&&!current.file))&&needsRoomContext(message)){
  const history=chats.get(key);
  history.push({role:'user',text:message});
  history.push({role:'assistant',text:!current.room
    ?'ยังไม่ได้เลือกห้องครับ กรุณาเปิดห้องที่ต้องการก่อน แล้วเลือกไฟล์ข้อมูลเพื่อให้ผมสรุปจากข้อมูลจริงได้'
    :'ยังไม่ได้เลือกไฟล์ข้อมูลครับ กรุณาเลือกไฟล์ในห้องนี้ก่อน แล้วลองถามอีกครั้ง'});
  input.value='';draw();return;
 }
 const requestKey=key, history=chats.get(key), c=context(), expectedView=viewState();
 const snapshot=window.WUAIData?.snapshot(c)??null;
 const prior=history.slice(1).filter(m=>!m.transient&&!m.failed&&!m.rawPreview&&!m.rawReport).map(m=>({role:m.role,content:[m.text,m.viewResult].filter(Boolean).join('\n').trim().slice(0,4000)})).filter(m=>m.content).slice(-8);
 history.push({role:'user',text:message,privateSearch:!!c.room});input.value='';draw();
 const controller=new AbortController();pending.set(requestKey,controller);refresh();
 const waiting={role:'assistant',text:'กำลังเลือกเครื่องมือจากคำถาม...',transient:true};history.push(waiting);draw();
 let lastPaint=0;
 try{
  const data=await window.WUAIAgent.run(message,snapshot,prior,{signal:controller.signal,progress:modelProgress,onToken:text=>{waiting.text=text;if(opened&&key===requestKey&&Date.now()-lastPaint>150){lastPaint=Date.now();draw()}}});
  if(chats.get(requestKey)!==history)return;
  history.splice(history.indexOf(waiting),1);
  const modelInfo=(data.model_used||'WU AI')+'\n';
  if(controller.signal.aborted)throw new DOMException('ยกเลิก','AbortError');
  if(viewState()!==expectedView)throw Error('มุมมองเปลี่ยนระหว่างประมวลผล กรุณาสั่งใหม่');
  if(data.action?.kind==='raw_analysis'){
   history.push(opened&&key===requestKey?queueRaw(history,data.action,message,expectedView):{role:'assistant',text:'ยังไม่ได้เตรียมต้นฉบับ เพราะไม่ได้เปิดแชตเดิมอยู่'});
   return;
  }
  const viewResult=data.action?(opened&&key===requestKey?applyView(data.action,expectedView):'ยังไม่ได้ปรับตาราง เพราะไม่ได้เปิดแชตเดิมอยู่'):null;
  history.push({role:'assistant',text:modelInfo+(data.answer||viewResult||'ไม่ได้รับข้อความตอบกลับ'),viewResult:data.answer?viewResult:null,privateSearch:!!c.room});
 }catch(err){
  if(chats.get(requestKey)!==history)return;
  const i=history.indexOf(waiting);if(i>=0)history.splice(i,1);
  history.push({role:'assistant',failed:true,text:err.name==='AbortError'?'ยกเลิกการประมวลผลแล้ว':err instanceof TypeError?'เกิดข้อผิดพลาดระหว่างประมวลผลในเบราว์เซอร์':String(err?.message||err||'ไม่สามารถรับคำตอบได้').slice(0,400)});
 }finally{
  if(pending.get(requestKey)===controller)pending.delete(requestKey);
  if(opened&&key===requestKey){refresh();draw();if(window.WUAIDevice?.ready()){status.textContent=readyLabel();retry.hidden=true;}}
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