/* Keep historical applicant links usable after the public homepage changes. */
"use strict";
const applicantAnchors = new Set(["#vacantes", "#otras-areas", "#postulacion", "#formulario", "#contacto"]);
if (applicantAnchors.has(location.hash)) {
  const target = new URL("./vacantes/", location.href);
  target.search = location.search;
  target.hash = location.hash;
  location.replace(target.href);
}
