"use strict";
const flow = document.querySelector("[data-agentic-flow]");
if (flow) {
  const steps = [...flow.querySelectorAll("[data-flow-step]")];
  const button = flow.querySelector("[data-flow-play]");
  if (steps.length > 1 && button) {
    let cursor = -1;
    let timer = null;
    let autoStarted = false;
    const prefersStill = window.matchMedia("(prefers-reduced-motion: reduce)");
    let observer;
    function show(index) {
      cursor = index;
      steps.forEach((step, i) => {
        if (i === index) step.setAttribute("aria-current", "step");
        else step.removeAttribute("aria-current");
      });
    }
    function pause(label) {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      flow.dataset.playing = "false";
      button.textContent = label;
    }
    function advance() {
      if (cursor === steps.length - 1) {
        pause("Repetir flujo");
        return;
      }
      show(cursor + 1);
      timer = setTimeout(advance, 2300);
    }
    function start() {
      if (timer !== null) return;
      autoStarted = true;
      observer?.disconnect();
      if (cursor === steps.length - 1) cursor = -1;
      flow.dataset.playing = "true";
      button.textContent = "Pausar flujo";
      if (cursor === -1) advance();
      else timer = setTimeout(advance, 2300);
    }
    button.hidden = false;
    button.addEventListener("click", () => {
      if (timer === null) start();
      else pause("Continuar flujo");
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && timer !== null) pause("Continuar flujo");
    });
    prefersStill.addEventListener?.("change", event => {
      if (event.matches && timer !== null) pause("Continuar flujo");
    });
    if (!prefersStill.matches && "IntersectionObserver" in window) {
      observer = new IntersectionObserver(entries => {
        if (!autoStarted && !prefersStill.matches && !document.hidden &&
            entries.some(entry => entry.isIntersecting)) start();
      }, { threshold: 0.45 });
      observer.observe(flow);
    }
  }
}
