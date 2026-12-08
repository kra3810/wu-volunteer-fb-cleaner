// Server-to-server requests: only public verification material leaves this Worker.
const enc=new TextEncoder();
const endpoint='https://ikpwtvcqjiybvkrluwpz.supabase.co/functions/v1/website-access-verify';
const domain='WU Score access RPC v1';
export function dbConfigured(env){
 return typeof env.WU_AI_EDGE_SECRET==='string'&&env.WU_AI_EDGE_SECRET.length>=32&&typeof env.WU_EDGE_ACCESS_PASSWORD==='string'&&env.WU_EDGE_ACCESS_PASSWORD.length>=24;
}
function b64(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_')}
async function signingKey(env){
 if(!dbConfigured(env))throw Error('not configured');
 const base=await crypto.subtle.importKey('raw',enc.encode(env.WU_AI_EDGE_SECRET),'HKDF',false,['deriveBits']);
 const seed=new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:enc.encode(env.WU_EDGE_ACCESS_PASSWORD),info:enc.encode(domain)},base,256));
 const prefix=new Uint8Array([48,46,2,1,0,48,5,6,3,43,101,112,4,34,4,32]);
 const der=new Uint8Array(48);der.set(prefix);der.set(seed,16);seed.fill(0);
 try{return await crypto.subtle.importKey('pkcs8',der,{name:'Ed25519'},true,['sign'])}finally{der.fill(0)}
}
export async function publicVerificationKey(env){
 const key=await signingKey(env),jwk=await crypto.subtle.exportKey('jwk',key);
 return {kty:'OKP',crv:'Ed25519',x:jwk.x};
}
function clientInfo(request){
 const u=request.headers.get('User-Agent')||'';
 const device=/iPad|Tablet|Android(?!.*Mobile)/i.test(u)?'tablet':/Mobile|iPhone|Android/i.test(u)?'mobile':/Windows|Macintosh|Linux|CrOS/i.test(u)?'desktop':'unknown';
 const browser=/SamsungBrowser/i.test(u)?'Samsung Internet':/Edg[aei]?\//i.test(u)?'Edge':/OPR\/|Opera/i.test(u)?'Opera':/Firefox|FxiOS/i.test(u)?'Firefox':/Chrome|CriOS/i.test(u)?'Chrome':/Safari/i.test(u)?'Safari':'Other';
 return {device,browser};
}
export async function verifyDatabase(request,env,pin,fetcher=fetch){
 const {device,browser}=clientInfo(request);
 // Never send arbitrary text to the database; an invalid format is recorded as a failure.
 const body=JSON.stringify({iat:Math.floor(Date.now()/1000),nonce:crypto.randomUUID(),pin:/^\d{8}$/.test(pin)?pin:null,device,browser});
 let signature;
 try{signature=b64(await crypto.subtle.sign({name:'Ed25519'},await signingKey(env),enc.encode(domain+'\n'+body)))}
 catch{throw Error('db_sign')}
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 let response;
 try{response=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-WU-Access-Signature':signature},body,redirect:'manual',signal:controller.signal})}
 catch{throw Error(controller.signal.aborted?'db_timeout':'db_network')}
 finally{clearTimeout(timer)}

 if(!response.ok){let code='unknown';try{const d=await response.json();if(typeof d.error==='string'&&/^[a-z_]{1,40}$/.test(d.error))code=d.error}catch{}throw Error('db_http_'+response.status+'_'+code)}
 const data=await response.json();
 if(typeof data.valid!=='boolean')throw Error('invalid response');
 return data.valid;
}
