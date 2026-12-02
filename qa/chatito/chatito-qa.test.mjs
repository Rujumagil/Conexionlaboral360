import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {test} from 'node:test';
const load = (path) => readFile(new URL(path,import.meta.url),'utf8');
const ws='c7ab2a78-08e0-4a29-8a3b-fadaf244002f'; // The repository function references this ID; no remote connection.
const actor='18181000-0000-4000-8000-000000000001';
const other='18181000-0000-4000-8000-000000000002';
const conversation='18181000-0000-4000-8000-000000000003';
const otherConversation='18181000-0000-4000-8000-000000000004';
const email='chatito-qa@example.invalid';

test('Chatito QA: alta revisada de Messenger en PostgreSQL aislado',async(t)=>{
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(await load('./schema.sql'));
  const migration=process.env.CL360_MIGRATION
    ? await readFile(process.env.CL360_MIGRATION,'utf8')
    : await load('../../docs/cl360-messenger-reviewed-intake-v2.sql');
  await db.exec(migration);
  await db.query('insert into qa_identities values ($1,$2,$3),($4,$5,$6)',[actor,email,'Chatito QA',other,'otro-qa@example.invalid','Otro QA']);
  await db.query('insert into profiles select id from qa_identities');
  await db.query("insert into workspaces values ($1,'active')",[ws]);
  await db.query("insert into workspace_members values ($1,$2,'sales','active'),($1,$3,'sales','active')",[ws,actor,other]);
  await db.query("insert into conversations values ($1,$3,'messenger',$4,'human'),($2,$3,'messenger',$5,'human')",[conversation,otherConversation,ws,actor,other]);
  await db.query("insert into cl360_jobs values ($1,'vacante-qa','Seguridad de prueba','active')",[ws]);
  const as = (id,work) => db.transaction(async (tx)=>{
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
    await tx.exec('set local role authenticated');
    return work(tx);
  });
  const register=(tx,id,consent=true,review=true)=>tx.query(
    "select cl360_messenger_candidate_register_v2($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '1 day',$9,$10,$11,$12) as result",
    [id,'Candidato QA','+52 000 000 0001','vacante-qa','Zona ficticia','Experiencia de prueba',consent,review,actor,'Diurno','si','si']
  ).then(r=>r.rows[0].result);

  await t.test('el entorno identifica la cuenta ficticia',async()=>{
    const {rows}=await db.query('select display_name from qa_identities where email=$1',[email]);
    assert.deepEqual(rows,[{display_name:'Chatito QA'}]);
  });
  await t.test('no registra sin consentimiento o revisión',async()=>{
    await assert.rejects(as(actor,tx=>register(tx,conversation,false)),/explicit_consent_and_review_required/);
    await assert.rejects(as(actor,tx=>register(tx,conversation,true,false)),/explicit_consent_and_review_required/);
  });
  await t.test('no registra desde un chat asignado a otra cuenta',async()=>{
    await assert.rejects(as(actor,tx=>register(tx,otherConversation)),/conversation_not_owned/);
  });
  let candidate;
  await t.test('el alta crea expediente, teléfono, vínculo y seguimiento en una sola operación',async()=>{
    const result=await as(actor,tx=>register(tx,conversation));
    candidate=result.candidate_id;
    assert.equal(result.assigned_user_id,actor);
    assert.equal(result.already_linked,false);
    const {rows}=await db.query(
      'select c.phone,c.screening_data,f.status,l.conversation_id, c.next_followup_at=f.due_at as same_due_date from cl360_candidates c join cl360_followups f on f.candidate_id=c.id join cl360_messenger_candidate_links l on l.candidate_id=c.id where c.id=$1',[candidate]);
    assert.equal(rows.length,1);
    assert.equal(rows[0].phone,'0000000001');
    assert.equal(rows[0].screening_data.review_mode,'human_confirmed');
    assert.equal(rows[0].status,'pending');
    assert.equal(rows[0].conversation_id,conversation);
    assert.equal(rows[0].same_due_date,true);
  });
  await t.test('un reintento devuelve el mismo expediente y no crea otro seguimiento',async()=>{
    const result=await as(actor,tx=>register(tx,conversation));
    assert.equal(result.candidate_id,candidate);
    assert.equal(result.already_linked,true);
    assert.equal((await db.query('select count(*)::int as n from cl360_followups')).rows[0].n,1);
  });
  await t.test('el seguimiento no se cuenta como entrevista confirmada',async()=>{
    assert.equal((await db.query('select count(*)::int as n from cl360_weekly_work_records where appointment_at is not null')).rows[0].n,0);
  });
});
