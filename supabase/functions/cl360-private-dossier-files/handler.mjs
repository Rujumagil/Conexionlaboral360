// Retired permanently. Never read request bodies, use credentials, scan, transfer, store, or delete files.
// The former endpoint is retained only as an explicit rejection for obsolete clients.
export function handler(){return async()=>new Response(JSON.stringify({ok:false,code:'document_collection_disabled'}),{status:410,headers:{'Content-Type':'application/json','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});}
