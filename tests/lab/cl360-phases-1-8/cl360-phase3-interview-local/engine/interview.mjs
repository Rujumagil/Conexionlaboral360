import {compileVacancyConfig,opaqueUuid,normalizeText} from './config.mjs';
const terminal=new Set(['handoff','withdrawn','complete']);
const canonical=v=>normalizeText(v).trim().replace(/[¿?¡!.,]+$/g,'').replace(/^[-¿¡]+/,'').replace(/\s+/g,' ');
const command=(key,label)=>({key,label});
const blocked=reason=>({kind:'blocked',reason,draft:null,state:null,effects:[]});
const result=(kind,state,draft=null,options=[],effects=[],reason=kind)=>({kind,reason,state,draft,options,effects});
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const validTime=(v,n,limit)=>date(v)&&Date.parse(v)<=n&&n-Date.parse(v)<limit;
const own=(o,k)=>Object.hasOwn(o,k);
const consentQuestion=c=>'Para continuar con tu postulación, podemos hacer una breve entrevista. '+c.notice.controller+' usará tus respuestas para tu postulación y seguimiento de RH. Puedes consultar el aviso de privacidad en nuestra página ('+c.notice.path+') o solicitar atención humana. ¿Autorizas el registro de tus respuestas?';
const buttonsConsent=[command('consent_accept','Autorizo'),command('consent_decline','No autorizo'),command('human','Prefiero atención humana')];
const buttonsStart=[command('begin','Quiero postularme'),command('human','Hablar con RH')];
const allStatuses=new Set(['orientation','consent_pending','questions','await_contact','handoff','withdrawn','complete']);
const faqList=[
 ['salary',/\b(sueldo|salario|cuanto pagan|pago semanal|paga mensual)\b/],
 ['bonus',/\b(bono|bonos)\b/],
 ['benefits',/\b(prestaciones|beneficios)\b/],
 ['shift',/\b(horario|turno|jornada)\b/],
 ['zone',/\b(ubicacion|donde queda|zona|direccion)\b/],
 ['requirements',/\b(requisitos|que piden)\b/],
 ['activities',/\b(funciones|actividades|que hare|que voy a hacer)\b/]
];
const handoffText='Para darte información correcta, dejaré esta consulta a revisión del equipo de RH.';
const optout=/^(?:no quiero continuar|retirar consentimiento|retiro mi consentimiento|no me contacten|no quiero que me contacten|borrar mis datos|darme de baja|cancelar postulacion|no deseo continuar)$/;
const human=/^(?:humano|hablar con rh|quiero hablar con rh|contactar a rh|hablar con una persona|quiero hablar con una persona|prefiero atencion humana|asesor humano)$/;
function trusted(c,ctx,e,n){
 if(!ctx||ctx.verified!==true||ctx.automationOn!==true||ctx.humanOwner!==false||ctx.optedOut!==false||ctx.workspace_id!==c.workspace_id||ctx.vacancy_id!==c.vacancy_id||ctx.revision!==c.revision||!opaqueUuid(ctx.session_id)||!e||!opaqueUuid(e.id)||!validTime(e.received_at,n,86400000)||!['start','text','action','contact_receipt'].includes(e.kind))return false;
 return (ctx.channel==='web'&&ctx.authenticatedSession===true&&date(ctx.sessionExpiresAt)&&n<Date.parse(ctx.sessionExpiresAt))||(ctx.channel==='messenger'&&ctx.signed===true&&ctx.latest===true&&ctx.direction==='incoming'&&ctx.echo===false);
}
function validatedState(c,s,ctx,n){
 if(!s)return {workspace_id:c.workspace_id,vacancy_id:c.vacancy_id,revision:c.revision,session_id:ctx.session_id,status:'orientation',seen:[],answers:{},consent:null,clarifications:0};
 if(!allStatuses.has(s.status)||s.workspace_id!==c.workspace_id||s.vacancy_id!==c.vacancy_id||s.revision!==c.revision||s.session_id!==ctx.session_id||!Array.isArray(s.seen)||s.seen.length>64||!s.seen.every(opaqueUuid)||new Set(s.seen).size!==s.seen.length||!Number.isInteger(s.clarifications)||s.clarifications<0||s.clarifications>1||!s.answers||typeof s.answers!=='object'||Array.isArray(s.answers))return null;
 let consent=null;
 if(s.consent!==null){
  if(!s.consent||s.consent.notice_version!==c.notice.version||!validTime(s.consent.accepted_at,n,86400000)||!opaqueUuid(s.consent.event_id)||!s.seen.includes(s.consent.event_id))return null;
  consent={notice_version:c.notice.version,accepted_at:s.consent.accepted_at,event_id:s.consent.event_id};
 }
 if(['questions','await_contact','complete'].includes(s.status)&&!consent)return null;
 if(['orientation','consent_pending','withdrawn'].includes(s.status)&&consent)return null;
 const answers={};
 for(const [key,val] of Object.entries(s.answers)){
  const q=c.questions.find(x=>x.key===key);
  if(!consent||!q||!q.options.some(o=>o.value===val))return null;
  answers[key]=val;
 }
 const completed=c.questions.filter(q=>own(answers,q.key));
 if(completed.some((q,i)=>q.key!==c.questions[i].key))return null;
 if(['await_contact','complete'].includes(s.status)&&completed.length!==c.questions.length)return null;
 return {workspace_id:c.workspace_id,vacancy_id:c.vacancy_id,revision:c.revision,session_id:ctx.session_id,status:s.status,seen:[...s.seen],answers,consent,clarifications:s.clarifications};
}
function next(c,s){
 const q=c.questions.find(q=>!own(s.answers,q.key));
 if(!q){s.status='await_contact';return result('await_contact',s,'Gracias por responder. Para continuar, RH necesita tus datos de contacto por un canal seguro.',[],['contact_form_required']);}
 return result('question',s,q.question,q.options.map(o=>({key:'answer',question_key:q.key,value:o.value,label:o.label})));
}
function parseAnswer(q,e,t){
 if(e.kind==='action')return e.action==='answer'&&e.question_key===q.key&&q.options.some(o=>o.value===e.value)?e.value:null;
 if(e.kind!=='text')return null;
 if(q.options.some(o=>canonical(o.label)===t))return q.options.find(o=>canonical(o.label)===t).value;
 const k=q.key;
 const maps={traslado:{si:'si',revisar:'revisar',no:'revisar'},experiencia:{si:'si',no:'no',comentar:'comentar'},disponibilidad:{si:'disponible',disponible:'disponible',confirmar:'confirmar',no:'confirmar'},turno_interes:{dia:'dia',noche:'noche',consultar:'consultar'},estudios:{si:'si',no:'revisar',revisar:'revisar'},licencia:{si:'si',no:'revisar',revisar:'revisar'},documentacion:{si:'completa',completa:'completa',no:'revisar',revisar:'revisar'},cv:{si:'si',no:'preparar',preparar:'preparar'}};
 return own(maps[k],t)?maps[k][t]:null;
}
export function planInterview({vacancy,state=null,event:e,context:ctx,now:n}={}){
 const compiled=compileVacancyConfig(vacancy,n);if(!compiled.ok)return blocked(compiled.reason);
 const c=compiled.config;if(!trusted(c,ctx,e,n))return blocked('untrusted_or_inactive_session');
 const s=validatedState(c,state,ctx,n);if(!s)return blocked('stale_or_invalid_state');
 if(terminal.has(s.status))return result('noop',s,null,[],[],'terminal');
 if(s.seen.includes(e.id))return result('noop',s,null,[],[],'duplicate_event');
 if(s.seen.length>=64)return blocked('session_event_limit');
 s.seen.push(e.id);
 const t=e.kind==='text'&&typeof e.text==='string'&&e.text.length<=500?canonical(e.text):'';
 const a=e.kind==='action'?e.action:null;
 function handoff(reason){s.status='handoff';return result('handoff',s,handoffText,[],['pending_human_review'],reason);}
 if(a==='optout'||optout.test(t)){s.status='withdrawn';s.answers={};s.consent=null;return result('withdrawn',s,'Entendido. No continuaré la entrevista.',[],['stop_automation','privacy_request_review']);}
 if(a==='human'||human.test(t))return handoff('human_requested');
 if(!state&&e.kind!=='start'&&e.kind!=='text')return blocked('initial_event_required');
 if(e.kind==='contact_receipt'){
  const r=e.receipt;
  if(s.status!=='await_contact'||!r||r.verified!==true||!opaqueUuid(r.id)||r.workspace_id!==c.workspace_id||r.vacancy_id!==c.vacancy_id||r.revision!==c.revision||r.session_id!==ctx.session_id||r.notice_version!==c.notice.version||r.consent_event_id!==s.consent.event_id)return blocked('unverified_contact_receipt');
  s.status='complete';return result('complete',s,'Gracias. Tu información quedó registrada para revisión del equipo de RH.',[],['pending_human_review']);
 }
 if(s.status==='consent_pending'){
  if(a==='consent_decline'||['no','no autorizo','no acepto'].includes(t)){s.status='withdrawn';return result('withdrawn',s,'Entendido. No registraré tus respuestas de la entrevista.',[],['stop_automation']);}
  if(a==='consent_accept'||['autorizo','acepto','autorizo el registro de mis respuestas'].includes(t)){s.consent={notice_version:c.notice.version,accepted_at:new Date(n).toISOString(),event_id:e.id};s.status='questions';s.clarifications=0;return next(c,s);}
 }
 // Only exact current answer choices; unrelated messages never populate a structured field.
 if(s.status==='questions'){
  const q=c.questions.find(x=>!own(s.answers,x.key));if(!q)return blocked('invalid_question_state');
  const value=parseAnswer(q,e,t);if(value!==null){s.answers[q.key]=value;s.clarifications=0;return next(c,s);}
 }
 // FAQ only with a clear question or explicitly selected topic; no automatic guesses.
 const isQuestion=e.kind==='text'&&/[?¿]|^(?:cuanto|cual|que|como|donde)\b/.test(normalizeText(e.text??''));
 const topics=e.kind==='action'&&a==='faq'&&faqList.some(([key])=>key===e.topic)?[e.topic]:isQuestion?faqList.filter(([,re])=>re.test(t)).map(([key])=>key):[];
 if(topics.length===1){
  const f=c.facts[topics[0]];if(!f)return handoff('unconfirmed_faq');
  // Keep current interview step; factual answer does not advance it.
  const resume=s.status==='questions'?next(c,s):s.status==='consent_pending'?result('consent_required',s,consentQuestion(c),buttonsConsent):s.status==='await_contact'?result('await_contact',s,'Usa el canal seguro indicado para proporcionar tu contacto.',[],['contact_form_required']):result('orientation',s,'¿Te interesa iniciar tu postulación?',buttonsStart);
  return {...resume,kind:'faq',draft:f.text+' '+resume.draft,reason:'confirmed_fact'};
 }
 if(isQuestion&&topics.length!==1)return handoff('unresolved_faq');
 if(s.status==='orientation'){
  if(a==='begin'||['quiero postularme','quiero iniciar mi postulacion','empezar preentrevista','quiero continuar con mi postulacion'].includes(t)){s.status='consent_pending';return result('consent_required',s,(!state?'Hola, soy THAY, asistente virtual de reclutamiento. ':'')+consentQuestion(c),buttonsConsent);}
  return result('orientation',s,'Hola, soy THAY, asistente virtual de reclutamiento. Te puedo orientar sobre la vacante de '+c.title+' en '+c.zone+'. ¿Te interesa iniciar tu postulación?',buttonsStart);
 }
 if(s.status==='consent_pending'){
  if(s.clarifications>=1)return handoff('consent_not_confirmed');
  s.clarifications++;return result('consent_required',s,consentQuestion(c),buttonsConsent);
 }
 if(s.status==='questions'){
  if(s.clarifications>=1)return handoff('unresolved_answer');
  s.clarifications++;const r=next(c,s);return {...r,draft:'No quiero interpretar mal tu respuesta. '+r.draft,reason:'clarification'};
 }
 return result('await_contact',s,'Por privacidad, no envíes aquí tu teléfono, nombre completo ni documentos. Usa el canal seguro indicado o solicita atención humana.',[command('human','Hablar con RH')],['contact_form_required']);
}
