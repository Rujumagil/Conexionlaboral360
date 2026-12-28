// Private recruiter PWA: no storage, offline queue, candidate data or auth caching.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith(fetch(request, {cache:'no-store'}).catch(() => new Response(
    '<!doctype html><html lang="es-MX"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CL360 · Sin conexión</title><h1>Sin conexión</h1><p>Conéctate a internet y recarga para abrir tu panel. No se muestran expedientes ni datos privados sin conexión.</p><a href="./">Volver a intentar</a></html>',
    {status:503, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}
  )));
});

const pushLabels={message:'Mensajes nuevos',candidate:'Postulaciones nuevas',intake:'Preentrevistas web por revisar',overdue:'Seguimientos vencidos',interview:'Entrevistas próximas',outcome:'Entrevistas sin resultado',test:'Aviso de prueba'};
self.addEventListener('push',event=>event.waitUntil((async()=>{
 let d;try{d=event.data?.json();}catch{return;}if(d?.type!=='cl360-recruiter'||!d.counts||typeof d.counts!=='object')return;
 const counts=Object.entries(d.counts).filter(([k,v])=>Object.hasOwn(pushLabels,k)&&Number.isSafeInteger(v)&&v>0&&v<=1000);
 if(!counts.length)return;
 const area=counts.length===1?({message:'conversaciones',candidate:'candidatos',intake:'thay',overdue:'seguimientos',interview:'agenda',outcome:'agenda',test:'inicio'})[counts[0][0]]:'inicio';
 const body=counts.map(([k,n])=>n+' · '+pushLabels[k]).join(' | ');
 await self.registration.showNotification('Conexión Laboral 360',{body,tag:'cl360-recruiter-'+area,renotify:false,icon:'../../crm/icon-192.png',data:{area}});
})()));
self.addEventListener('notificationclick',event=>{
 event.notification.close();const area=event.notification.data?.area;
 if(!['inicio','conversaciones','candidatos','seguimientos','agenda','thay'].includes(area))return;
 const target=new URL('./#'+area,self.registration.scope).href;
 event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 const app=windows.find(c=>c.url.startsWith(self.registration.scope));if(app){const nav=await app.navigate(target);if(nav)await nav.focus();else await app.focus();}else await self.clients.openWindow(target);
 })());
});
