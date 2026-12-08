/* Shared Smart Search: manual search, AI actions and Excel export. Runs locally. */
(() => {
'use strict';
const fieldNames={team:'ทีม',seq:'ลำดับที่',score:'คะแนน',likes:'ยอดไลก์',thread:'สายสนทนา'};
const textNames={ชื่อ:'ชื่อ',นามสกุล:'นามสกุล',รหัส:'รหัสนักศึกษา',ข้อความ:'คอมเมนต์เต็มต้นฉบับ',ไฟล์:'fileName',ประเภท:'ประเภทงาน'};
const str=v=>String(v??'').trim().toLowerCase();
const quote=v=>'"'+v.replace(/["\\]/g,' ')+'"';
function scoreValue(row){
 if(row._mergedScoreMap)return Object.values(row._mergedScoreMap).reduce((sum,v)=>sum+Number(v),0);
 if(typeof calculateItemScore==='function')return calculateItemScore(row);
 return row['คะแนน']; // standalone test fixture / legacy fallback
}
function fieldValue(row,field){
 if(field==='score')return scoreValue(row);
 if(field==='likes')return row['ยอดไลก์']??row['ไลก์'];
 return row[fieldNames[field]];
}
function compile(query,phase='all'){
 let left=str(query);
 const checks=[];
 // Local-only set filters, used when a user asks to open several cited records.
 left=left.replace(/(?:รหัสชุด|สายชุด):([0-9,]+)/g,(token,values)=>{
  if(phase!=='totals'){
   const field=token.startsWith('รหัสชุด:')?'รหัสนักศึกษา':'สายสนทนา';
   const allowed=new Set(values.split(',').filter(Boolean));
   checks.push(row=>allowed.has(str(row[field])));
  }
  return ' ';
 });
 left=left.replace(/(?:แถวใช้งานจริง)(?=\s|$)/g,()=>{
  if(phase!=='totals')checks.push(row=>!row.isFaded&&!row.isDuplicateInstance&&!row._ignoreSameThreadSub);
  return ' ';
 });
 // Quoted or unquoted field-scoped text; removed before numeric parsing.
 left=left.replace(/(นามสกุล|ชื่อ|รหัส|ข้อความ|ไฟล์|ประเภท):(?:"([^"]+)"|([^\s"]+))/g,(_,field,q,u)=>{
  const value=str(q??u);if(phase!=='totals')checks.push(row=>field==='รหัส'?str(row[textNames[field]])===value:str(row[textNames[field]]).includes(value));return ' ';
 });
 const patterns=[
  [/(?:ท[ีิึ][มน](?:ที่)?|กลุ[่]?[มน](?:ที่)?|team|group)\s*(>=|<=|>|<|=)?\s*(\d+)/gi,'team'],
  [/(?:ล[ำา]ดับ(?:ที่)?|seq(?:uence)?)\s*(>=|<=|>|<|=)?\s*(\d+)/gi,'seq'],
  [/(?:คะแนน|แต้ม|score)\s*(>=|<=|>|<|=)?\s*(\d+(?:\.\d+)?)/gi,'score'],
  [/(?:ไล[ก-ฮ][์]?|like[s]?)\s*(>=|<=|>|<|=)?\s*(\d+)/gi,'likes'],
  [/(?:สาย(?:ที่)?|thread)\s*(>=|<=|>|<|=)?\s*(\d+)/gi,'thread']
 ];
 for(const [regex,field] of patterns){
  left=left.replace(regex,(_,op,value)=>{
   const totalField=field==='score'||field==='likes';
   if((phase==='source'&&totalField)||(phase==='totals'&&!totalField))return ' ';
   checks.push(row=>{
    const raw=str(fieldValue(row,field));
    if(!raw||!Number.isFinite(Number(raw)))return false;
    const a=Number(raw), b=Number(value);
    if(!op||op==='=')return totalField?a===b:raw===value;
    return op==='>'?a>b:op==='<'?a<b:op==='>='?a>=b:a<=b;
   });return ' ';
  });
 }
 const free=phase==='totals'?[]:left.trim().split(/\s+/).filter(Boolean);
 return row=>{
  if(!row||!checks.every(check=>check(row)))return false;
  if(!free.length)return true;
  const text=['รหัสนักศึกษา','ชื่อ','นามสกุล','ประเภทงาน','สถานะ','สายสนทนา','คอมเมนต์เต็มต้นฉบับ','ทีม','ลำดับที่','fileName'].map(k=>row[k]??'').concat([phase==='all'?scoreValue(row)??'':'',phase==='all'?fieldValue(row,'likes')??'':'',String(row['ชื่อ']??'')+' '+String(row['นามสกุล']??''),String(row['ชื่อ']??'')+String(row['นามสกุล']??'')]).join(' ').toLowerCase();
  return free.every(term=>text.includes(term));
 };
}
// Conservative explicit private searches. No network or model call.
function localIntent(message){
 const m=String(message).trim();
 if(!m||m.length>500||/^(?:ไม่ต้อง|ห้าม|อย่า)/.test(m))return null;
 const explicit=m.match(/^(?:ค้นหา|search)\s*[:：]\s*(.+)$/i);
 if(explicit)return explicit[1];
 const patterns=[
  [/^(?:ช่วย\s*)?(?:ค้นหา|หา|ขอดู|แสดง)\s*(?:นักศึกษา|คน|รายชื่อ)?\s*(?:ที่มี)?(?:ชื่อจริง|ชื่อ)\s*[:：]?\s*(.+)$/,'ชื่อ'],
  [/^(?:ช่วย\s*)?(?:ค้นหา|หา|ขอดู|แสดง)\s*(?:นักศึกษา|คน|รายชื่อ)?\s*(?:ที่มี)?นามสกุล\s*[:：]?\s*(.+)$/,'นามสกุล'],
  [/^(?:ช่วย\s*)?(?:ค้นหา|หา|ขอดู|แสดง)\s*(?:นักศึกษา|คน|รายชื่อ)?\s*(?:ที่มี)?รหัส(?:นักศึกษา)?\s*[:：]?\s*(\d{7,12})\s*(?:ให้หน่อย|หน่อย|ครับ|ค่ะ)?$/,'รหัส'],
  [/^(?:ช่วย\s*)?(?:ค้นหา|หา|ขอดู|แสดง)\s*(?:นักศึกษา|คน|รายชื่อ)?\s*(?:ที่)?(?:พิมพ์ว่า|คอมเมนต์ว่า|มีข้อความว่า|ข้อความ|คอมเมนต์)\s*[:：]?\s*(.+)$/,'ข้อความ'],
  [/^(?:ช่วย\s*)?(?:ค้นหา|หา|ขอดู|แสดง)(?:ข้อมูลใน)?ไฟล์(?:ชื่อ)?\s*[:：]?\s*(.+)$/,'ไฟล์']
 ];
 for(const [re,field] of patterns){
  const hit=m.match(re);if(!hit)continue;
  const value=hit[1].replace(/\s*(?:ให้หน่อย|หน่อย|ครับ|ค่ะ)$/,'').trim().replace(/^["“]|["”]$/g,'');
  // Do not treat analytical or ambiguous requests as literal searches.
  if(!value||/^(?:อะไร|ไหน|ที่|ไม่ครบ|ซ้ำ|หาย|ทั้งหมด|ถูกซ่อน)/.test(value))return null;
  const numericSuffix=value.match(/^(.*?)\s*(?:ที่อยู่ใน|ที่อยู่|ใน|ที่ได้|ที่มี)\s*((?:ทีม|ลำดับ|คะแนน|ไลก์|สาย)(?:ที่)?\s*\d+)$/);
  if(numericSuffix&&numericSuffix[1].trim())return field+':'+quote(numericSuffix[1].trim())+' '+numericSuffix[2];
  return field+':'+quote(value);
 }
 // Raw student ID only with an explicit search verb.
 const id=m.match(/^(?:ช่วย\s*)?(?:ค้นหา|หา|ขอดู)\s*(\d{7,12})\s*(?:ให้หน่อย|หน่อย|ครับ|ค่ะ)?$/);
 if(id)return 'รหัส:'+quote(id[1]);
 return null;
}
window.WUSearch={compile,localIntent};
})();