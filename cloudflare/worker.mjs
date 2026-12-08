import { pinConfigured, sessionAuthorized, loginScreen, handleAccess, sessionCookie } from "./access-ui.mjs";
import { createRemoteJWKSet, jwtVerify } from "jose";
const jwksCache=new Map();
function json(value,status=200){return Response.json(value,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})}
// Keep the existing Basic gate until the new secret is configured.
function authMode(env){if(env.WU_EDGE_AUTH_MODE==="db_pin")return "pin";return env.WU_EDGE_AUTH_MODE==="pin_pending"?(env.WU_EDGE_PIN===undefined?"basic":"pin"):env.WU_EDGE_AUTH_MODE}
function accessConfigured(env){if(authMode(env)==="pin")return pinConfigured(env);if(authMode(env)==="basic")return typeof env.WU_EDGE_ACCESS_PASSWORD==="string"&&env.WU_EDGE_ACCESS_PASSWORD.length>=24;return /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.CF_ACCESS_TEAM_DOMAIN||"")&&!!env.CF_ACCESS_AUDIENCE}
async function basicAuthorized(request,env){
 if(!accessConfigured(env))return false;
 const header=request.headers.get("Authorization")||"";
 if(!header.startsWith("Basic ")||header.length>2048)return false;
 let credentials;try{credentials=atob(header.slice(6))}catch{return false}
 const enc=new TextEncoder();
 const [a,b]=await Promise.all([crypto.subtle.digest("SHA-256",enc.encode(credentials)),crypto.subtle.digest("SHA-256",enc.encode("wu-ai:"+env.WU_EDGE_ACCESS_PASSWORD))]);
 const x=new Uint8Array(a),y=new Uint8Array(b);let diff=0;
 for(let i=0;i<x.length;i++)diff|=x[i]^y[i];
 return diff===0;
}
function challenge(){
 return new Response("WU AI: sign in required",{status:401,headers:{"WWW-Authenticate":'Basic realm="WU AI", charset="UTF-8"',"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
async function authorized(request,env){
 if(authMode(env)==="pin")return sessionAuthorized(request,env);
 if(authMode(env)==="basic")return basicAuthorized(request,env);
 const token=request.headers.get("Cf-Access-Jwt-Assertion");
 if(!token||token.length>16000||!env.CF_ACCESS_AUDIENCE)return false;
 const issuer=env.CF_ACCESS_TEAM_DOMAIN;
 if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer||""))return false;
 try{
  if(!jwksCache.has(issuer))jwksCache.set(issuer,createRemoteJWKSet(new URL(issuer+"/cdn-cgi/access/certs"),{timeoutDuration:5000}));
  const {payload}=await jwtVerify(token,jwksCache.get(issuer),{issuer,audience:env.CF_ACCESS_AUDIENCE,algorithms:["RS256"],requiredClaims:["exp","iat","sub"]});
  return typeof payload.sub==="string"&&payload.sub.length>0;
 }catch{return false}
}

// Forward only the dedicated runtime routes to the existing authenticated Render gateway.
const RUNTIME_ORIGIN="https://wu-volunteer-ai-oregon.onrender.com";
const runtimePaths=new Map([["/api/runtime-status","GET"],["/api/runtime-generate","POST"]]);
async function boundedBody(request,limit=120000){
 const claimed=Number(request.headers.get("Content-Length")||0);
 if(claimed>limit)throw Error("too_large");
 if(!request.body)return new Uint8Array();
 const reader=request.body.getReader();const chunks=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error("too_large")}chunks.push(value)}
 }finally{reader.releaseLock()}
 const body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength}return body;
}
async function forwardRuntime(request,env,url,fetcher){
 if(runtimePaths.get(url.pathname)!==request.method)return json({detail:"Method not allowed"},405);
 if(typeof env.WU_AI_EDGE_SECRET!=="string"||env.WU_AI_EDGE_SECRET.length<32)return json({detail:"AI gateway not configured"},503);
 const headers=new Headers({"Accept":"application/json","X-WU-Edge-Secret":env.WU_AI_EDGE_SECRET});
 let body;
 if(request.method==="POST"){
  if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")return json({detail:"Cross-origin request denied"},403);
  if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))return json({detail:"JSON required"},415);
  try{body=await boundedBody(request);JSON.parse(new TextDecoder().decode(body))}catch(e){return json({detail:"คำขอ AI มีขนาดหรือรูปแบบไม่ถูกต้อง"},e.message==="too_large"?413:400)}
  headers.set("Content-Type","application/json");
 }
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),55000);
 try{
  const init={method:request.method,headers,redirect:"manual",signal:controller.signal};
  if(request.method==="POST")init.body=body;
  const upstream=await fetcher(RUNTIME_ORIGIN+url.pathname,init);
  if(upstream.status>=300&&upstream.status<400)return json({detail:"เซิร์ฟเวอร์ AI เปลี่ยนเส้นทางผิดปกติ",code:"UPSTREAM_REDIRECT"},503);
  if(!upstream.headers.get("Content-Type")?.includes("application/json"))return json({detail:"เซิร์ฟเวอร์ AI ยังไม่พร้อม กรุณาลองใหม่"},503);
  const data=await upstream.json();
  if(upstream.status>=500){
   if(url.pathname==="/api/runtime-status"&&data.runtime_protocol===2&&Array.isArray(data.models)&&typeof data.ready==="boolean")return json(data,503);
   return json({detail:typeof data.detail==="string"?data.detail:"AI ยังไม่พร้อม",attempted:Array.isArray(data.attempted)?data.attempted:[],reasons:Array.isArray(data.reasons)&&data.reasons.length?data.reasons.filter(x=>typeof x==="string"&&/^[a-z0-9_]{1,80}$/.test(x)):["upstream_unavailable"],retry_after_seconds:Number.isFinite(data.retry_after_seconds)?Math.max(0,data.retry_after_seconds):0,runtime_instance:typeof data.runtime_instance==="string"?data.runtime_instance:null},503);
  }
  return json(data,upstream.status);
 }catch(e){
  const code=controller.signal.aborted?"UPSTREAM_TIMEOUT":e?.name==="SyntaxError"?"UPSTREAM_JSON":"UPSTREAM_NETWORK";
  console.warn("WU_EDGE_FAILURE",url.pathname,code);
  return json({detail:code==="UPSTREAM_TIMEOUT"?"เซิร์ฟเวอร์ AI ตอบช้าเกินกำหนด":"เชื่อมต่อเซิร์ฟเวอร์ AI ไม่สำเร็จ",code},503);
 }finally{clearTimeout(timer)}
}
export async function handle(request,env,verify=authorized,fetcher=(...args)=>fetch(...args)){
 const url=new URL(request.url);
 if((url.pathname==='/api'||url.pathname.startsWith('/api/'))&&!runtimePaths.has(url.pathname))return json({detail:"Legacy AI API disabled"},410);
 if(!accessConfigured(env))return new Response("WU Score: setup required",{status:503,headers:{"Cache-Control":"no-store"}});
 // Preserve existing authenticated access during a database outage.
 if(env.WU_EDGE_AUTH_MODE==="db_pin"&&url.pathname==="/auth/legacy"){
  if(request.method!=="GET")return json({detail:"Method not allowed"},405);
  if(!await basicAuthorized(request,env))return challenge();
  return new Response(null,{status:303,headers:{Location:"/","Set-Cookie":await sessionCookie(env,false),"Cache-Control":"no-store"}});
 }
 if(authMode(env)==="pin"&&url.pathname.startsWith("/auth/"))return handleAccess(request,env,boundedBody,fetcher);
 // These two assets are presentation-only; protected app scripts and
 // database configuration still require a verified session.
 if(authMode(env)==="pin"&&request.method==="GET"&&["/asset/vendor/tailwind.js","/ai/sidebar.css"].includes(url.pathname)){
  const asset=await env.ASSETS.fetch(new Request(url.toString()));
  const h=new Headers(asset.headers);h.set("X-Content-Type-Options","nosniff");h.set("Cache-Control","public, max-age=3600");
  return new Response(asset.body,{status:asset.status,headers:h});
 }
 if(!await verify(request,env)){
  if(authMode(env)!=="pin")return challenge();
  if(runtimePaths.has(url.pathname)){
   // Retain the pre-existing strong Basic authentication for scripted API clients.
   if(await basicAuthorized(request,env))return forwardRuntime(request,env,url,fetcher);
   return json({detail:"กรุณาเข้าสู่ระบบใหม่",code:"AUTH_REQUIRED"},401);
  }
  const documentRequest=request.method==="GET"&&(url.pathname==="/"||url.pathname.endsWith(".html")||request.headers.get("Sec-Fetch-Dest")==="document"||request.headers.get("Accept")?.includes("text/html"));
  return documentRequest?loginScreen(request,env):json({detail:"Authentication required"},401);
 }
 if(runtimePaths.has(url.pathname))return forwardRuntime(request,env,url,fetcher);
 if(!['GET','HEAD'].includes(request.method))return new Response("Method not allowed",{status:405});
 if(url.pathname.startsWith("/model-assets/"))return json({detail:"Local AI retired"},410);
 const headers=new Headers(request.headers);headers.delete("Authorization");headers.delete("Cookie");
 const asset=await env.ASSETS.fetch(new Request(request,{headers}));
 const safe=new Headers(asset.headers);safe.set("Cache-Control","private, no-store");
 return new Response(asset.body,{status:asset.status,headers:safe});
}
export default {fetch(request,env){return handle(request,env)}};
