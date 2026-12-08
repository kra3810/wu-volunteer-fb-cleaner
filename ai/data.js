/* Read-only aggregate snapshot; no names, student IDs, room codes or raw comments. */
(() => {
'use strict';
const filled=v=>typeof v==='string'?v.trim().length>0:v!==null&&v!==undefined&&String(v).trim()!=='';
const positive=v=>{const n=parseInt(v,10);return Number.isSafeInteger(n)&&n>0&&n<=1000000?n:null};
function coverage(all,complete){
 let max=0;for(const n of all)if(n>max)max=n;
 const missing=[];
 // bounded output, exact count without iterating through huge gaps
 for(let n=1;n<=max&&missing.length<30;n++)if(!complete.has(n))missing.push(n);
 return {highest:max,present:all.size,missing:max-complete.size,examples:missing};
}
function summarize(rows){
 const unique=new Set(), teams=new Set(), completeTeams=new Set(), seqs=new Set(), completeSeqs=new Set();
 let total=0,duplicates=0,incomplete=0,hidden=0,active=0,activeIncomplete=0,valid=0;
 const activeIds=new Set();
 for(const r of rows){
  if(!r||typeof r!=='object'||r._ignoreSameThreadSub)continue;
  total++;
  if(r.isFaded)hidden++;
  if(r.isIdValid)valid++;
  if(r.isDuplicateInstance){duplicates++;continue}
  const id=String(r['รหัสนักศึกษา']??'').trim();
  if(id)unique.add(id);
  const ok=['รหัสนักศึกษา','ชื่อ','นามสกุล','ประเภทงาน'].every(k=>filled(r[k]))&&r['ประเภทงาน']!=='ไม่ได้ระบุ';
  if(!ok)incomplete++;
  if(!r.isFaded){active++;if(!ok)activeIncomplete++;if(id&&r.isIdValid)activeIds.add(id);}
  const t=positive(r['ทีม']),q=positive(typeof getItemSeq==='function'?getItemSeq(r):r['ลำดับที่']);
  if(t!==null){teams.add(t);if(ok)completeTeams.add(t)}
  if(q!==null){seqs.add(q);if(ok)completeSeqs.add(q)}
 }
 return {total,duplicates,incomplete,hidden,unique_students:unique.size,active,active_incomplete:activeIncomplete,valid,active_students:activeIds.size,teams:coverage(teams,completeTeams),sequences:coverage(seqs,completeSeqs)};
}
const knownCategories=new Set(['ภาวะผู้นำ','ใจอาสา','ชั่วโมงทุน','กตัญญู','วินัย','แก้คะแนนรู้วินัย','แก้ความประพฤติ','รักชาติ','ไม่ได้ระบุ']);
function incompleteRow(r){
 return typeof isAIIncompleteRow==='function'?isAIIncompleteRow(r):!r.isDuplicateInstance&&(!['รหัสนักศึกษา','ชื่อ','นามสกุล','ประเภทงาน'].every(k=>filled(r[k]))||r['ประเภทงาน']==='ไม่ได้ระบุ');
}
function describe(rows){
 const data=rows.filter(r=>r&&typeof r==='object'&&!r._ignoreSameThreadSub);
 const summary=summarize(data);
 const validIds=new Set(), categories={}, missing={id:0,name:0,surname:0,category:0};
 let replies=0;
 for(const r of data){
  const id=String(r['รหัสนักศึกษา']??'').trim();
  if(id&&r.isIdValid)validIds.add(id);
  const category=knownCategories.has(r['ประเภทงาน'])?r['ประเภทงาน']:'อื่นๆ';
  categories[category]=(categories[category]||0)+1;
  if(!filled(r['รหัสนักศึกษา']))missing.id++;
  if(!filled(r['ชื่อ']))missing.name++;
  if(!filled(r['นามสกุล']))missing.surname++;
  if(!filled(r['ประเภทงาน'])||r['ประเภทงาน']==='ไม่ได้ระบุ')missing.category++;
  if(r['สถานะ']==='เม้นย่อย')replies++;
 }
 return {rows:summary.total,active:summary.active,hidden:summary.hidden,duplicates:summary.duplicates,incomplete:summary.incomplete,valid_ids:validIds.size,active_students:summary.active_students,replies,categories,missing};
}
function contextSignature(){
 return JSON.stringify([typeof currentRoomId!=='undefined'?currentRoomId:null,typeof currentMode!=='undefined'?currentMode:null,typeof workMode!=='undefined'?workMode:null,document.getElementById('fileSelectDropdown')?.value||'',typeof activeCategoryFilters!=='undefined'?activeCategoryFilters:[],document.getElementById('searchInput')?.value||'',typeof activeThread!=='undefined'?activeThread:null,typeof isStudentIdDrilldown!=='undefined'?isStudentIdDrilldown:false]);
}
let rendered=null;
function captureView(rows){
 try{
  rendered={signature:contextSignature(),summary:describe(rows),rows,filtered:!!((typeof activeCategoryFilters!=='undefined'&&activeCategoryFilters.length)||document.getElementById('searchInput')?.value||(typeof activeThread!=='undefined'&&activeThread!==null)||(typeof isStudentIdDrilldown!=='undefined'&&isStudentIdDrilldown))};
 }catch(_){rendered=null}
}
function currentView(){
 try{return rendered&&rendered.signature===contextSignature()?{...rendered.summary,filtered:rendered.filtered}:null}catch(_){return null}
}
const observationKeys=['substitutes','missings','withoutImage','multiCategories'];
let observations=null;
function baseSignature(){
 return JSON.stringify([typeof currentRoomId!=='undefined'?currentRoomId:null,typeof currentMode!=='undefined'?currentMode:null,document.getElementById('fileSelectDropdown')?.value||'']);
}
function captureObservations(groups){
 try{observations={signature:baseSignature(),groups:Object.fromEntries(observationKeys.map(k=>[k,Array.isArray(groups[k])?groups[k].slice():[]]))}}catch(_){observations=null}
}
function currentObservations(){
 try{
  if(!observations||observations.signature!==baseSignature())return null;
  return Object.fromEntries(observationKeys.map(k=>[k,observations.groups[k].length]));
 }catch(_){return null}
}
function openObservations(kind){
 if(!observationKeys.includes(kind)||!currentObservations())return null;
 const bar=document.getElementById('substitutionStatsBar'),details=bar?.querySelector('details');
 const count=observations.groups[kind].length;
 const target=document.getElementById('wu-ai-evidence-'+kind);
 if(count&&details&&target){details.open=true;target.scrollIntoView({behavior:'smooth',block:'center'})}
 return {count,opened:!!(count&&details&&target&&details.open)};
}
// Same eligibility as the existing sequence diagnostic, scoped per source file.
function sequenceNumber(r){
 if(!r||r._ignoreSameThreadSub||r.isDuplicateInstance||(typeof isSequenceModeHidden==='function'&&isSequenceModeHidden(r)))return null;
 return positive(typeof getItemSeq==='function'?getItemSeq(r):r['ลำดับที่']);
}
function duplicateSequenceRows(rows){
 const files=new Map(), matches=new Set();
 for(const r of rows){
  const n=sequenceNumber(r);if(n===null)continue;
  const file=r.fileName||'';
  if(!files.has(file))files.set(file,new Map());
  const groups=files.get(file);
  if(!groups.has(n))groups.set(n,[]);
  groups.get(n).push(r);
 }
 for(const groups of files.values())for(const group of groups.values())if(group.length>1)for(const row of group)matches.add(row);
 return matches;
}
function audit(rows){
 const counts=new Map(), allSeq=new Set(), completeSeq=new Set(), allTeams=new Set(), completeTeams=new Set();
 let invalid=0, activeMissing=0, activeUnnumbered=0;
 for(const r of rows){
  if(r.isDuplicateInstance)continue;
  const seq=sequenceNumber(r),team=positive(r['ทีม']),complete=!incompleteRow(r);
  if(seq!==null){allSeq.add(seq);counts.set(seq,(counts.get(seq)||0)+1);if(complete)completeSeq.add(seq)}
  if(team!==null){allTeams.add(team);if(complete)completeTeams.add(team)}
  if(!r.isFaded){if(!r.isIdValid)invalid++;if(!complete)activeMissing++;if(seq===null)activeUnnumbered++}
 }
 const dup=[...counts].filter(([,n])=>n>1).map(([n])=>n).sort((a,b)=>a-b);
 return {teams:coverage(allTeams,completeTeams),sequences:coverage(allSeq,completeSeq),duplicate_sequence_count:dup.length,duplicate_sequence_examples:dup.slice(0,30),active_invalid_ids:invalid,active_incomplete:activeMissing,active_without_sequence:activeUnnumbered};
}
function features(rows,refs){
 if(!rows||rows.length>10000)return null;
 return rows.filter(r=>r&&typeof r==='object'&&!r._ignoreSameThreadSub).map(r=>{
  const id=String(r['รหัสนักศึกษา']??'').trim(),valid=!!r.isIdValid&&!!id;
  if(valid&&!refs.has(id))refs.set(id,refs.size+1);
  const hidden=!!r.isFaded,duplicate=!!r.isDuplicateInstance;
  return {student_ref:valid?refs.get(id):null,hidden,duplicate,incomplete:incompleteRow(r),active:!hidden&&!duplicate,reply:r['สถานะ']==='เม้นย่อย',valid,
   missing_id:!filled(r['รหัสนักศึกษา']),missing_name:!filled(r['ชื่อ']),missing_surname:!filled(r['นามสกุล']),missing_category:!filled(r['ประเภทงาน'])||r['ประเภทงาน']==='ไม่ได้ระบุ',
   category:knownCategories.has(r['ประเภทงาน'])?r['ประเภทงาน']:'อื่นๆ',team:positive(r['ทีม']),sequence:positive(typeof getItemSeq==='function'?getItemSeq(r):r['ลำดับที่'])};
 });
}
function snapshot(c){
 if(!c.room||typeof allFilesData==='undefined'||!allFilesData||typeof allFilesData!=='object')return null;
 const files=Object.entries(allFilesData).filter(([,rows])=>Array.isArray(rows));
 const selected=c.combined?files:files.filter(([name])=>name===c.file);
 if(!selected.length)return null;
 const rows=selected.flatMap(([,r])=>r).filter(r=>r&&typeof r==='object'&&!r._ignoreSameThreadSub);
 const refs=new Map(), view=currentView();
 const groups={all:describe(rows),hidden:describe(rows.filter(r=>r.isFaded)),duplicate:describe(rows.filter(r=>r.isDuplicateInstance)),incomplete:describe(rows.filter(incompleteRow)),active:describe(rows.filter(r=>!r.isFaded&&!r.isDuplicateInstance))};
 return {scope:c.combined?'all_files':'selected_file',mode:c.mode==='review'?'review':'sequence',file_count:selected.length,
 files:selected.slice(0,100).map(([,r])=>summarize(r)),truncated:selected.length>100,groups,view,observations:currentObservations(),audit:selected.slice(0,100).map(([,r])=>audit(r.filter(x=>x&&!x._ignoreSameThreadSub))),features:features(rows,refs),view_features:features(view?rendered.rows:null,refs)};
}
function evidenceViewRows(){return currentView()?rendered.rows.slice():null}
window.WUAIData={evidenceViewRows,snapshot,summarize,describe,captureView,currentView,captureObservations,currentObservations,openObservations,audit,duplicateSequenceRows};
})();
