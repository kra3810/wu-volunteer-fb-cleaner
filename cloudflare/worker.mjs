import "../ai/lite.js";
import { createRemoteJWKSet, jwtVerify } from "jose";
const models=new Set(["@cf/meta/llama-3.1-8b-instruct","@cf/meta/llama-3.1-8b-instruct-fp8"]);
const jwksCache=new Map();
function json(value,status=200){return Response.json(value,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})}
function accessConfigured(env){return /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.CF_ACCESS_TEAM_DOMAIN||"")&&!!env.CF_ACCESS_AUDIENCE}
function configured(env){return env.WU_EDGE_ENABLED==="1"&&!!env.AI&&models.has(env.WU_EDGE_MODEL)&&accessConfigured(env)}
function fullConfigured(env){return accessConfigured(env)&&/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(env.WU_RENDER_URL||"")&&typeof env.WU_AI_EDGE_SECRET==="string"&&env.WU_AI_EDGE_SECRET.length>=32}
async function authorized(request,env){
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
export async function handle(request,env,verify=authorized,fetcher=fetch){
 const url=new URL(request.url);
 if(!url.pathname.startsWith("/api/"))return env.ASSETS.fetch(request);
 if(url.pathname==="/api/health"&&request.method==="GET"){
  const edge=configured(env),full=fullConfigured(env);
  const renderProviders=full?[...new Set(String(env.WU_RENDER_FALLBACK_PROVIDERS||"").split(",").map(x=>x.trim()).filter(x=>["groq","openrouter","cloudflare"].includes(x)))]:[];
  return json({ok:true,mode:edge||full?"agent":"local",edge:true,edge_available:edge,providers:[...new Set([...(edge?["cloudflare"]:[]),...renderProviders])],full_backend:full,render_providers:renderProviders});
 }
 const proxyPaths=new Set(["/api/chat","/api/raw-analysis","/api/raw-synthesis"]);
 const proxy=proxyPaths.has(url.pathname);
 if((url.pathname!=="/api/edge-plan"&&!proxy)||request.method!=="POST")return json({detail:"Unsupported API"},404);
 if(proxy?!fullConfigured(env):!configured(env))return json({detail:proxy?"Agent แบบเต็มยังไม่ได้ตั้งค่า":"Edge AI ยังไม่ได้ตั้งค่าหรือเปิดใช้งาน"},503);
 if(request.headers.get("Origin")!==url.origin)return json({detail:"Origin not allowed"},403);
 if(!await verify(request,env))return json({detail:"กรุณาเข้าสู่ระบบ Cloudflare Access"},401);
 if(!request.headers.get("Content-Type")?.startsWith("application/json"))return json({detail:"JSON required"},415);
 // Bound input before parsing. No room records, history or raw text bundle accepted.
 const reader=request.body?.getReader();
 if(!reader)return json({detail:"Missing body"},400);
 let bytes=0;const chunks=[];const limit=proxy?8000000:12000;
 try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>limit){await reader.cancel();return json({detail:"Request too large"},413)}chunks.push(value)}}catch{return json({detail:"Invalid body"},400)}
 const joined=new Uint8Array(bytes);let at=0;for(const c of chunks){joined.set(c,at);at+=c.length}
 let body;try{body=JSON.parse(new TextDecoder().decode(joined))}catch{return json({detail:"Invalid JSON"},400)}
 if(proxy){
  if(!body||typeof body!=="object"||Array.isArray(body))return json({detail:"Invalid payload"},400);
  if(url.pathname!=="/api/chat"&&body.approved!==true)return json({detail:"ต้องได้รับอนุญาตก่อนส่งหลักฐานไป Backend"},422);
  try{
   const response=await fetcher(env.WU_RENDER_URL+url.pathname,{method:"POST",headers:{"Content-Type":"application/json","X-WU-Edge-Secret":env.WU_AI_EDGE_SECRET},body:joined,redirect:"error",signal:AbortSignal.timeout(125000)});
   if(!response.headers.get("Content-Type")?.includes("application/json"))return json({detail:"Agent แบบเต็มยังไม่พร้อมใช้งาน"},503);
   return new Response(response.body,{status:response.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  }catch{return json({detail:"Agent แบบเต็มยังไม่พร้อมใช้งาน"},503)}
 }
 if(!body||typeof body!=="object"||Object.keys(body).length!==2||body.approved!==true||typeof body.message!=="string"||!body.message.trim()||body.message.length>2000)return json({detail:"ต้องอนุญาตส่งเฉพาะคำถามไปยัง Cloudflare AI"},422);
 try{
  const result=await env.AI.run(env.WU_EDGE_MODEL,{messages:globalThis.WUAILite.messages(body.message),max_tokens:180,temperature:0});
  const plan=globalThis.WUAILite.parse(result.response);
  return json({plan,model_used:env.WU_EDGE_MODEL,provider_used:"cloudflare"});
 }catch{return json({detail:"Edge AI ไม่พร้อมหรือคำตอบไม่ตรงรูปแบบ กรุณาใช้ Agent แบบเต็มหรือ AI บนอุปกรณ์"},503)}
}
export default {fetch(request,env){return handle(request,env)}};
