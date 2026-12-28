// Candidate document proxy; no anonymous, service credential, or signed URL goes to browser.
// Disabled independently at Edge and database. Do not deploy/enable before approved scanning and rights workflow.
const SITE='https://conexionlaboral360.app', BUCKET='cl360-private-dossiers', MAX=5*1024*1024, CIPHER_MAX=MAX+28;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA=/^[0-9a-f]{64}$/, PATH=/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/;
const FORMATS=new Set(['application/pdf','image/jpeg','image/png']);
export async function boundedBytes(body,limit){
 if(!body)throw Error('invalid');
 const reader=body.getReader(),parts=[];let length=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>limit){await reader.cancel();throw Error('too_large');}parts.push(value);}}
 finally{reader.releaseLock();}
 if(!length)throw Error('invalid');const out=new Uint8Array(length);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;
}
export function sniff(b,m){
 if(!b.length||b.length>MAX||!FORMATS.has(m))return false;
 if(m==='application/pdf')return b.length>=5&&new TextDecoder().decode(b.slice(0,5))==='%PDF-';
 if(m==='image/jpeg')return b.length>=4&&b[0]===255&&b[1]===216&&b[2]===255&&b[b.length-2]===255&&b[b.length-1]===217;
 return b.length>=8&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x);
}
export async function digest(b){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',b));return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
}
const parsePath=p=>PATH.test(p||'')&&p.split('/').every(x=>UUID.test(x));
const matching=(p,w,a,id)=>parsePath(p)&&p===w+'/'+a+'/'+id;
// AES-256-GCM stores only ciphertext. Every file has a random 96-bit nonce; AAD binds it
// to its opaque tenant/application/file path, declared MIME, exact plaintext size and SHA-256.
const KEY_ID=/^[A-Za-z0-9_-]{1,32}$/;
function keyRaw(ring,id){
 if(!KEY_ID.test(id||'')||!ring||!Object.hasOwn(ring,id))throw Error('key_unavailable');
 const raw=ring[id];if(typeof raw!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(raw))throw Error('key_unavailable');
 const bytes=Uint8Array.from(atob(raw.replaceAll('-','+').replaceAll('_','/')+'='),x=>x.charCodeAt(0));
 if(bytes.length!==32)throw Error('key_unavailable');return bytes;
}
function contextAAD(path,mime,size,hash,id){
 if(!parsePath(path)||!FORMATS.has(mime)||!Number.isInteger(size)||size<1||size>MAX||!SHA.test(hash)||!KEY_ID.test(id))throw Error('invalid_encryption_context');
 return new TextEncoder().encode(JSON.stringify([path,mime,size,hash,id,'CL360-DOSSIER-v1']));
}
export async function encryptFile(bytes,keyring,id,path,mime,hash){
 const key=await crypto.subtle.importKey('raw',keyRaw(keyring,id),{name:'AES-GCM'},false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:contextAAD(path,mime,bytes.length,hash,id),tagLength:128},key,bytes));
 const result=new Uint8Array(12+cipher.length);result.set(iv);result.set(cipher,12);return result;
}
export async function decryptFile(cipher,keyring,id,path,mime,size,hash){
 if(cipher.length!==size+28)throw Error('invalid_cipher');
 const key=await crypto.subtle.importKey('raw',keyRaw(keyring,id),{name:'AES-GCM'},false,['decrypt']);
 return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:cipher.slice(0,12),additionalData:contextAAD(path,mime,size,hash,id),tagLength:128},key,cipher.slice(12)));
}
const scannerUrl=raw=>{try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&!u.search?u:null;}catch{return null;}};
const requestJson=async req=>JSON.parse(new TextDecoder().decode(await boundedBytes(req.body,4096)));
const scope=x=>x&&UUID.test(x.w||'')&&UUID.test(x.a||'');
const ext=m=>({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'})[m];

export function handler({env,fetcher=fetch}){
 return async req=>{
  const origin=req.headers.get('origin'),isSite=origin===SITE;
  const headers={'Cache-Control':'no-store, private, max-age=0','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; sandbox; frame-ancestors 'none'",...(isSite?{'Access-Control-Allow-Origin':SITE,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-cl360-action,x-cl360-workspace,x-cl360-application,x-cl360-consent','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin'}:{})};
  const reply=(n,v={ok:false})=>new Response(JSON.stringify(v),{status:n,headers:{...headers,'Content-Type':'application/json'}});
  if(req.method==='OPTIONS')return isSite?new Response(null,{status:204,headers}):reply(403);
  if(!isSite||req.method!=='POST')return reply(403);
  // Gate before reading even one byte of a candidate's file.
  if(env('CL360_DOSSIER_FILES_ENABLED')!=='true')return reply(503,{ok:false,code:'disabled'});
  const base=env('SUPABASE_URL'),anon=env('SUPABASE_ANON_KEY'),service=env('SUPABASE_SERVICE_ROLE_KEY'),auth=req.headers.get('authorization')||'';
  let keyring;const keyid=env('CL360_DOSSIER_ACTIVE_KEY_ID');try{keyring=JSON.parse(env('CL360_DOSSIER_KEYRING_JSON')||'{}');keyRaw(keyring,keyid);}catch{return reply(503,{ok:false,code:'disabled'});}
  if(!base||!anon||!service)return reply(503);
  if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)||auth.length>8192)return reply(401);
  const call=async(name,args,priv=false)=>{
   const response=await fetcher(base+'/rest/v1/rpc/cl360_'+name,{method:'POST',redirect:'error',headers:{apikey:priv?service:anon,Authorization:priv?'Bearer '+service:auth,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error('denied'); const raw=await response.text(); return raw?JSON.parse(raw):null;
  };
  const serviceHeaders={apikey:service,Authorization:'Bearer '+service};
  const pathUrl=p=>base+'/storage/v1/object/'+BUCKET+'/'+p.split('/').map(encodeURIComponent).join('/');
  try{
   const user=await fetcher(base+'/auth/v1/user',{redirect:'error',headers:{apikey:anon,Authorization:auth},signal:AbortSignal.timeout(10000)});
   if(!user.ok||!UUID.test((await user.json())?.id||''))return reply(401);
   if(req.headers.get('x-cl360-action')==='upload'){
    const w=req.headers.get('x-cl360-workspace'),a=req.headers.get('x-cl360-application'),cid=req.headers.get('x-cl360-consent'),mime=req.headers.get('content-type')||'';
    const scan=scannerUrl(env('CL360_DOSSIER_SCANNER_URL')),secret=env('CL360_DOSSIER_SCANNER_TOKEN');
    if(!scan||!secret||secret.length<32||!UUID.test(w||'')||!UUID.test(a||'')||!UUID.test(cid||'')||!FORMATS.has(mime))return reply(403);
    if(await call('dossier_upload_authorize',{p_w:w,p_a:a,p_cid:cid})!==true)return reply(403);
    const declared=req.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX))return reply(413);
    let b;
    try{b=await boundedBytes(req.body,MAX);}catch{return reply(413);}
    if(!sniff(b,mime))return reply(415);
    const hash=await digest(b), reservation=await call('dossier_file_reserve',{p_w:w,p_a:a,p_cid:cid,p_m:mime,p_sz:b.length,p_hash:hash});
    if(!UUID.test(reservation?.id||'')||!matching(reservation?.path,w,a,reservation.id))return reply(503);
    const args={p_w:w,p_a:a,p_did:reservation.id,p_hash:hash};
    let stored=false;
    try{
     // Operator-supplied scanner endpoint must be an approved first-party processor; no redirects,
     // name, phone, tenant identifiers or original filename are sent. Result hash must match bytes.
     const scanResponse=await fetcher(scan.href,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+secret,'Content-Type':mime,'X-Content-SHA256':hash},body:b,signal:AbortSignal.timeout(20000)});
     const result=scanResponse.ok?JSON.parse(new TextDecoder().decode(await boundedBytes(scanResponse.body,4096))):null;
     if(result?.clean!==true||result.sha256!==hash||typeof result.engine!=='string'||!/^[A-Za-z0-9._ -]{1,80}$/.test(result.engine))throw Error('scan_not_verified');
     const ciphertext=await encryptFile(b,keyring,keyid,reservation.path,mime,hash);
     const upload=await fetcher(pathUrl(reservation.path),{method:'POST',redirect:'error',headers:{...serviceHeaders,'Content-Type':'application/octet-stream','Cache-Control':'no-store','x-upsert':'false'},body:ciphertext,signal:AbortSignal.timeout(20000)});
     if(!upload.ok)throw Error('storage');
     stored=true;
     await call('dossier_file_scan',{...args,p_clean:true,p_engine:result.engine,p_keyid:keyid},true);
     return reply(201,{ok:true,id:reservation.id,state:'clean'});
    }catch{
     // If finalize fails, never expose bytes; quarantine remains until retention confirms storage deletion.
     // Do NOT delete here after a timeout: commit may have succeeded. The reviewed retention worker owns cleanup.
     if(!stored){try{await call('dossier_file_scan',{...args,p_clean:false,p_engine:null,p_keyid:null},true);}catch{/* quarantine remains */}}
     return reply(503,{ok:false,code:'review_required'});
    }
   }
   const j=await requestJson(req);
   if(j?.action==='list'&&scope(j))return reply(200,{ok:true,data:await call('dossier_file_list',{p_w:j.w,p_a:j.a})});
   if(j?.action==='ticket'&&scope(j)&&UUID.test(j.id||''))return reply(200,{ok:true,data:await call('dossier_file_issue',{p_w:j.w,p_a:j.a,p_did:j.id})});
   if(j?.action==='download'&&SHA.test(j.ticket||'')){
    const d=await call('dossier_file_redeem',{p_tok:j.ticket});
    if(!parsePath(d?.path)||!FORMATS.has(d.mime)||!Number.isInteger(d.size)||d.size<1||d.size>MAX||!SHA.test(d.sha256)||!UUID.test(d.event))return reply(403);
    const response=await fetcher(base+'/storage/v1/object/authenticated/'+BUCKET+'/'+d.path.split('/').map(encodeURIComponent).join('/'),{redirect:'error',headers:serviceHeaders,signal:AbortSignal.timeout(15000)});
    if(!response.ok)return reply(503);
    const ciphertext=await boundedBytes(response.body,CIPHER_MAX);
    const b=await decryptFile(ciphertext,keyring,d.key_id,d.path,d.mime,d.size,d.sha256);
    if(b.length!==d.size||await digest(b)!==d.sha256)return reply(503);
    // Store completed transfer event before release; never log URL, tokens, or document bytes.
    await call('dossier_file_delivered',{p_evt:d.event},true);
    return new Response(b,{status:200,headers:{...headers,'Content-Type':d.mime,'Content-Disposition':'attachment; filename="documento.'+ext(d.mime)+'"'}});
   }
   return reply(400);
  }catch{return reply(403);}
 };
}
