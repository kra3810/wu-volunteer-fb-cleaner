/* Short-lived WU AI chat continuity within this browser tab.
 * No raw evidence, student IDs, identified messages or untrusted rich objects
 * are persisted. This is not a database or a long-term account history.
 */
(() => {
'use strict';
const STORAGE_KEY='wu-ai-chat-session-v1';
const EXPIRES_MS=12*60*60*1000; // Also cleared when the browser tab ends.
const MAX_CONTEXTS=10, MAX_MESSAGES=30, MAX_TEXT=1800, MAX_BYTES=64000;

function storage(){
 try{return window.sessionStorage||null}catch(_){return null}
}
function sensitive(text){
 return /(?:[0-9]{7,16}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{3,4})|(?:นาย|นางสาว|นาง|คุณ)\s*[ก-๙]{2,}|รหัสนักศึกษา|รายชื่อ|นามสกุล|ชื่อ|คอมเมนต์|เมนต์|เม้น|ข้อมูลดิบ|ต้นฉบับ|ส่งแทน|ทำแทน|มาแทน)/iu.test(text);
}
function safeMessage(msg){
 if(!msg||typeof msg!=='object'||!['user','assistant'].includes(msg.role)
    ||msg.privateSearch||msg.transient||msg.failed||msg.rawPreview||msg.rawReport
    ||msg.rawState||msg.rawResults||msg.evidence||msg.viewResult||msg.action)
    return null;
 if(typeof msg.text!=='string')return null;
 const text=msg.text.trim();
 if(!text||sensitive(text))return null;
 return {role:msg.role,text:text.slice(0,MAX_TEXT)};
}
function safeTranscript(messages){
 // Save completed, safe user/assistant pairs only. Never restore pending
 // requests or orphaned answers after a private/raw-data interaction.
 const intro=messages[0]?.role==='assistant'?safeMessage(messages[0]):null;
 const pairs=[];
 let pending=null;
 for(let i=intro?1:0;i<messages.length;i++){
  const message=messages[i];
  if(message?.role==='user'){
   pending=safeMessage(message);
  }else if(message?.role==='assistant'){
   const answer=safeMessage(message);
   if(pending&&answer)pairs.push(pending,answer);
   pending=null;
  }
 }
 return [...(intro?[intro]:[]),...pairs.slice(-(MAX_MESSAGES-2))];
}
function read(){
 const store=storage();
 if(!store)return [];
 try{
  const payload=JSON.parse(store.getItem(STORAGE_KEY)||'null');
  if(!payload||payload.version!==1||!Array.isArray(payload.contexts))return [];
  const now=Date.now();
  return payload.contexts.filter(item=>item&&typeof item.key==='string'
   &&item.key.length<=500&&Number.isFinite(item.at)&&now-item.at>=0
   &&now-item.at<EXPIRES_MS&&Array.isArray(item.messages))
   .slice(-MAX_CONTEXTS).map(item=>({
    key:item.key,at:item.at,
    messages:item.messages.map(safeMessage).filter(Boolean).slice(-MAX_MESSAGES)
   })).filter(item=>item.messages.length>0);
 }catch(_){return []}
}
function write(contexts){
 const store=storage();
 if(!store)return;
 const payload={version:1,contexts:contexts.slice(-MAX_CONTEXTS)};
 try{
  // Size-bounded: evict oldest context first and never block chat on quota issues.
  let serialized=JSON.stringify(payload);
  while(serialized.length>MAX_BYTES&&payload.contexts.length>1){
   payload.contexts.shift();
   serialized=JSON.stringify(payload);
  }
  if(serialized.length<=MAX_BYTES)store.setItem(STORAGE_KEY,serialized);
 }catch(_){}
}
function load(key){
 if(typeof key!=='string')return null;
 return read().find(item=>item.key===key)?.messages||null;
}
function save(key,messages){
 if(typeof key!=='string'||key.length>500||!Array.isArray(messages))return;
 const existing=read().filter(item=>item.key!==key);
 const safe=safeTranscript(messages);
 if(safe.length>1)existing.push({key,at:Date.now(),messages:safe});
 write(existing);
}
function clear(key){
 if(typeof key!=='string')return;
 write(read().filter(item=>item.key!==key));
}
window.WUAIHistory={load,save,clear};
})();