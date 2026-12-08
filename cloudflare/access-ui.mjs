import {dbConfigured,verifyDatabase} from './db-access.mjs';
// Standalone access screen: no protected assets or database scripts are loaded.
const COOKIE='__Host-wu_session';
const DAY=86400;
const enc=new TextEncoder();
function escapeHTML(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function safeNext(value,origin){
 try{
  if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||value.includes('\\'))return '/';
  const u=new URL(value,origin);
  if(u.origin!==origin||u.pathname.startsWith('/auth/')||u.pathname.startsWith('/api/'))return '/';
  return u.pathname+u.search;
 }catch{return '/'}
}
export function pinConfigured(env){
 return (env.WU_EDGE_AUTH_MODE==='db_pin'?dbConfigured(env):typeof env.WU_EDGE_PIN==='string'&&/^\d{8}$/.test(env.WU_EDGE_PIN))&&typeof env.WU_EDGE_ACCESS_PASSWORD==='string'&&env.WU_EDGE_ACCESS_PASSWORD.length>=24&&typeof env.WU_LOGIN_LIMITER?.limit==='function';
}
async function signature(env,payload){
 const key=await crypto.subtle.importKey('raw',enc.encode(env.WU_EDGE_ACCESS_PASSWORD+(env.WU_EDGE_AUTH_MODE==='db_pin'?'|wu-db-pin-session-v1|'+(env.WU_SESSION_EPOCH||'1'):'|wu-pin-session-v1|'+env.WU_EDGE_PIN)),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 return new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(payload)));
}
function hex(bytes){return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')}
function equal(a,b){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}
export async function sessionAuthorized(request,env,now=Date.now()){
 if(!pinConfigured(env))return false;
 const cookies=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim());
 const matching=cookies.filter(s=>s.startsWith(COOKIE+'='));
 if(matching.length!==1)return false;
 const token=matching[0].slice(COOKIE.length+1);
 if(!/^\d{10}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(token))return false;
 const [exp,id,sig]=token.split('.'),seconds=Math.floor(now/1000);
 if(Number(exp)<=seconds||Number(exp)>seconds+30*DAY)return false;
 return equal(sig,hex(await signature(env,exp+'.'+id)));
}
export async function sessionCookie(env,remember,now=Date.now()){
 const age=remember?30*DAY:12*3600;
 const payload=Math.floor(now/1000+age)+'.'+hex(crypto.getRandomValues(new Uint8Array(16)));
 return COOKIE+'='+payload+'.'+hex(await signature(env,payload))+'; Path=/; Secure; HttpOnly; SameSite=Lax'+(remember?'; Max-Age='+age:'');
}
const clearCookie=COOKIE+'=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';
const headers={ 'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
function page({next='/',message='',status=200,logout=false,remember=true}={}){
 const html=`<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Facebook Comment Clean &amp; Export</title>
<style>
:root{color-scheme:light;--bg:#e2e8f0;--card:#fff;--text:#334155;--muted:#64748b;--line:#cbd5e1;--field:#f8fafc;--accent:#4f46e5;--tint:#eef2ff;--err:#b91c1c;--errbg:#fef2f2}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#0f172a;--card:#1e293b;--text:#f8fafc;--muted:#94a3b8;--line:#475569;--field:#0f172a;--accent:#818cf8;--tint:#312e81;--err:#fca5a5;--errbg:#450a0a}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;font:16px/1.55 Sarabun,"Noto Sans Thai",system-ui,sans-serif;color:var(--text);background:radial-gradient(ellipse at 50% 10%,var(--tint),transparent 62%),var(--bg)}

/* Inert visual shell: no private records, data client or executable app assets. */
.shell{position:fixed;inset:0;display:flex;background:var(--field);pointer-events:none;user-select:none}
.shell-side{width:260px;flex:none;background:var(--card);border-right:1px solid var(--line);padding:24px 20px}
.shell-brand{display:flex;gap:12px;align-items:center;margin-bottom:32px;color:var(--text);font-weight:700;font-size:17px}
.shell-logo{width:42px;height:42px;border-radius:14px;background:#4f46e5;color:white;display:grid;place-items:center;font-weight:700}
.shell-nav{height:44px;border-radius:12px;background:var(--field);margin:12px 0;padding:12px;font-size:13px;color:var(--muted)}
.shell-content{flex:1;min-width:0;padding:28px}.shell-top{height:58px;background:var(--card);border:1px solid var(--line);border-radius:14px;margin-bottom:24px;display:flex;align-items:center;padding:0 20px;font-weight:700}
.shell-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-bottom:20px}.shell-stat{height:94px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}
.shell-line{height:12px;background:var(--line);border-radius:8px;width:62%;margin:8px 0}.shell-line.short{width:35%}.shell-table{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px}.shell-row{height:46px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:18px}.shell-row .shell-line{width:22%}
@media(max-width:700px){.shell-side{display:none}.shell-content{padding:16px}.shell-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.shell-stat:last-child{display:none}}
.overlay{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:24px;background:rgba(15,23,42,.40);backdrop-filter:blur(4px);overflow:auto}

.card{width:min(100%,390px);border-radius:16px;background:var(--card);padding:26px 26px 24px;box-shadow:0 25px 70px rgba(15,23,42,.24);border:1px solid var(--line);animation:appear .24s ease-out}
@keyframes appear{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
.lock{display:grid;place-items:center;width:58px;height:58px;border-radius:19px;background:var(--tint);color:var(--accent);margin:0 auto 16px}
h1{font-size:23px;margin:0;text-align:center;line-height:1.4}p{margin:8px 0;color:var(--muted);font-size:14px}.sub{text-align:center;margin-bottom:24px}
label.field{display:block;font-size:14px;font-weight:600;margin-bottom:7px}.input{display:flex;align-items:center;position:relative}
input[type=password],input[type=text]{font:inherit;width:100%;min-width:0;background:var(--field);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:13px 55px 13px 14px;letter-spacing:3px;outline:none}
input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--tint)}.reveal{position:absolute;right:6px;background:none;border:0;color:var(--muted);font:inherit;font-size:13px;padding:8px;cursor:pointer}
.hint{margin:9px 0 19px;font-size:13px}.remember{display:flex;align-items:center;gap:9px;font-size:13px;margin:0 0 18px;cursor:pointer}input[type=checkbox]{accent-color:#4f46e5;width:17px;height:17px;margin:0;flex-shrink:0}
.primary{width:100%;border:0;border-radius:12px;padding:13px;font:inherit;font-weight:700;color:white;background:#4f46e5;cursor:pointer;transition:background .15s}.primary:hover{background:#4338ca}.primary:disabled{opacity:.7;cursor:wait}.primary:focus-visible,.reveal:focus-visible,a:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
.error{font-size:13px;padding:10px 12px;background:var(--errbg);color:var(--err);border-radius:10px;margin:0 0 14px}.foot{text-align:center;font-size:12px;margin:17px 0 0;color:var(--muted)}a{color:var(--accent)}@media(prefers-reduced-motion:reduce){.card{animation:none}}
</style></head><body><div class="shell" inert aria-hidden="true"><aside class="shell-side"><div class="shell-brand"><span class="shell-logo">WU</span><span>ระบบคีย์คะแนน</span></div><div class="shell-nav">หน้าหลัก</div><div class="shell-nav">จัดการข้อมูล</div><div class="shell-nav">ตรวจสอบข้อมูล</div><div class="shell-nav">ผู้ช่วย AI</div></aside><div class="shell-content"><div class="shell-top">Facebook Comment Clean &amp; Export</div><div class="shell-stats"><div class="shell-stat"><div class="shell-line"></div><div class="shell-line short"></div></div><div class="shell-stat"><div class="shell-line"></div><div class="shell-line short"></div></div><div class="shell-stat"><div class="shell-line"></div><div class="shell-line short"></div></div></div><div class="shell-table">${Array.from({length:8},()=>'<div class="shell-row"><span class="shell-line"></span><span class="shell-line"></span><span class="shell-line"></span></div>').join('')}</div></div></div><main class="overlay"><section class="card" role="dialog" aria-modal="true" aria-labelledby="title" aria-describedby="login-subtitle"><div class="lock" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg></div>
<h1 id="title">${logout?'ออกจากระบบ':'เข้าสู่ระบบคีย์คะแนน'}</h1><p class="sub" id="login-subtitle">${logout?'ลบการจดจำการเข้าสู่ระบบบนเบราว์เซอร์นี้':'กรอกรหัสผ่านเพื่อเข้าใช้งานเว็บไซต์'}</p>
<div class="error" id="login-error" role="alert" aria-live="polite" ${message?'':'hidden'}>${escapeHTML(message)}</div>
${logout?`<form method="post" action="/auth/logout"><button class="primary">ออกจากระบบ</button></form><p class="foot"><a href="/">กลับหน้าเว็บ</a></p>`:`<form method="post" action="/auth/login" id="login-form"><input type="hidden" name="next" value="${escapeHTML(next)}"><label class="field" for="pin">รหัสผ่าน</label><div class="input"><input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="128" required autofocus aria-describedby="hint" placeholder="••••••••"><button type="button" class="reveal" id="reveal" aria-label="แสดงรหัสผ่าน" aria-pressed="false">แสดง</button></div><p class="hint" id="hint">คำใบ้: รหัสคอมคีย์คะแนน</p><label class="remember"><input type="checkbox" name="remember" value="1" ${remember?'checked':''}>จดจำการเข้าสู่ระบบบนเครื่องนี้</label><button class="primary" id="submit">เข้าสู่ระบบ</button></form><p class="foot">จดจำได้นาน 30 วัน · ไม่ต้องกรอกใหม่เมื่อรีเฟรช</p><p class="foot">บันทึกผลการเข้าสู่ระบบ เวลา และประเภทอุปกรณ์เพื่อความปลอดภัย</p>`}
</section></main><script>
(function(){
 const form=document.getElementById('login-form'),pin=document.getElementById('pin'),reveal=document.getElementById('reveal');
 if(!form||!pin||!reveal)return;
 const button=document.getElementById('submit'),error=document.getElementById('login-error');
 reveal.addEventListener('click',()=>{const show=pin.type==='password';pin.type=show?'text':'password';reveal.textContent=show?'ซ่อน':'แสดง';reveal.setAttribute('aria-pressed',String(show));reveal.setAttribute('aria-label',show?'ซ่อนรหัสผ่าน':'แสดงรหัสผ่าน');pin.focus()});
 function showError(message){error.textContent=message;error.hidden=false;pin.value='';pin.focus()}
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(button.disabled)return;
  error.hidden=true;button.disabled=true;button.textContent='กำลังตรวจสอบ…';
  try{
   const response=await fetch('/auth/login',{method:'POST',mode:'cors',credentials:'same-origin',referrerPolicy:'same-origin',headers:{'X-WU-Login':'modal','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(new FormData(form)),cache:'no-store',redirect:'error'});
   let result;try{result=await response.json()}catch{result=null}
   if(response.ok&&result?.ok===true){
    button.textContent='กำลังเข้าสู่ระบบ…';
    const target=new URL(result.next||'/',location.origin);
    if(target.origin!==location.origin)throw Error('Invalid destination');
    location.replace(target.pathname+target.search+target.hash);return;
   }
   showError(typeof result?.message==='string'?result.message:response.status===403?'ไม่สามารถยืนยันคำขอได้ กรุณาลองใหม่':'ระบบตรวจสอบรหัสยังไม่พร้อม กรุณาลองใหม่');
  }catch{showError('เชื่อมต่อระบบไม่สำเร็จ กรุณาลองใหม่')}
  finally{button.disabled=false;button.textContent='เข้าสู่ระบบ'}
 });
})();
</script></body></html>`;
 return new Response(status===503?html.replace('</section>','<p class="foot"><a href="/auth/legacy">ใช้การเข้าสู่ระบบเดิม</a></p></section>'):html,{status,headers});
}
export function loginScreen(request){
 const u=new URL(request.url);
 return page({next:safeNext(u.pathname+u.search,u.origin)});
}
export async function handleAccess(request,env,readBody,fetcher=fetch){
 const url=new URL(request.url);
 const modal=request.headers.get('X-WU-Login')==='modal';
 const fail=(status,message,next='/',remember=true)=>modal?Response.json({ok:false,message},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}):page({next,remember,status,message});
 if(url.pathname==='/auth/login'&&request.method==='GET')return new Response(null,{status:303,headers:{Location:'/','Cache-Control':'no-store'}});
 if(url.pathname==='/auth/logout'&&request.method==='GET')return page({logout:true});
 if(url.pathname!=='/auth/login'&&url.pathname!=='/auth/logout')return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST')return new Response('Method not allowed',{status:405,headers:{'Cache-Control':'no-store','Allow':'POST'}});
 const origin=request.headers.get('Origin'),site=request.headers.get('Sec-Fetch-Site');
 // A same-origin fetch uses an explicit custom header and Fetch Metadata.
 // Never accept cross-origin, opaque or missing Origin for ordinary forms.
 const sameOrigin=origin===url.origin||(modal&&site==='same-origin'&&(origin===null||origin==='null'));
 if(!sameOrigin||site==='cross-site'||site==='same-site')return fail(403,'ไม่สามารถยืนยันคำขอได้ กรุณาเปิดเว็บแล้วลองใหม่');
 if(url.pathname==='/auth/logout')return new Response(null,{status:303,headers:{Location:'/','Set-Cookie':clearCookie,'Cache-Control':'no-store'}});
 if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('Content-Type')||''))return fail(415,'รูปแบบคำขอไม่ถูกต้อง กรุณาลองใหม่');
 let form;
 try{form=new URLSearchParams(new TextDecoder().decode(await readBody(request,2048)))}catch{return fail(400,'ข้อมูลไม่ถูกต้อง กรุณาลองใหม่')}
 const next=safeNext(form.get('next'),url.origin),remember=form.get('remember')==='1';
 // The binding is enforced by Cloudflare, not by a volatile JS counter.
 const key=request.headers.get('CF-Connecting-IP')||'unknown';
 try{if(!(await env.WU_LOGIN_LIMITER.limit({key})).success)return fail(429,'ลองรหัสหลายครั้งเกินไป กรุณาลองใหม่อีกครั้งภายหลัง',next,remember)}
 catch{return fail(503,'ระบบตรวจสอบรหัสยังไม่พร้อม กรุณาลองใหม่',next,remember)}
 const pin=form.get('pin')||'';
 let valid;
 if(env.WU_EDGE_AUTH_MODE==='db_pin'){
  try{valid=await verifyDatabase(request,env,pin,fetcher)}
  catch(e){const code=/^(?:db_http_[0-9]{3}_[a-z_]{1,40}|db_sign|db_timeout|db_network)$/.test(e?.message)?e.message:'db_transport';return fail(503,'ระบบตรวจสอบรหัสยังไม่พร้อม กรุณาลองใหม่ ('+code+')',next,remember)}
 }else{
  const [a,b]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(pin)),crypto.subtle.digest('SHA-256',enc.encode(env.WU_EDGE_PIN))]);
  valid=equal(hex(new Uint8Array(a)),hex(new Uint8Array(b)));
 }
 if(!valid)return fail(401,'รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่',next,remember);
 const cookie=await sessionCookie(env,remember);
 if(modal)return Response.json({ok:true,next},{status:200,headers:{'Set-Cookie':cookie,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 return new Response(null,{status:303,headers:{Location:next,'Set-Cookie':cookie,'Cache-Control':'no-store'}});
}
