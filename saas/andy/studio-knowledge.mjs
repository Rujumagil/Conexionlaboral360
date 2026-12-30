import {parseAnswer} from './studio-model.mjs';

export const coreTopics=[
 {topic:'funciones',label:'Funciones',question:'¿Cuáles son las funciones?'},
 {topic:'horarios',label:'Horarios',question:'¿Cuál es el horario?'},
 {topic:'zona',label:'Zona',question:'¿Cuál es la ubicación?'},
 {topic:'prestaciones',label:'Prestaciones',question:'¿Cuáles son las prestaciones?'}
];
const normalize=q=>String(q??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ').trim();
const scope=i=>i?.payload?.vacancy_code??'';
const eligible=i=>i?.kind==='knowledge'&&['draft','review','approved'].includes(i.state)&&typeof i.payload?.question==='string'&&Boolean(i.payload.question.trim())&&(i.state!=='approved'||(typeof i.payload?.answer==='string'&&Boolean(i.payload.answer.trim())));
const exactKey=p=>JSON.stringify([p.vacancy_code??'',normalize(p.question)]);
export function knowledgeCoverage(data){
 const items=Array.isArray(data?.items)?data.items.filter(eligible):[];
 const vacancies=Array.isArray(data?.vacancies)?data.vacancies:[];
 return {limited:(data?.items?.length??0)>=200,rows:vacancies.map(v=>({
  code:v.code,title:v.title,topics:coreTopics.map(t=>{
   const exact=items.filter(i=>scope(i)===v.code&&i.payload.topic===t.topic);
   const general=items.filter(i=>scope(i)===''&&i.payload.topic===t.topic);
   const approved=exact.filter(i=>i.state==='approved'),shared=general.filter(i=>i.state==='approved');
   const pending=[...exact,...general].filter(i=>i.state==='review'||i.state==='draft');
   const state=approved.length?'approved':shared.length?'general':pending.length?'pending':'missing';
   return {...t,state,approved:approved.length,general:shared.length,pending:pending.length};
  })
 }))};
}
export function findKnowledgeDuplicate(payload,items=[]){
 return items.find(i=>eligible(i)&&exactKey(i.payload)===exactKey(payload))??null;
}
// Import only the selected company's reviewed-by-human draft examples. No writes,
// workspace switch, approval, or network operation happens in this parser.
export function parseKnowledgePackage(source,data){
 if(typeof source!=='string'||source.length>65536)throw Error('El paquete supera el límite de 64 KB.');
 let raw;try{raw=JSON.parse(source)}catch{throw Error('El paquete debe tener formato JSON válido.')}
 if(!raw||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='items,workspace_id'||raw.workspace_id!==data?.workspace_id||!Array.isArray(raw.items)||raw.items.length<1||raw.items.length>30)throw Error('Paquete inválido o de otra empresa. Selecciona el espacio autorizado correspondiente.');
 const seen=new Set();
 return raw.items.map(item=>{
  if(!item||Array.isArray(item)||Object.keys(item).sort().join(',')!=='answer,question,topic,vacancy_code'||!Object.values(item).every(v=>typeof v==='string'))throw Error('Cada respuesta requiere solo vacante, tema, pregunta y respuesta.');
  const payload={};
  for(const key of ['vacancy_code','topic','question','answer'])payload[key]=parseAnswer('knowledge',key,item[key],data.vacancies);
  const key=exactKey(payload);if(seen.has(key))throw Error('Hay preguntas repetidas dentro del paquete.');seen.add(key);
  return payload;
 });
}
