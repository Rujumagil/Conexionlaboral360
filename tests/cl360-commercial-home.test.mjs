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
  for (const hash of ["", "#inicio", "#contenido", "#flujo", "#demo", "#preguntas", "#https://example.invalid"]) {
    runInNewContext(redirect, { URL, location: { href: "https://conexionlaboral360.app/" + hash, hash, search: "", replace: () => assert.fail(hash) } });
  }
  for (const [, id] of home.matchAll(/href="#([^"]+)"/g)) assert.ok(home.includes('id="' + id + '"'), id);
});

test("human photography loads from the same site with alt text and an accessible section outline", () => {
  assert.equal((home.match(/<h1\b/g) ?? []).length, 1);
  assert.equal((home.match(/<h2[^>]*class="sr-only"/g) ?? []).length, 4);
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
  assert.match(home, /Seguimientos vencidos/);
  assert.match(home, /Vista ilustrativa/);
  assert.match(home, /No se ofrece WhatsApp como conexión inmediata/);
});
