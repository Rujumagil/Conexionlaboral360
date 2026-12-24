// CL360 phase 3 candidate. Pure allowlisted templates. No network, database or sends.
const isString=(v,n=150)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/u.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const isoDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v));
const norm=v=>String(v??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const disallowed=/\b(edad|minimo de edad|maximo de edad|anos de edad|pensionad[oa]s?|jubilad[oa]s?|embaraz\w*|estado civil|religion|raza|etnia|genero|sexo|orientacion sexual|discapacidad|enfermedad|diagnostico|peso|estatura|complexion|nacionalidad|antecedentes medicos|historial medico)\b/;
const looksPersonal=v=>/@|(?:\d[\s()+.-]*){9,}|\b(CURP|RFC|NSS)\s*[:=]|https?:\/\//i.test(v);
const publicText=(v,max=400)=>isString(v,max)&&!disallowed.test(norm(v))&&!looksPersonal(v);
const F=Object.freeze({
 salary:'salary',bonus:'bonus',benefits:'benefits',shift:'shift',zone:'zone',requirements:'requirements',activities:'activities'
});
const roleNames=Object.freeze({general:'el puesto',guard:'guardia de seguridad',monitor:'monitorista',warehouse:'almacén',driver_helper:'ayudante de chofer',production:'producción',supervisor:'supervisión',tractor:'quinta rueda'});
const option=(value,label)=>Object.freeze({value,label});
const options=Object.freeze({
 commute:Object.freeze([option('si','Sí, puedo trasladarme'),option('revisar','Necesito revisar el traslado')]),
 experience:Object.freeze([option('si','Sí, cuento con esa experiencia'),option('no','Aún no cuento con esa experiencia'),option('comentar','Prefiero comentarlo con RH')]),
 availability:Object.freeze([option('disponible','Tengo disponibilidad'),option('confirmar','Necesito confirmar el horario')]),
 study:Object.freeze([option('si','Sí, cuento con el certificado'),option('revisar','Necesito revisarlo')]),
 license:Object.freeze([option('si','Sí, cuento con esa licencia vigente'),option('revisar','Necesito confirmar')]),
 documents:Object.freeze([option('completa','Tengo preparada la documentación laboral'),option('revisar','Me falta preparar o revisar documentación')]),
 cv:Object.freeze([option('si','Tengo CV actualizado'),option('preparar','Necesito prepararlo')]),
 interest:Object.freeze([option('dia','Día'),option('noche','Noche'),option('consultar','Quiero consultar los turnos')])
});
const defs=Object.freeze({
 traslado:{key:'traslado',variants:['zone'],opt:'commute'},
 experiencia:{key:'experiencia',variants:['related','supervisor_1plus','tractor_over_3'],opt:'experience'},
 disponibilidad:{key:'disponibilidad',variants:['confirmed_shift'],opt:'availability'},
 turno_interes:{key:'turno_interes',variants:['day_night'],opt:'interest'},
 estudios:{key:'estudios',variants:['primaria_certificate','secundaria_certificate'],opt:'study'},
 licencia:{key:'licencia',variants:['driving_standard','federal_be'],opt:'license'},
 documentacion:{key:'documentacion',variants:['laboral_readiness'],opt:'documents'},
 cv:{key:'cv',variants:['updated'],opt:'cv'}
});
const orderedKeys=['traslado','experiencia','disponibilidad','turno_interes','estudios','licencia','documentacion','cv'];
const rolesFor=(role,key,variant)=>{
 if(key==='experiencia'&&variant==='supervisor_1plus')return role==='supervisor';
 if(key==='experiencia'&&variant==='tractor_over_3')return role==='tractor';
 if(key==='licencia'&&variant==='driving_standard')return role==='supervisor';
 if(key==='licencia'&&variant==='federal_be')return role==='tractor';
 return true;
};
function validNoticePath(path){
 if(!isString(path,180)||/[<>\s\\]/u.test(path)||/%(?:2f|5c|2e)/i.test(path))return false;
 // The candidate notice must be a known same-origin page (path only); adapter verifies actual served revision.
 if(!/^\/(?!\/)[A-Za-z0-9/_-]+(?:\.html)?$/.test(path)||path.includes('..'))return false;
 return /(?:aviso|privacidad)(?:[-_/.]|$)/i.test(path);
}
const fail=()=>({ok:false,reason:'invalid_or_unconfirmed_vacancy_config'});
// Every configurable question requires a confirmed, revision-matched professional fact.
// No arbitrary question text, no unverified fallback.
export function compileVacancyConfig(c,now){
 if(!c||!Number.isFinite(now)||!uuid(c.workspace_id)||!uuid(c.vacancy_id)||!Number.isSafeInteger(c.revision)||c.revision<1||c.status!=='active'||!isoDate(c.verified_at)||!isoDate(c.valid_until)||!(Date.parse(c.verified_at)<=now&&now<Date.parse(c.valid_until))||!Object.hasOwn(roleNames,c.roleType)||!publicText(c.title,120)||!publicText(c.zone,160)||!(/^[-A-Za-z0-9_]{2,32}$/.test(c.reference??'')))return fail();
 const n=c.notice;
 if(!n||n.status!=='approved'||n.vacancy_id!==c.vacancy_id||n.workspace_id!==c.workspace_id||n.revision!==c.revision||!isString(n.version,80)||!/^[-A-Za-z0-9_.]{3,80}$/.test(n.version)||!validNoticePath(n.path)||!publicText(n.controller,120)||!isoDate(n.valid_until)||Date.parse(n.valid_until)<=now)return fail();
 if(!Array.isArray(c.questions)||c.questions.length<1||c.questions.length>8||!Array.isArray(c.facts)||c.facts.length>Object.keys(F).length)return fail();
 const facts={};
 for(const f of c.facts){
  if(!f||!Object.hasOwn(F,f.topic)||Object.hasOwn(facts,f.topic)||f.status!=='approved'||f.workspace_id!==c.workspace_id||f.vacancy_id!==c.vacancy_id||f.revision!==c.revision||!isoDate(f.valid_until)||Date.parse(f.valid_until)<=now||!publicText(f.text,400))return fail();
  facts[f.topic]={text:f.text,valid_until:f.valid_until};
 }
 const qs=[],seen=new Set();
 for(const q of c.questions){
  const d=defs[q?.key];if(!d||!d.variants.includes(q.variant)||seen.has(q.key)||q.status!=='approved'||q.workspace_id!==c.workspace_id||q.vacancy_id!==c.vacancy_id||q.revision!==c.revision||!isString(q.source_ref,100)||!/^[-A-Za-z0-9_./]{3,100}$/.test(q.source_ref)||!isoDate(q.valid_until)||Date.parse(q.valid_until)<=now||!rolesFor(c.roleType,q.key,q.variant))return fail();
  if((q.key==='disponibilidad'||q.key==='turno_interes')&&!facts.shift)return fail();
  if(q.key==='turno_interes'&&(!/\b(?:dia|diurno|matutino)\b/.test(norm(facts.shift.text))||!/\b(?:noche|nocturno|vespertino)\b/.test(norm(facts.shift.text))))return fail();
  let question;
  switch(q.key){
   case 'traslado':question='¿Puedes trasladarte a la zona de '+c.zone+' o necesitas revisar el trayecto?';break;
   case 'experiencia':question=q.variant==='supervisor_1plus'?'¿Cuentas con al menos un año de experiencia supervisando servicios de seguridad?':q.variant==='tractor_over_3'?'¿Cuentas con más de tres años comprobables conduciendo quinta rueda?':'¿Tienes experiencia relacionada con '+roleNames[c.roleType]+'?';break;
   case 'disponibilidad':question='¿Tienes disponibilidad para el horario confirmado de esta vacante?';break;
   case 'turno_interes':question='¿Cuál de los turnos confirmados prefieres?';break;
   case 'estudios':question=q.variant==='primaria_certificate'?'¿Cuentas con certificado de primaria?':'¿Cuentas con certificado de secundaria?';break;
   case 'licencia':question=q.variant==='federal_be'?'¿Cuentas con licencia federal B o E vigente?':'¿Cuentas con licencia vigente y sabes conducir vehículo estándar?';break;
   case 'documentacion':question='¿Tienes preparada tu documentación laboral? Solo indica su disponibilidad; no envíes documentos ni datos por chat.';break;
   case 'cv':question='¿Tienes un CV actualizado? RH te indicará cómo entregarlo de forma segura si lo requiere.';break;
  }
  seen.add(q.key);qs.push(Object.freeze({key:q.key,variant:q.variant,question,options:options[d.opt],valid_until:q.valid_until}));
 }
 // Consistent ordering regardless of the order received from the approved config.
 qs.sort((a,b)=>orderedKeys.indexOf(a.key)-orderedKeys.indexOf(b.key));
 return {ok:true,config:Object.freeze({workspace_id:c.workspace_id,vacancy_id:c.vacancy_id,revision:c.revision,title:c.title,reference:c.reference,zone:c.zone,roleType:c.roleType,notice:Object.freeze({version:n.version,path:n.path,controller:n.controller,valid_until:n.valid_until}),valid_until:c.valid_until,facts:Object.freeze(facts),questions:Object.freeze(qs)})};
}
export const opaqueUuid=uuid;
export const normalizeText=norm;
export const isSafePublicText=publicText;
