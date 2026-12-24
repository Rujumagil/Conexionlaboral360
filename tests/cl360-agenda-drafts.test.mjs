import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=name=>readFileSync(new URL('../saas/recruiter/'+name,import.meta.url),'utf8');
class E{
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.handlers={};this.attrs={};this.open=false;this.hidden=false;this.disabled=false;this.value='';this._text='';}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join(' ')}
 set textContent(v){this._text=String(v);this.children=[]}
 append(...n){this.children.push(...n)}
 replaceChildren(...n){this.children=n;this._text=''}
 after(e){this.next=e}
 setAttribute(k,v){this.attrs[k]=v}
 addEventListener(k,v){this.handlers[k]=v}
 find(tag){return this.children.find(e=>e.tagName===tag)||this.children.map(e=>e.find(tag)).find(Boolean)}
 all(tag){return this.children.flatMap(e=>[...(e.tagName===tag?[e]:[]),...e.all(tag)])}
}
const A='00000000-0000-4000-8000-000000000001',W='00000000-0000-4000-8000-000000000002',OTHER='00000000-0000-4000-8000-000000000003';
const start=Date.UTC(2026,11,24,20,0),end=start+3600000;
const iso=v=>new Date(v).toISOString();
function fixture(now=start-7200000){
 let time=now,ctx={workspace:W,user:A,role:'recruiter',active:true};
 class FakeDate extends Date{constructor(...args){super(...(args.length?args:[time]))}static now(){return time}}
 const window={},els=new Map([['agenda-summary',new E('section')],['calendar-selected-day',new E('section')]]),doc={getElementById:id=>els.get(id),createElement:name=>new E(name)};
 vm.runInNewContext(src('agenda-overview.js'),{window,document:doc,Date:FakeDate,Intl});
 vm.runInNewContext(src('agenda-offers.js'),{window,document:doc,Date:FakeDate,Intl});
 return {window,els,context:()=>ctx,change:v=>ctx={...ctx,...v},advance:n=>time+=n,get now(){return time}};
}
const row=(status='scheduled',s=start,e=end)=>({id:'qa-id',application_id:'qa-app',version:2,full_name:'Ficción QA',vacancy_label:'Vacante ficticia',stage:'interview',mode:'in_person',status,starts_at:iso(s),ends_at:iso(e)});
test('future scheduled and confirmed text differs and carries explicit exact calendar time and zone',()=>{
 const f=fixture(),fn=f.window.cl360AgendaOverview.nextInterviewAction;
 const p=fn(row(),f.now),c=fn(row('confirmed'),f.now);
 assert.equal(p.label,'Preparar confirmación');assert.match(p.draft,/registrada tu entrevista presencial/);assert.match(p.draft,/confirmas si podrás asistir/);
 assert.equal(c.label,'Preparar recordatorio');assert.match(c.draft,/confirmada para/);
 const z=Intl.DateTimeFormat().resolvedOptions().timeZone;
 assert.ok(p.draft.includes(new Date(start).toLocaleString('es-MX',{timeZone:z,dateStyle:'full',timeStyle:'short'})+' ('+z+')'));
 assert.ok(!p.draft.includes('Ficción QA')&&!p.draft.includes('Vacante ficticia'));
});
test('no show requires verified canonical status and elapsed end; no rebooking or false absence',()=>{
 const f=fixture(),fn=f.window.cl360AgendaOverview.nextInterviewAction;
 assert.equal(fn(row('no_show'),start),null);
 const p=fn(row('no_show'),end);assert.equal(p.label,'Revisar nueva fecha');assert.match(p.draft,/confirmar el horario cuando esté disponible/);assert.ok(!p.draft.includes('diciembre'));
 assert.deepEqual(JSON.parse(JSON.stringify(fn(row('scheduled'),end))),{label:'Pendiente de registrar resultado',draft:null});
 assert.deepEqual(JSON.parse(JSON.stringify(fn(row('confirmed'),start+1000))),{label:'Cita en curso · verificar asistencia',draft:null});
});
test('terminal, malformed or hired/closed records cannot produce draft',()=>{
 const f=fixture(),fn=f.window.cl360AgendaOverview.nextInterviewAction;
 for (const r of [row('attended'),row('cancelled'),row('n/a'),{...row(),stage:'hired'},{...row(),stage:'closed'},{...row(),starts_at:'invalid'},{...row(),ends_at:iso(start-1)},{...row(),mode:'unknown'},{...row(),stage:null}])assert.equal(fn(r,f.now),null);
});
test('selected day opens canonical existing appointment and builds editable draft locally; no RPC',()=>{
 const f=fixture(),calls=[],opened=[];const m=f.window.cl360AgendaOverview.mount(f.context,(...a)=>{calls.push(a);throw Error('unexpected RPC');},r=>opened.push(r.id));
 m.setPeriod({total:1,interviews:[row()]},new Date(start));
 const selected=f.els.get('calendar-selected-day'),button=selected.find('button'),details=selected.find('details'),draft=details.find('textarea');
 assert.equal(draft.disabled,true);assert.equal(draft.value,'');assert.match(details.textContent,/sin envío automático/);
 details.open=true;details.ontoggle();assert.equal(draft.disabled,false);assert.match(draft.value,/confirmas si podrás asistir/);draft.value='Edición local';details.open=false;details.ontoggle();details.open=true;details.ontoggle();assert.equal(draft.value,'Edición local');
 button.onclick();assert.deepEqual(opened,['qa-id']);assert.equal(calls.length,0);
});
test('after refresh, scope switch or window elapsed, stale draft and action cannot be used',()=>{
 const f=fixture(),opened=[];const m=f.window.cl360AgendaOverview.mount(f.context,()=>{throw Error('unexpected RPC')},r=>opened.push(r));
 const day=new Date(start),data={total:1,interviews:[row()]};
 for(const invalidate of [()=>m.clearPeriod(),()=>f.change({workspace:OTHER}),()=>f.change({active:false}),()=>m.setPeriod({total:0,interviews:[]},day)]){
  f.change({workspace:W,active:true});m.setPeriod(data,day);const selected=f.els.get('calendar-selected-day'),button=selected.find('button'),details=selected.find('details'),draft=details.find('textarea');
  invalidate();details.open=true;details.ontoggle();assert.equal(draft.disabled,true);assert.equal(draft.value,'');button.onclick();
 }
 assert.equal(opened.length,0);
 f.change({workspace:W,active:true});m.setPeriod(data,day);const d=f.els.get('calendar-selected-day').find('details');f.advance(7200000);d.open=true;d.ontoggle();assert.equal(d.find('textarea').disabled,true);
});
test('late scheduled appointment is surfaced as internal review only, without declaring absence',()=>{
 const f=fixture(end),m=f.window.cl360AgendaOverview.mount(f.context,()=>{},()=>{});
 m.setPeriod({total:1,interviews:[row()]},new Date(start));const selected=f.els.get('calendar-selected-day');
 assert.match(selected.textContent,/Pendiente de registrar resultado/);assert.equal(selected.find('textarea'),undefined);assert.doesNotMatch(selected.textContent,/No asistió/);
});
const reminder=(id='00000000-0000-4000-8000-000000000004')=>({interview_id:id,application_id:'00000000-0000-4000-8000-000000000005',stage:'interview',due_at:iso(start-3600000),starts_at:iso(start),full_name:'QA'});
test('authorized reminder opens same application; stale button same-day refresh, workspace or logout cannot act',async()=>{
 const f=fixture(),host=new E('section'),open=[],queries=[],rpc=async(n,args)=>{queries.push([n,args]);return {data:{workspace_id:W,total:1,reminders:[reminder()]}}};
 const m=f.window.cl360AgendaOffers.mountReminders(host,f.context,rpc,r=>open.push(r.application_id));
 await m.refresh();let button=host.next.find('button');button.handlers.click();assert.deepEqual(open,[reminder().application_id]);
 await m.refresh();button.handlers.click();assert.equal(open.length,1);
 button=host.next.find('button');f.change({workspace:OTHER});button.handlers.click();assert.equal(open.length,1);
 f.change({workspace:W,active:false});button.handlers.click();assert.equal(open.length,1);
 assert.ok(queries.every(([n,args])=>n==='cl360_saas_agenda_reminder_snapshot'&&args.p_workspace===W));
});
test('malformed duplicate / foreign reminder data fails closed and produces no actionable button',async()=>{
 for(const d of [
  {workspace_id:W,total:1,reminders:[reminder(),reminder()]},
  {workspace_id:OTHER,total:1,reminders:[reminder()]},
  {workspace_id:W,total:1,reminders:[{...reminder(),stage:'hired'}]},
  {workspace_id:W,total:1,reminders:[{...reminder(),due_at:iso(start+1000)}]}
 ]){
  const f=fixture(),host=new E('section'),m=f.window.cl360AgendaOffers.mountReminders(host,f.context,async()=>({data:d}),()=>{throw Error('unexpected action')});await m.refresh();assert.equal(host.next.find('button'),undefined);assert.match(host.next.textContent,/No se pudieron consultar recordatorios/);
 }
});
