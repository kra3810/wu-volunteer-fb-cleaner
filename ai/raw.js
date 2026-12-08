/* Client-side source selection. Raw comments are sent only after explicit approval. */
(() => {
'use strict';

const words = {
 substitution:['มาแทน','ทำแทน','ส่งแทน','แทนเพื่อน','แทนคน','แทนที่','สลับ','เปลี่ยนคน','ขอแทน'],
 correction:['แก้ไข','แก้ชื่อ','ชื่อผิด','รหัสผิด','เปลี่ยนชื่อ','ขอแก้','แก้ข้อมูล','เปลี่ยนประเภท'],
 missing:['ตกหล่น','รายชื่อหาย','ไม่มีชื่อ','ชื่อไม่ขึ้น','ไม่ได้ลงชื่อ','ไม่พบชื่อ'],
 score:['คะแนน','แต้ม','ขอเพิ่ม','ได้เพิ่ม','เปลี่ยนประเภท'],
 all:[]
};
const MAX_THREADS=8, MAX_CHARS=8500, MAX_BATCHES=64;
const profiles=[
 {comments:25,rows:35,chars:1500},
 {comments:25,rows:35,chars:500},
 {comments:20,rows:30,chars:350},
 {comments:15,rows:25,chars:300},
 {comments:10,rows:20,chars:200},
 {comments:6,rows:15,chars:180}
];
const normalize=x=>String(x??'').trim();
const values=x=>x&&typeof x==='object'?Object.values(x).filter(v=>v&&typeof v==='object'&&!Array.isArray(v)):[];
// Evidence recommendation is deliberately separate from permission to send.
function evidenceIntent(message){
 const q=String(message||'').trim();
 if(/(?:ไม่ต้อง|อย่า|ห้าม)(?:อ่าน|วิเคราะห์|ส่ง|ดู)|ไม่อ่านต้นฉบับ|ไม่ส่งข้อมูล/.test(q))return null;
 if(/ซ่อน/.test(q)&&/(?:ทำไม|สาเหตุ|เหตุผล|เพราะอะไร|เกิดจากอะไร|ต้นฉบับ|ข้อมูลดิบ)/.test(q)&&!/(?:ยกเลิกซ่อน|ไม่ถูกซ่อน|เปรียบเทียบ|ลบ|แก้ไข)/.test(q))
  return {topic:'all',scope:'file',hiddenOnly:true};
 // Content-quality audits require original text, not only counts.
 const review=/(?:วิเคราะห์|ตรวจสอบ|ประเมิน|ตรวจทาน|หาข้อผิดพลาด|จุดที่ควรปรับปรุง|ควรปรับปรุง|มีอะไรผิดปกติ)/.test(q);
 const dataset=/(?:ใบงาน|ข้อมูล|รายชื่อ|คอมเมนต์|ข้อความ|สายสนทนา|รายการ)/.test(q);
 const content=/(?:ปรับปรุง|ข้อผิดพลาด|ผิดปกติ|ความถูกต้อง|ความสอดคล้อง|ความหมาย|คุณภาพ|สาเหตุ|เหตุผล|ทำไม|เพราะอะไร|ปัญหา|ข้อบกพร่อง|เนื้อหา)/.test(q);
 if(review&&dataset&&content&&!/(?:เว็บไซต์|หน้าเว็บ|ระบบ AI|โมเดล|โค้ด|จำนวนอย่างเดียว|สรุปเท่านั้น|เฉพาะสถิติ|ไม่ต้องอ่าน|ไม่ต้องใช้ต้นฉบับ)/.test(q))
  return {topic:'all',scope:'file'};
 return null;
}
function intent(m){
 if(/^(ไม่ต้อง|อย่า|ห้าม)/.test(m))return null;
 const evidence=evidenceIntent(m);
 if(evidence)return evidence;
 if(/(?:ใครมาแทนใคร|ใครทำแทนใคร|ใครส่งแทนใคร|วิเคราะห์.*(?:มาแทน|ทำแทน|ส่งแทน))/.test(m))return {topic:'substitution',scope:'file'};
 if(/(?:วิเคราะห์|ตรวจ|เทียบ|อ่าน|ดู).*(?:ต้นฉบับ|ข้อมูลดิบ|ข้อความจริง|คอมเมนต์จริง|สายสนทนาจริง)/.test(m)){
  const topic=/แทน/.test(m)?'substitution':/ตกหล่น|ชื่อหาย/.test(m)?'missing':/แก้|ชื่อผิด|รหัสผิด/.test(m)?'correction':/คะแนน|แต้ม/.test(m)?'score':'all';
  return {topic,scope:/ทั้งไฟล์|ทั้งหมด|ทั้งห้อง/.test(m)?'file':'view'};
 }
 return null;
}
function makeEntry(t,ref,profile){
 let partial=t.comments.length>profile.comments||t.rows.length>profile.rows||t.unmatched.length>30;
 const cut=(value,max)=>{
  const text=normalize(value);
  if(text.length>max)partial=true;
  return text.slice(0,max);
 };
 const sourceComments=t.comments.slice(0,profile.comments);
 const commentRefs=new Map();
 const comments=sourceComments.map((cm,i)=>{
  const id=normalize(cm.id);
  if(id&&!commentRefs.has(id))commentRefs.set(id,ref+'C'+(i+1));
  return {ref:ref+'C'+(i+1),text:cut(cm.text,profile.chars),reply:!!cm.isReply,author:cut(cm.author,120)};
 });
 const rows=t.rows.slice(0,profile.rows).map(row=>({
  source_ref:commentRefs.get(normalize(row.commentId))||null,
  student_id:cut(row['รหัสนักศึกษา'],40),
  name:cut(row['ชื่อ'],100),surname:cut(row['นามสกุล'],100),
  category:cut(row['ประเภทงาน'],60),sequence:cut(row['ลำดับที่'],30),
  team:cut(row['ทีม'],30),hidden:!!row.isFaded,duplicate:!!row.isDuplicateInstance
 }));
 const entry={ref,comments,rows,total_comments:t.comments.length,total_rows:t.rows.length,unmatched_id_candidates:t.unmatched.slice(0,30)};
 return {entry,length:JSON.stringify(entry).length,partial};
}
function compactEntry(t,ref){
 for(const profile of profiles){
  const result=makeEntry(t,ref,profile);
  if(result.length<=MAX_CHARS)return result;
 }
 return null; // Never silently discard oversized evidence.
}
function collect(c,request,message){
 if(!c.room||typeof rawThreadsData==='undefined'||!rawThreadsData)return null;
 const selected=c.combined?Object.keys(rawThreadsData):[c.file];
 const view=window.WUAIData?.evidenceViewRows?.();
 const viewRows=Array.isArray(view)?view:null;
 const currentThread=typeof activeThread!=='undefined'?activeThread:null;
 const scope=request.scope==='view'?'view':'file';
 const topic=Object.hasOwn(words,request.topic)?request.topic:'all';
 const terms=words[topic];
 const query=typeof request.query==='string'?request.query.trim().slice(0,100):'';
 if(scope==='view'&&!viewRows&&(!currentThread||c.combined))return {error:'ยังไม่มีผลตารางที่ยืนยันได้ กรุณาเปิดหรือกรองตารางก่อน'};
 const candidates=[];
 let scanned=0;
 for(const file of selected){
  const rows=(typeof allFilesData!=='undefined'&&Array.isArray(allFilesData[file]))?allFilesData[file].filter(Boolean):[];
  const matchingView=scope==='view'&&viewRows?viewRows.flatMap(r=>r._mergedSources||[r]).filter(r=>r.fileName===file):[];
  const viewIds=new Set(matchingView.map(r=>normalize(r.commentId)).filter(Boolean));
  const viewThreads=new Set(matchingView.map(r=>normalize(r['สายสนทนา'])).filter(Boolean));
  const rowByThread=new Map(),rowById=new Map();
  for(const row of rows){
   const thread=normalize(row['สายสนทนา']),id=normalize(row.commentId);
   if(!rowByThread.has(thread))rowByThread.set(thread,[]);
   rowByThread.get(thread).push(row);
   if(id){if(!rowById.has(id))rowById.set(id,[]);rowById.get(id).push(row)}
  }
  for(const [thread,raw] of Object.entries(rawThreadsData[file]||{})){
   const comments=values(raw);
   if(!comments.length)continue;
   if(scope==='view'&&!viewThreads.has(thread)&&!comments.some(r=>viewIds.has(normalize(r.id)))&&!(!viewRows&&!c.combined&&normalize(currentThread)===thread))continue;
   scanned++;
   const text=comments.map(r=>normalize(r.text)).join('\n');
   if(query&&!text.toLowerCase().includes(query.toLowerCase()))continue;
   let hits=terms.filter(word=>text.includes(word)).length;
   const mapped=new Set(rowByThread.get(thread)||[]);
   for(const cm of comments)for(const row of rowById.get(normalize(cm.id))||[])mapped.add(row);
   if(request.hiddenOnly===true&&![...mapped].some(row=>row.isFaded))continue;
   const rawIds=new Set(text.match(/(?<!\d)\d{8}(?!\d)/g)||[]);
   const rowIds=new Set([...mapped].map(row=>normalize(row['รหัสนักศึกษา'])));
   const unmatched=[...rawIds].filter(id=>!rowIds.has(id));
   if(topic==='missing'&&unmatched.length)hits+=2;
   if(terms.length&&!hits)continue;
   candidates.push({file,thread,comments,rows:[...mapped],hits,unmatched});
  }
 }
 candidates.sort((a,b)=>b.hits-a.hits);

 const batches=[];
 let current={threads:[],refs:new Map(),chars:0,partial:false};
 let selectedCount=0,skippedCount=0,truncatedCount=0;
 const flush=()=>{
  if(current.threads.length){
   batches.push(current);
   current={threads:[],refs:new Map(),chars:0,partial:false};
  }
 };
 for(const thread of candidates){
  let ref='E'+(current.threads.length+1);
  let found=compactEntry(thread,ref);
  if(current.threads.length&&(current.threads.length>=MAX_THREADS||!found||current.chars+found.length>MAX_CHARS)){
   flush();
   ref='E1';
   found=compactEntry(thread,ref);
  }
  if(!found||batches.length>=MAX_BATCHES){
   skippedCount++;
   continue;
  }
  current.threads.push(found.entry);
  current.refs.set(ref,{file:thread.file,thread:thread.thread});
  current.chars+=found.length;
  current.partial ||=found.partial;
  selectedCount++;
  if(found.partial)truncatedCount++;
 }
 flush();

 const partial=skippedCount>0||truncatedCount>0;
 return {
  batches:batches.map(batch=>({
   payload:{
    question:message.slice(0,4000),topic,scope,
    scanned_threads:scanned,candidate_threads:candidates.length,
    partial:partial||batches.length>1,
    threads:batch.threads
   },
   refs:batch.refs,
   truncated:batch.partial
  })),
  summary:{
   scanned_threads:scanned,candidate_threads:candidates.length,
   selected_threads:selectedCount,skipped_threads:skippedCount,
   truncated_threads:truncatedCount,partial
  }
 };
}

// Explicit consent: by default use stable aliases instead of student IDs/names.
// The source is still kept in this browser for evidence links; masking affects only
// the outbound request to Gemini.
function maskBatch(prepared,batchIndex){
 const batch=prepared?.batches?.[batchIndex];
 if(!batch)throw Error('Evidence batch not found');
 const payload=JSON.parse(JSON.stringify(batch.payload));
 payload.allow_identifiers=false;

 const ids=new Map(),people=new Map(),nameMap=new Map();
 const all=prepared.batches.flatMap(b=>b.payload.threads);
 for(const thread of all){
  for(const row of thread.rows){
   const id=normalize(row.student_id);
   if(id&&!ids.has(id))ids.set(id,'[รหัส '+(ids.size+1)+']');
   const full=[normalize(row.name),normalize(row.surname)].filter(Boolean).join(' ');
   const personKey=id||full;
   if(personKey&&!people.has(personKey))people.set(personKey,'[บุคคล '+(people.size+1)+']');
   const alias=people.get(personKey)||'[บุคคลไม่ระบุ]';
   for(const value of [full,normalize(row.name),normalize(row.surname)]){
    if(value.length>=2){
     if(!nameMap.has(value))nameMap.set(value,alias);
     else if(nameMap.get(value)!==alias)nameMap.set(value,'[บุคคลไม่ระบุ]');
    }
   }
  }
 }
 // Register all numeric identifiers before masking any batch; aliases remain stable.
 for(const thread of all){
  for(const comment of thread.comments){
   for(const token of normalize(comment.text).match(/(?<!\d)\d{7,16}(?!\d)/g)||[]){
    if(!ids.has(token))ids.set(token,'[รหัส '+(ids.size+1)+']');
   }
  }
 }
 const nameTerms=[...nameMap.entries()].sort((a,b)=>b[0].length-a[0].length);
 const hide=(value)=>{
  let output=normalize(value);
  // Redact names known to the parser, including in the original comment text.
  for(const [name,alias] of nameTerms){
   if(output.includes(name))output=output.split(name).join(alias);
  }
  output=output.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[อีเมลปกปิด]');
  output=output.replace(/(?<!\d)\d{7,16}(?!\d)/g,token=>{
   if(!ids.has(token))ids.set(token,'[รหัส '+(ids.size+1)+']');
   return ids.get(token);
  });
  return output;
 };
 payload.question=hide(payload.question);
 for(const thread of payload.threads){
  for(const comment of thread.comments){
   comment.text=hide(comment.text);
   comment.author='[ผู้เขียนปกปิด]';
  }
  for(const row of thread.rows){
   const original=normalize(row.student_id);
   const full=[normalize(row.name),normalize(row.surname)].filter(Boolean).join(' ');
   const alias=people.get(original||full)||'[บุคคลไม่ระบุ]';
   row.student_id=original?(ids.get(original)||'[รหัสปกปิด]'):'';
   row.name=full||row.name?alias:'';
   row.surname='';
  }
  // This schema only accepts real 8-digit candidates. Do not send them in masked mode.
  thread.unmatched_id_candidates=[];
 }
 const aliases=new Map();
 for(const [id,alias] of ids)if(/^\d{8}$/.test(id))aliases.set(alias,id);
 for(const [id,alias] of people)if(/^\d{8}$/.test(id))aliases.set(alias,id);
 return {payload,aliases};
}
function payloadForApproval(prepared,batchIndex,allowIdentifiers=false){
 if(allowIdentifiers){
  const batch=prepared?.batches?.[batchIndex];
  if(!batch)throw Error('Evidence batch not found');
  return {...JSON.parse(JSON.stringify(batch.payload)),allow_identifiers:true,approved:true};
 }
 return {...maskBatch(prepared,batchIndex).payload,approved:true};
}
// Display-only identity mapping. Never include aliases or real IDs in API payloads.
function displayAliases(prepared,batchIndex){
 const {payload,aliases}=maskBatch(prepared,batchIndex);
 const byRef=new Map();
 for(const thread of payload.threads){
  const text=JSON.stringify(thread);
  const found={};
  for(const [alias,id] of aliases)if(text.includes(alias))found[alias]=id;
  byRef.set(thread.ref,found);
 }
 return byRef;
}
window.WUAIRaw={evidenceIntent,intent,collect,payloadForApproval,displayAliases};

})();