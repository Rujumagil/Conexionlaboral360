/* Preserve only campaign tags when entering the application assistant. */
(() => {
  "use strict";
  const current = new URL(location.href);
  const target = new URL("../asistente/", current);
  const extra = new URLSearchParams();
  for (const key of ["utm_source","utm_medium","utm_campaign","utm_content","utm_term"]) {
    const values = current.searchParams.getAll(key);
    if (values.length === 1 && /^[A-Za-z0-9_.-]{1,100}$/.test(values[0])) extra.set(key, values[0]);
  }
  // Do not propagate contact-routing flags, click identifiers, or other arbitrary URL data.
  window.cl360CarryVacancyAttribution = anchor => {
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (!href) return;
    const url = new URL(href, current);
    if (url.origin !== current.origin || url.pathname !== target.pathname) return;
    for (const [key,value] of extra) if (!url.searchParams.has(key)) url.searchParams.set(key,value);
    if (extra.size) anchor.setAttribute("href", url.pathname + url.search + url.hash);
  };
  for (const a of document.querySelectorAll('a[href^="../asistente/"]')) window.cl360CarryVacancyAttribution(a);
})();
