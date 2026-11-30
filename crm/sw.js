// Service worker CRM. Por privacidad no almacena HTML autenticado, respuestas de API ni expedientes.
const CACHE_SCOPE="cl360-crm-v1";
self.addEventListener("install",event=>{self.skipWaiting();});
self.addEventListener("activate",event=>{event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith("cl360-crm-"))await caches.delete(name);await self.clients.claim();})());});
self.addEventListener("fetch",event=>{
 const req=event.request;
 if(req.method!=="GET"||new URL(req.url).origin!==self.location.origin)return;
 // Todas las páginas y recursos se solicitan a la red, sin caché persistente de candidatos.
 event.respondWith(fetch(req));
});

self.addEventListener("notificationclick",event=>{event.notification.close();const view=event.notification.data?.cl360View;if(!["conversaciones","candidatos","seguimientos"].includes(view))return;event.waitUntil((async()=>{const destination=new URL(view+"/",self.registration.scope).href;const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});const existing=clients.find(c=>c.url.startsWith(self.registration.scope));if(existing){await existing.navigate(destination);await existing.focus();}else await self.clients.openWindow(destination);})());});

self.addEventListener("push",event=>{
 let payload;try{payload=event.data?.json();}catch{return;}
 const types={candidate:{body:"Hay una nueva postulación. Revisa el CRM.",view:"candidatos"},waiting:{body:"Una conversación requiere atención. Revisa el CRM.",view:"conversaciones"},overdue:{body:"Hay seguimientos pendientes. Revisa el CRM.",view:"seguimientos"},test:{body:"Notificación de prueba de Conexión Laboral 360.",view:"inicio"}};
 const type=payload?.type;
 if(type==="operations"){
  const daily=payload?.counts;
  if(daily&&typeof daily==="object"){
   for(const [key,title,body] of [["daily_start","Andy · Inicio de jornada","Revisa tus prioridades de reclutamiento en el CRM."],["daily_end","Andy · Cierre de jornada","Revisa tus pendientes y prepara la siguiente jornada."]]){
    if(daily[key]===1)event.waitUntil(self.registration.showNotification(title,{body,tag:"cl360-"+key,renotify:false,silent:false,data:{cl360View:"seguimientos"}}));
   }
  }
  const labels={calls:"Solicitudes de llamada",handoff:"Atención humana",review:"Expedientes por revisar",interviews:"Entrevistas próximas",overdue:"Seguimientos vencidos",interview_hour:"Entrevistas en menos de una hora",call_hour:"Llamadas en menos de una hora"};
  const counts=payload?.counts;
  const body=counts&&typeof counts==="object"?Object.entries(labels).filter(([k])=>Number.isInteger(counts[k])&&counts[k]>0&&counts[k]<=1000).map(([k,label])=>counts[k]+" · "+label).join(" | "):"";
  if(!body)return;
  event.waitUntil(self.registration.showNotification("Conexión Laboral 360",{body,tag:"cl360-operations",renotify:false,silent:false,data:{cl360View:"seguimientos"}}));return;
 }
 if(!Object.prototype.hasOwnProperty.call(types,type))return;
 const item=types[type];
 event.waitUntil(self.registration.showNotification("Conexión Laboral 360",{body:item.body,tag:"cl360-push-"+type,silent:false,data:{cl360View:item.view==="inicio"?"seguimientos":item.view}}));
});
