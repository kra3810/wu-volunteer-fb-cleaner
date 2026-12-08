// Accept only fresh, signed requests from the WU Score Worker.
const publicKey={kty:"OKP",crv:"Ed25519",x:"JhIDrq9F1DkbJCq_KalgxZdx5DW2ahPVcPJBS_4EWXQ"};
const keyPromise=crypto.subtle.importKey("jwk",publicKey,{name:"Ed25519"},false,["verify"]);
const enc=new TextEncoder();
const domain="WU Score access RPC v1";
const reply=(status:number,body:Record<string,unknown>)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
async function readBody(req:Request):Promise<string>{
 if(Number(req.headers.get("content-length")||0)>2048||!req.body)throw Error("body");
 const reader=req.body.getReader();let n=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2048){await reader.cancel();throw Error("body")}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(n);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
 return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return reply(405,{error:"method"});
 if(!/^application\/json(?:;|$)/i.test(req.headers.get("content-type")||""))return reply(415,{error:"content_type"});
 const signature=req.headers.get("x-wu-access-signature")||"";
 if(!/^[A-Za-z0-9_-]{86}$/.test(signature))return reply(401,{error:"unauthorized"});
 let body:string,data:any;
 try{
  body=await readBody(req);
  const sig=Uint8Array.from(atob(signature.replace(/-/g,"+").replace(/_/g,"/")+"=="),c=>c.charCodeAt(0));
  if(!await crypto.subtle.verify("Ed25519",await keyPromise,sig,enc.encode(domain+"\n"+body)))return reply(401,{error:"unauthorized"});
  data=JSON.parse(body);
 }catch{return reply(401,{error:"unauthorized"})}
 if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).sort().join(",")!=="browser,device,iat,nonce,pin")return reply(400,{error:"invalid"});
 if(!Number.isInteger(data.iat)||Math.abs(Math.floor(Date.now()/1000)-data.iat)>60||typeof data.nonce!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.nonce))return reply(401,{error:"expired_or_invalid"});
 if(data.pin!==null&&(typeof data.pin!=="string"||!/^\d{8}$/.test(data.pin)))return reply(400,{error:"invalid"});
 if(!["desktop","mobile","tablet","unknown"].includes(data.device)||!["Chrome","Edge","Firefox","Safari","Samsung Internet","Opera","Other"].includes(data.browser))return reply(400,{error:"invalid"});
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return reply(503,{error:"unavailable"});
 try{
  const r=await fetch(url+"/rest/v1/rpc/verify_website_access_signed",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_pin:data.pin,p_device:data.device,p_browser:data.browser,p_nonce:data.nonce}),signal:AbortSignal.timeout(8000)});
  if(!r.ok)return reply(r.status===409?409:503,{error:"verification_failed"});
  const valid=await r.json();
  if(typeof valid!=="boolean")return reply(503,{error:"unavailable"});
  return reply(200,{valid});
 }catch{return reply(503,{error:"unavailable"})}
});
