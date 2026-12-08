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
const headers={ 'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin'};
function page({next='/',message='',status=200,logout=false,remember=true,documentHtml=''}={}){
 const nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
 const csp="default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'";
 const html=`<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Facebook Comment Clean &amp; Export</title>
<style>
#wu-access-modal{--card:#fff;--text:#17233b;--muted:#52637b;--line:#dbe3f0;--field:#f8fafc;--accent:#4f46e5;--tint:#eef2ff;--err:#b91c1c;--errbg:#fef2f2;--glass:rgba(242,245,252,.87);--head:#f4f5ff;position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:24px;background:var(--glass);backdrop-filter:blur(48px) saturate(.65);-webkit-backdrop-filter:blur(48px) saturate(.65);overflow:auto;color:var(--text);font:16px/1.55 Sarabun,"Noto Sans Thai",system-ui,sans-serif;box-sizing:border-box}
.dark #wu-access-modal{--card:#182235;--text:#f1f5ff;--muted:#a2b1c9;--line:#34425c;--field:#101a2b;--accent:#a5a5ff;--tint:#292c50;--err:#fca5a5;--errbg:#3d2330;--glass:rgba(10,16,32,.88);--head:#222d49}
#wu-access-modal *{box-sizing:border-box}
#wu-access-modal .card{width:min(100%,420px);border-radius:22px;background:var(--card);padding:0;overflow:hidden;border:1px solid var(--line);box-shadow:0 28px 80px -24px rgba(4,9,24,.48),0 4px 12px rgba(4,9,24,.10);animation:wu-access-appear .24s ease-out}
@keyframes wu-access-appear{from{opacity:0;transform:translateY(5px) scale(.98)}to{opacity:1;transform:none}}
#wu-access-modal .access-head{padding:24px 28px 22px;display:flex;gap:16px;align-items:center;background:linear-gradient(115deg,var(--head),var(--card));border-bottom:1px solid var(--line);position:relative}
#wu-access-modal .access-head:before{content:"";position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,#6366f1,#8b5cf6)}
#wu-access-modal .lock{display:grid;place-items:center;flex:none;width:54px;height:54px;border-radius:17px;background:linear-gradient(145deg,#6366f1,#4f46e5 55%,#7c3aed);color:#fff;box-shadow:0 7px 18px -6px rgba(99,102,241,.6)}
#wu-access-modal .access-brand{font-size:11px;font-weight:700;letter-spacing:1.8px;color:var(--accent);margin-bottom:5px}
#wu-access-modal .access-body{padding:24px 28px}
#wu-access-modal h1{font-size:22px;font-weight:700;margin:0;line-height:1.35;color:var(--text)}
#wu-access-modal p{margin:0;color:var(--muted);font-size:14px}
#wu-access-modal .sub{margin:0 0 22px;line-height:1.6}
#wu-access-modal label.field{display:block;font-size:14px;font-weight:700;margin-bottom:8px}
#wu-access-modal .input{display:flex;align-items:center;position:relative}
#wu-access-modal input[type=password],#wu-access-modal input[type=text]{font:inherit;width:100%;min-width:0;height:52px;background:var(--field);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:12px 62px 12px 16px;letter-spacing:3px;outline:none;transition:border-color .15s,box-shadow .15s}
#wu-access-modal input[type=password]::placeholder,#wu-access-modal input[type=text]::placeholder{color:var(--muted);opacity:.66}
#wu-access-modal input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--tint)}
#wu-access-modal .reveal{position:absolute;right:8px;background:none;border:0;color:var(--accent);font:inherit;font-size:13px;font-weight:600;padding:8px;cursor:pointer}
#wu-access-modal .hint{display:flex;align-items:center;gap:8px;margin:12px 0 22px;padding:10px 12px;border-radius:9px;background:var(--tint);color:var(--text);font-size:13px}
#wu-access-modal .hint svg{flex:none;color:var(--accent)}
#wu-access-modal .remember{display:flex;align-items:flex-start;gap:10px;font-size:14px;margin:0 0 22px;cursor:pointer;color:var(--text);line-height:1.4}
#wu-access-modal .remember span{display:block}
#wu-access-modal .remember small{display:block;font-size:12px;color:var(--muted);margin-top:4px}
#wu-access-modal input[type=checkbox]{accent-color:#6366f1;width:18px;height:18px;margin:2px 0 0;flex-shrink:0}
#wu-access-modal .primary{width:100%;min-height:48px;display:flex;align-items:center;justify-content:center;gap:9px;border:0;border-radius:12px;padding:12px;font:inherit;font-weight:700;color:white;background:linear-gradient(105deg,#4f46e5,#6d4be9);box-shadow:0 7px 16px -9px #4f46e5;cursor:pointer;transition:filter .15s,transform .15s}
#wu-access-modal .primary:hover{filter:brightness(1.09)}
#wu-access-modal .primary:active{transform:translateY(1px)}
#wu-access-modal .primary:disabled{opacity:.72;cursor:wait}
#wu-access-modal .primary:focus-visible,#wu-access-modal .reveal:focus-visible,#wu-access-modal a:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
#wu-access-modal .error{font-size:13px;padding:11px 12px;background:var(--errbg);color:var(--err);border-radius:10px;margin:0 0 16px}
#wu-access-modal .error[hidden]{display:none!important}
#wu-access-modal .foot{text-align:center;font-size:12px;margin:0;color:var(--muted);line-height:1.6}
#wu-access-modal .access-footer{padding:15px 28px;background:var(--field);border-top:1px solid var(--line);display:flex;gap:10px;align-items:center}
#wu-access-modal .access-footer svg{flex:none;color:var(--muted)}
#wu-access-modal .access-footer .foot{text-align:left}
#wu-access-modal a{color:var(--accent)}
@media(max-width:480px){#wu-access-modal{padding:16px}#wu-access-modal .access-head{padding:22px}#wu-access-modal .access-body{padding:22px}#wu-access-modal .access-footer{padding:14px 22px}}
#wu-access-modal{transition:backdrop-filter 700ms cubic-bezier(.22,.61,.36,1),-webkit-backdrop-filter 700ms cubic-bezier(.22,.61,.36,1),background-color 700ms cubic-bezier(.22,.61,.36,1)}
#wu-access-modal .card{transition:opacity 420ms ease,transform 420ms cubic-bezier(.22,.61,.36,1)}
#wu-access-modal.is-unlocking{backdrop-filter:blur(0px) saturate(1);-webkit-backdrop-filter:blur(0px) saturate(1);background-color:transparent}
#wu-access-modal.is-unlocking .card{opacity:0;transform:translateY(-8px) scale(.98);pointer-events:none}
@media(prefers-reduced-motion:reduce){#wu-access-modal,#wu-access-modal .card{animation:none;transition:none}}
</style></head><body><main id="wu-access-modal" class="overlay"><section class="card" role="dialog" aria-modal="true" aria-labelledby="title" aria-describedby="login-subtitle"><header class="access-head"><div class="lock" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg></div>
<div><div class="access-brand">WU SCORE</div><h1 id="title">${logout?'ออกจากระบบ':'เข้าสู่ระบบคีย์คะแนน'}</h1></div></header><div class="access-body"><p class="sub" id="login-subtitle">${logout?'ลบการจดจำการเข้าสู่ระบบบนเบราว์เซอร์นี้':'กรอกรหัสผ่านเพื่อเข้าใช้งานระบบจัดการคะแนน'}</p>
<div class="error" id="login-error" role="alert" aria-live="polite" ${message?'':'hidden'}>${escapeHTML(message)}</div>
${logout?`<form method="post" action="/auth/logout"><button class="primary">ออกจากระบบ</button></form><p class="foot"><a href="/">กลับหน้าเว็บ</a></p>`:`<form method="post" action="/auth/login" id="login-form"><input type="hidden" name="next" value="${escapeHTML(next)}"><label class="field" for="pin">รหัสผ่าน</label><div class="input"><input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="128" required autofocus aria-describedby="hint" placeholder="••••••••"><button type="button" class="reveal" id="reveal" aria-label="แสดงรหัสผ่าน" aria-pressed="false">แสดง</button></div><p class="hint" id="hint"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span>คำใบ้: รหัสคอมคีย์คะแนน</span></p><label class="remember"><input type="checkbox" name="remember" value="1" ${remember?'checked':''}><span>จดจำการเข้าสู่ระบบบนเครื่องนี้<small>ไม่ต้องกรอกรหัสใหม่เป็นเวลา 30 วัน</small></span></label><button class="primary" id="submit">เข้าสู่ระบบ</button></form>`}
</div>${logout?'':`<footer class="access-footer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.2 7.6 8 9 4.8-1.4 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg><p class="foot">บันทึกผลการเข้าสู่ระบบ เวลา และประเภทอุปกรณ์เพื่อความปลอดภัย</p></footer>`}</section></main><script nonce="${nonce}">
(function(){
 const form=document.getElementById('login-form'),pin=document.getElementById('pin'),reveal=document.getElementById('reveal');
 if(!form||!pin||!reveal)return;
 const button=document.getElementById('submit'),error=document.getElementById('login-error');
 const overlay=document.getElementById('wu-access-modal');let unlocking=false;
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
    unlocking=true;
    overlay.classList.add('is-unlocking');
    // The existing page stays inert until the verified session loads the
    // original application. Never remove the gate on a failed response.
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
     await new Promise(resolve=>setTimeout(resolve,720));
    }
    location.replace(target.pathname+target.search+target.hash);return;
   }
   showError(typeof result?.message==='string'?result.message:response.status===403?'ไม่สามารถยืนยันคำขอได้ กรุณาลองใหม่':'ระบบตรวจสอบรหัสยังไม่พร้อม กรุณาลองใหม่');
  }catch{unlocking=false;overlay.classList.remove('is-unlocking');showError('เชื่อมต่อระบบไม่สำเร็จ กรุณาลองใหม่')}
  finally{if(!unlocking){button.disabled=false;button.textContent='เข้าสู่ระบบ'}}
 });
})();
</script></body></html>`;
 let output=status===503?html.replace('</div><footer class="access-footer">','<p class="foot" style="margin-top:12px"><a href="/auth/legacy">ใช้การเข้าสู่ระบบเดิม</a></p></div><footer class="access-footer">'):html;
 if(documentHtml&&!logout){
  // Use the actual application's markup and styles, not a second UI.
  // No app scripts or inline event handlers execute until the verified
  // cookie allows the browser to load the original unmodified page.
  const app=documentHtml.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'');
  const css=output.match(/<style>[\s\S]*?<\/style>/i)?.[0]||'';
  const modal=output.slice(output.indexOf('<main id="wu-access-modal"'),output.lastIndexOf('</body>'));
  if(/<\/head>/i.test(app)&&/<body\b[^>]*>/i.test(app)&&/<\/body>/i.test(app)){
   const styleScripts='<script nonce="'+nonce+'" src="/asset/vendor/tailwind.js"></script><script nonce="'+nonce+'">tailwind.config={darkMode:"class"};if(matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.classList.add("dark");</script>';
   output=app.replace(/<\/head>/i,()=>css+styleScripts+'</head>')
    .replace(/<body\b[^>]*>/i,tag=>tag+'<div id="wu-locked-app" inert aria-hidden="true" style="display:contents">')
    .replace(/<\/body>/i,()=>'</div>'+modal+'</body>');
  }
 }
 return new Response(output,{status,headers:{...headers,'Content-Security-Policy':csp}});
}
export async function loginScreen(request,env){
 const u=new URL(request.url),next=safeNext(u.pathname+u.search,u.origin);
 let documentHtml='';
 try{
  const path=u.pathname==='/benchmark.html'?'/benchmark.html':'/index.html';
  const r=await env.ASSETS.fetch(new Request(u.origin+path));
  if(r.ok)documentHtml=await r.text();
 }catch{}
 return page({next,documentHtml});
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
