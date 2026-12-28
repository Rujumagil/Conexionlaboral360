import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const home = read("index.html");
const vacancies = read("vacantes/index.html");
const redirect = read("assets/cl360-commercial.js");

test("commercial homepage is for businesses, without application forms or candidate contact", () => {
  assert.match(home, /Plataforma para empresas y agencias/);
  assert.match(home, /Diagnóstico|diagnóstico empresarial/);
  assert.doesNotMatch(home, /type="tel"|tel:|wa\.me|supabase\.co|cl360_jobs|Astrid/);
  assert.equal((home.match(/<form\b/g)||[]).length,2);
  const chat=home.match(/<form class="adre-form" method="dialog" autocomplete="off">([\s\S]*?)<\/form>/);
  assert.ok(chat,"ADRE chat is local-only");
  assert.doesNotMatch(chat[1],/name=|type="tel"|type="email"|type="file"|action=/);
  assert.match(home,/<form id="buscador-portada"/);
  assert.match(home, /datos ficticios/);
  assert.match(home, /Las decisiones siguen en manos de las personas/);
});
test("sales links go only to Compás diagnostic with attribution", () => {
  const links = [...home.matchAll(/href="(https:\/\/proyectocompas\.app\/diagnostico\?[^"]+)"/g)]
    .map(match => new URL(match[1].replaceAll("&amp;", "&")));
  assert.equal(links.length, 1);
  assert.match(home, /¿Necesitas una implementación a medida\?/);
  for (const url of links) {
    assert.equal(url.pathname, "/diagnostico");
    assert.equal(url.searchParams.get("utm_source"), "conexionlaboral360");
    assert.equal(url.searchParams.get("utm_medium"), "referral");
    assert.equal(url.searchParams.get("utm_campaign"), "reclutamiento_inteligente");
  }
});
test("separate applicant and recruiter routes and both privacy notices remain", () => {
  assert.match(home, /href="vacantes\/#vacantes"/);
  assert.match(home, /href="crm\/\?elegir=1"/);
  assert.match(home, /href="aviso-candidatos\.html"/);
  assert.match(home, /href="https:\/\/proyectocompas\.app\/privacidad"/);
  assert.match(read("assets/cl360-national-board.mjs"), /thayApplicationFor\(job,jobs\)/);
  assert.match(read("assets/cl360-public-jobs.mjs"), /href:"\.\.\/asistente\/\?vacante=/);
  assert.match(vacancies, /src="\.\.\/assets\/logo-oficial\.svg"/);
  assert.match(read("assets/cl360-board-legacy.mjs"), /cl360_jobs\?select=.*status=eq\.active/);
  assert.match(read("asistente/index.html"), /href="\.\.\/vacantes\/#vacantes"/);
});
test("historic applicant fragments preserve query and prefix on Cloudflare and Pages", () => {
  for (const site of ["https://conexionlaboral360.app/", "https://rujumagil.github.io/Conexionlaboral360/"]) {
    for (const hash of ["#vacantes", "#otras-areas", "#postulacion", "#formulario", "#contacto"]) {
      const url = new URL("?utm_source=facebook" + hash, site);
      const hits = [];
      runInNewContext(redirect, { URL, location: { href: url.href, hash, search: url.search, replace: value => hits.push(value) } });
      assert.deepEqual(hits, [new URL("vacantes/?utm_source=facebook" + hash, site).href]);
    }
  }
});
test("commercial anchors stay on the current page", () => {
  for (const hash of ["", "#inicio", "#contenido", "#flujo", "#demo", "#proceso", "#resultados", "#agentes", "#prueba", "#preguntas", "#https://example.invalid"]) {
    runInNewContext(redirect, { URL, location: { href: "https://conexionlaboral360.app/" + hash, hash, search: "", replace: () => assert.fail(hash) } });
  }
  for (const [, id] of home.matchAll(/href="#([^"]+)"/g)) assert.ok(home.includes('id="' + id + '"'), id);
});

test("six human images have same-site paths, alt text and optimized WebP bytes",()=>{
 assert.equal((home.match(/<h1\b/g)??[]).length,1);
 assert.ok((home.match(/<h2\b/g)??[]).length>=7);
 for(const name of ["tablero","candidatos","agenda","mensajes","seguimientos","reportes"]){
  const path="assets/portada-v2/equipo-"+name+".webp";
  assert.ok([...home.matchAll(/<img\b[^>]*>/g)].some(([tag])=>tag.includes(path)&&/alt="[^"]+"/.test(tag)),path);
  const bytes=readFileSync(new URL("../"+path,import.meta.url));
  assert.equal(bytes.toString("ascii",0,4),"RIFF");
  assert.equal(bytes.toString("ascii",8,12),"WEBP");
  assert.ok(bytes.byteLength<155000,path);
 }
 assert.equal((home.match(/fetchpriority="high"/g)??[]).length,1);
});

test("ARM tools and executive dashboard are described without promising autonomous selection", () => {
  assert.match(home, /ARM de reclutamiento/);
  for (const tool of ["Gestión de candidatos", "Apoyo general de reclutamiento", "Agenda de entrevistas", "tablero ejecutivo"]) {
    assert.ok(home.includes(tool), tool);
  }
  assert.match(home, /según el plan, los permisos y los canales conectados/);
  assert.match(home, /no hay rechazos automáticos/);
  assert.match(home, /seguimientos vencidos/i);
  assert.match(home, /pantallas de abajo muestran ejemplos/);
  assert.match(home, /No se ofrece WhatsApp como conexión inmediata/);
});

function flowHarness({ reduced = false } = {}) {
  const timeouts = new Map();
  let sequence = 0, intersect, onClick, onVisibility;
  const steps = Array.from({length: 4}, () => {
    const attr = new Map();
    return { attr, setAttribute: (k,v) => attr.set(k,v), removeAttribute: k => attr.delete(k) };
  });
  const button = { hidden: true, textContent: "Reproducir flujo", addEventListener: (_, cb) => { onClick = cb; } };
  const flow = { dataset: {}, querySelectorAll: () => steps, querySelector: () => button };
  const doc = { hidden:false, querySelector: () => flow, addEventListener: (_, cb) => { onVisibility = cb; } };
  class Observer { constructor(cb){ intersect=cb; } observe() {} disconnect(){ intersect=null; } }
  runInNewContext(read("assets/cl360-agentic-flow.js"), {
    document: doc, window: { IntersectionObserver: Observer, matchMedia: () => ({matches: reduced}) }, IntersectionObserver: Observer,
    setTimeout: cb => { timeouts.set(++sequence,cb); return sequence; },
    clearTimeout: n => timeouts.delete(n),
  });
  return {
    button, flow, timeouts, current: () => steps.findIndex(x => x.attr.get("aria-current") === "step"),
    visible: () => intersect?.([{isIntersecting:true}]),
    click: () => onClick(), background: () => { doc.hidden = true; onVisibility(); },
    tick: () => { const next=timeouts.entries().next().value; if(next){timeouts.delete(next[0]);next[1]();} },
  };
}

test("the illustrated flow demonstrates four benefits and no live action", () => {
  assert.equal((home.match(/data-flow-step/g) ?? []).length, 4);
  assert.match(home,/RH revisa y decide/);
  assert.match(home,/No solicita datos ni envía mensajes/);
  assert.doesNotMatch(read("assets/cl360-agentic-flow.js"), /fetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
});

test("the graphic plays once on view, lets visitors pause and replay, and preserves the stage", () => {
  const h=flowHarness();
  assert.equal(h.button.hidden,false);
  assert.equal(h.current(),-1);
  h.visible(); assert.equal(h.current(),0);
  h.tick(); assert.equal(h.current(),1);
  h.click(); assert.equal(h.timeouts.size,0);
  assert.equal(h.current(),1); assert.equal(h.button.textContent,"Continuar flujo");
  h.click(); h.tick(); h.tick(); h.tick();
  assert.equal(h.current(),3); assert.equal(h.button.textContent,"Repetir flujo");
  h.visible(); assert.equal(h.timeouts.size,0);
  h.click(); assert.equal(h.current(),0);
  h.background(); assert.equal(h.timeouts.size,0);
});

test("prefers reduced motion never autoplays the illustration", () => {
  const h=flowHarness({reduced:true});
  h.visible(); assert.equal(h.current(),-1); assert.equal(h.timeouts.size,0);
  h.click(); assert.equal(h.current(),0);
  assert.match(read("assets/cl360-commercial.css"), /prefers-reduced-motion:reduce.*animation:none/);
});

test("three fictional result charts use local WebP only",()=>{
 for(const key of ["embudo","asistencia","vacantes"]){
  const path="assets/portada-v2/cristal-"+key+".webp";
  assert.ok(home.includes(path),path);
  assert.equal(readFileSync(new URL("../"+path,import.meta.url)).toString("ascii",8,12),"WEBP");
 }
 assert.match(home,/no representan resultados garantizados/);
});

test("the original dashboard simulator remains linked",()=>{
 assert.match(home,/href="demo-tableros\/"/);
 assert.match(home,/tablero del reclutador y el de su líder con expedientes ficticios/);
});


test("commercial homepage presents a complete process, measurable outcomes and a product-first hero", () => {
  for (const stage of ["Captación", "Preentrevista", "Entrevista", "Seguimiento", "Contratación"]) assert.ok(home.includes("<h3>"+stage+"</h3>"));
  assert.equal((home.match(/class="process-node"/g) ?? []).length,5);
  assert.match(home,/class="product-hero CL-home-hero-art"/);
  assert.match(home,/Cifras ficticias/);
  assert.match(home,/Excel o PDF/);
  assert.match(home,/id="resultados"/);
  assert.match(home,/Coordinador/);
});


test("commercial sections use the approved ANDY scene and the new Thay emblem",()=>{
 for(const key of ["andy-en-rh","thay-emblema"]){
  const path="assets/portada-v2/"+key+".webp";
  assert.ok(home.includes(path));
  assert.equal(readFileSync(new URL("../"+path,import.meta.url)).toString("ascii",8,12),"WEBP");
 }
 assert.doesNotMatch(home,/CL360_THAY_Concepto_Reclutamiento|adre-cl-title|CL-agent--adre/);
 const css=read("assets/cl360-commercial.css");
 assert.match(css,/CL-story-row img/);
 assert.match(css,/CL-results-grid/);
});

test("agent section distinguishes internal support, applicant guidance and simulated availability",()=>{
  const section=home.match(/<section[^>]+id="agentes"[\s\S]+?<\/section>/)?.[0]??"";
  assert.match(section,/ANDY <span>Apoyo general de reclutamiento/);
  assert.match(section,/THAY <span>Agente de reclutamiento/);
  assert.match(section,/Para candidatos <small>Vista previa/);
  assert.match(section,/Tu equipo decide quién avanza/);
  assert.match(section,/datos ficticios/);
  assert.match(section,/no se activa ningún chat ni se envían mensajes/);
  assert.equal((section.match(/<details\b/g)??[]).length,2);
  assert.doesNotMatch(section,/<form\b|<input\b|<script\b|<iframe\b|href="https?:/i);
});

test("Thay in marketing links only to a clearly labelled demo",()=>{
  const demo=read("demo-thay/index.html");
  assert.match(home,/href="demo-thay\//);
  assert.match(demo,/Vacante ficticia/);
  assert.match(demo,/No se envían mensajes ni se registra una postulación/);
  assert.match(demo,/connect-src 'none'/);
  assert.doesNotMatch(demo,/<form\b|<textarea\b|<input\b|https?:\/\//i);
});

test("demo requires no registration and existing RH access remains separate",()=>{
 const section=home.match(/<section[^>]*id="prueba"[\s\S]*?<\/section>/)?.[0];
 assert.ok(section);
 assert.equal((home.match(/href="#prueba"/g)||[]).length,1);
 assert.match(home, /href="#prueba">Solicitar prueba de 30 días/);
 assert.match(section, /id="solicitar-prueba" href="saas\/alta\/">Solicitar prueba de 30 días/);
 assert.match(home,/id="solicitar-demo" href="https:\/\/proyectocompas\.app\/diagnostico[^"]+">Solicitar diagnóstico empresarial/);
 assert.match(section, /La activación no es automática/);
 assert.match(section,/datos ficticios/);
 assert.match(section,/30 días desde que activamos tu acceso/);
 assert.match(section,/Sin tarjeta/);
 assert.match(section,/Sin cobros automáticos/);
 assert.deepEqual([...section.matchAll(/href="([^"]+)"/g)].map(match=>match[1]),["saas/alta/","demo-tableros/","crm/?elegir=1"]);
 assert.match(section,/Probar la demo sin registro/);
 assert.match(read("demo-tableros/index.html"),/ENTORNO DEMO · DATOS FICTICIOS/);
 assert.doesNotMatch(section,/diagnóstico|stripe|checkout|<form|supabase|Acceso inmediato/i);
});


test("applicants see the job board before the sales hero and reach visible filters", () => {
  const entry = home.match(/<section id="bolsa"[\s\S]*?<\/section>/)?.[0];
  assert.ok(entry);
  assert.ok(home.indexOf(entry) < home.indexOf('class="hero"'));
  assert.match(entry, /Encuentra tu próximo empleo/);
 assert.match(entry, /role="search"[^>]+action="vacantes\/#vacantes" method="get"/);
 assert.deepEqual([...entry.matchAll(/<input[^>]+name="([^"]+)"/g)].map(x=>x[1]),["q","ubicacion"]);
 assert.match(entry,/type="submit"[^>]+>Buscar vacantes/);
 for(const area of ["Seguridad","Log%C3%ADstica","Producci%C3%B3n"]) assert.ok(entry.includes("vacantes/?area="+area+"#vacantes"));
  assert.doesNotMatch(entry, /#prueba|diagnostico|action="https?:|href="#vacantes"/);
  assert.match(vacancies, /id="job-filters"/);
  assert.match(home, /href="#prueba">Solicitar prueba de 30 días/);
  assert.equal((home.match(/id="bolsa"/g) || []).length, 1);
});


test('employers have a direct CTA to onboarding while the job search stays separate',()=>{
 assert.match(home,/class="button primary" href="saas\/alta\/">Publicar mi vacante/);
 assert.match(home,/<nav aria-label="Navegación móvil"[\s\S]*?href="saas\/alta\/">Publicar mi vacante/);
 assert.match(home,/href="#prueba">Solicitar prueba de 30 días/);
});
