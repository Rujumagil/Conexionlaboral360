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
  assert.doesNotMatch(home, /<form\b|type="tel"|tel:|wa\.me|supabase\.co|cl360_jobs|Astrid/);
  assert.match(home, /datos ficticios/);
  assert.match(home, /Las decisiones siguen en manos de las personas/);
});
test("sales links go only to Compás diagnostic with attribution", () => {
  const links = [...home.matchAll(/href="(https:\/\/proyectocompas\.app\/diagnostico\?[^"]+)"/g)]
    .map(match => new URL(match[1].replaceAll("&amp;", "&")));
  assert.equal(links.length, 2);
  for (const url of links) {
    assert.equal(url.pathname, "/diagnostico");
    assert.equal(url.searchParams.get("utm_source"), "conexionlaboral360");
    assert.equal(url.searchParams.get("utm_medium"), "referral");
    assert.equal(url.searchParams.get("utm_campaign"), "reclutamiento_inteligente");
  }
});
test("separate applicant and recruiter routes and both privacy notices remain", () => {
  assert.match(home, /href="vacantes\/#vacantes"/);
  assert.match(home, /href="crm\/"/);
  assert.match(home, /href="aviso-candidatos\.html"/);
  assert.match(home, /href="https:\/\/proyectocompas\.app\/privacidad"/);
  assert.match(vacancies, /href="\.\.\/asistente\/\?vacante=/);
  assert.match(vacancies, /src="\.\.\/assets\/logo-oficial\.svg"/);
  assert.match(vacancies, /cl360_jobs\?select=.*status=eq\.active/);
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
  for (const hash of ["", "#inicio", "#contenido", "#flujo", "#demo", "#proceso", "#resultados", "#agentes", "#preguntas", "#https://example.invalid"]) {
    runInNewContext(redirect, { URL, location: { href: "https://conexionlaboral360.app/" + hash, hash, search: "", replace: () => assert.fail(hash) } });
  }
  for (const [, id] of home.matchAll(/href="#([^"]+)"/g)) assert.ok(home.includes('id="' + id + '"'), id);
});

test("human photography loads from the same site with alt text and an accessible section outline", () => {
  assert.equal((home.match(/<h1\b/g) ?? []).length, 1);
  assert.equal((home.match(/<h2[^>]*class="sr-only"/g) ?? []).length, 0);
  assert.ok((home.match(/<h2\b/g) ?? []).length >= 7);
  for (const path of ["assets/cl360-rh-colaboracion.webp", "assets/cl360-rh-equipo.webp"]) {
    const tag = [...home.matchAll(/<img\b[^>]*>/g)].find(([value]) => value.includes(path));
    assert.ok(tag && /alt="[^"]+"/.test(tag[0]), path);
    const bytes = readFileSync(new URL("../" + path, import.meta.url));
    assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
    assert.equal(bytes.subarray(8, 12).toString(), "WEBP");
    assert.ok(bytes.length < 230000, "large photo: " + path);
  }
});

test("ARM tools and executive dashboard are described without promising autonomous selection", () => {
  assert.match(home, /ARM de reclutamiento/);
  for (const tool of ["Gestión de candidatos", "Agentes de IA bajo supervisión", "Agenda y seguimiento", "Tablero ejecutivo"]) {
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

test("the three remaining illustrated tools retain replaceable local artwork", () => {
  const images = [...home.matchAll(/<img src="(assets\/cl360-tools\/(?:candidatos|andy|agenda)\.svg)" width="960" height="540" loading="lazy" decoding="async" alt="([^"]+)">/g)];
  assert.equal(images.length, 3);
  assert.equal(new Set(images.map(match => match[1])).size, 3);
  for (const [, path, alt] of images) {
    const mockup = read(path);
    assert.match(alt, /^Vista ilustrativa/);
    assert.match(mockup, /viewBox="0 0 960 540"/);
    assert.match(mockup, /ILUSTRACIÓN/);
    assert.doesNotMatch(mockup, /<script\b|<foreignObject\b|\bhref=/i);
    assert.ok(Buffer.byteLength(mockup) < 14000, path);
  }
  assert.match(read("assets/cl360-commercial.css"), /\.tool-visual\{aspect-ratio:16\/9/);
});

test("the dashboard gallery uses the two fictional-data demo captures and links to the live simulator", () => {
  assert.match(home, /Capturas de la demo interactiva/);
  assert.match(home, /Las empresas, las cifras y los expedientes son ficticios/);
  assert.match(home, /href="demo-tableros\/"/);
  for (const role of ["reclutador", "lider"]) {
    const path = "assets/cl360-tools/tablero-" + role + ".webp";
    const tag = [...home.matchAll(/<img\b[^>]*>/g)].find(([value]) => value.includes(path));
    assert.ok(tag && /alt="Captura de la demo/.test(tag[0]), path);
    const bytes = readFileSync(new URL("../" + path, import.meta.url));
    assert.equal(bytes.subarray(8, 12).toString(), "WEBP");
    assert.ok(bytes.length < 100000, path);
  }
});


test("commercial homepage presents a complete process, measurable outcomes and a product-first hero", () => {
  for (const stage of ["Captación", "Preentrevista", "Entrevista", "Seguimiento", "Contratación"]) assert.ok(home.includes("<h3>"+stage+"</h3>"));
  assert.equal((home.match(/class="process-node"/g) ?? []).length,5);
  assert.match(home,/class="product-hero"/);
  assert.match(home,/Cifras ficticias/);
  assert.match(home,/Excel o PDF/);
  assert.match(home,/id="resultados"/);
  assert.match(home,/Coordinador/);
});


test("product mockups preserve original artwork in laptops and tablets", () => {
  assert.equal((home.match(/class="device-screen"/g) ?? []).length, 6);
  assert.equal((home.match(/class="device-base"/g) ?? []).length, 2);
  assert.match(home,/class="device device-laptop device-hero"/);
  assert.equal((home.match(/class="device device-tablet"/g) ?? []).length, 4);
  const css=read("assets/cl360-commercial.css");
  assert.match(css,/\.dashboard-shot \.device-screen img\{[^}]*object-fit:contain/);
  assert.match(css,/\.tool-visual \.device-screen img\{[^}]*object-fit:contain/);
  assert.match(css,/\.device-base:before/);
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
