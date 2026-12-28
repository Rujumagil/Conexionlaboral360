// Shared anonymous CL360 entry-point guard. CORS and proxy headers are not authentication.
type GuardResult = 200 | 429 | 503;
export async function readBoundedJson(req: Request, maxBytes: number, maxCharacters=maxBytes): Promise<unknown> {
 const length = req.headers.get("content-length");
 if (length && /^\d+$/.test(length) && Number(length) > maxBytes) throw Error("size");
 const reader = req.body?.getReader();
 if (!reader) throw Error("body");
 const decoder = new TextDecoder("utf-8", {fatal:true});
 let size=0, raw="", timer: ReturnType<typeof setTimeout> | undefined;
 const read = async () => {
  while (true) {
   const next=await reader.read();
   if(next.done) break;
   size+=next.value.byteLength;
   if(size>maxBytes) throw Error("size");
   raw+=decoder.decode(next.value,{stream:true});
   if(raw.length>maxCharacters)throw Error("size");
  }
  raw+=decoder.decode();
  if(raw.length>maxCharacters)throw Error("size");
  return JSON.parse(raw);
 };
 try {
  return await Promise.race([read(),new Promise<never>((_,reject)=>{
   timer=setTimeout(()=>reject(Error("timeout")),8000);
  })]);
 } catch(err) {
  void reader.cancel().catch(()=>{});
  throw err;
 } finally {
  clearTimeout(timer);
  try {reader.releaseLock();}catch{/* cancelled pending read */}
 }
}
// IPs are untrusted hints only: an independent global limit always applies.
// Never store raw IP, phone, UUID, token or request content in quota tables.
function sourceHint(req:Request):string|null {
 const raw=(req.headers.get("cf-connecting-ip")||req.headers.get("x-real-ip")||
   req.headers.get("x-forwarded-for")?.split(",")[0]||"").trim().toLowerCase();
 if (/^\d{1,3}(\.\d{1,3}){3}$/.test(raw) && raw.split(".").every(x=>Number(x)<=255)) return raw;
 if (raw.length<=45 && raw.includes(":") && /^[a-f0-9:.]+$/.test(raw)) return raw;
 return null;
}
export async function cl360PublicGuard(req:Request, route:string, base:string, key:string,
  fetcher:typeof fetch=fetch, subject:string|null=null):Promise<GuardResult> {
 try {
  const enc=new TextEncoder();
  const hmac=await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const day=new Date().toISOString().slice(0,10);
  const digest=async(kind:string,value:string|null)=>{
   if(!value)return null;
   const bytes=await crypto.subtle.sign("HMAC",hmac,enc.encode("cl360-abuse-v1|"+day+"|"+route+"|"+kind+"|"+value));
   return Array.from(new Uint8Array(bytes)).map(n=>n.toString(16).padStart(2,"0")).join("");
  };
  const [source,client]=await Promise.all([digest("source",sourceHint(req)),digest("subject",subject)]);
  const result=await fetcher(base+"/rest/v1/rpc/cl360_public_abuse_take",{
   method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
   body:JSON.stringify({p_route:route,p_source_hash:source,p_subject_hash:client}),
   signal:AbortSignal.timeout(3500),cache:"no-store",redirect:"error"
  });
  if(!result.ok)return 503;
  const allowed=await result.json();
  return allowed===true?200:allowed===false?429:503;
 }catch{return 503;}
}
