(() => {
  'use strict';
  const panel = document.getElementById('cl360-install');
  const button = document.getElementById('cl360-install-button');
  const help = document.getElementById('cl360-install-help');
  if (!panel || !button || !help) return;
  const display = window.matchMedia('(display-mode: standalone)');
  const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => display.matches || navigator.standalone === true;
  let prompt = null;
  let installedThisPage = false;
  const sync = () => { panel.hidden = standalone() || installedThisPage; };
  const explain = (text) => { help.textContent = text; help.hidden = false; };
  display.addEventListener?.('change', sync);
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    prompt = event;
    sync();
  });
  window.addEventListener('appinstalled', () => {
    installedThisPage = true;
    prompt = null;
    sync();
  });
  button.addEventListener('click', async () => {
    if (standalone() || installedThisPage) return sync();
    if (!prompt) {
      explain(ios
        ? 'Abre esta página en Safari, toca Compartir → Agregar a pantalla de inicio y activa Abrir como app web si aparece.'
        : 'En Chrome, abre el menú ⋮ y elige Instalar aplicación o Agregar a pantalla principal. Si estás dentro de otra app, abre esta página en Chrome primero.');
      return;
    }
    const install = prompt;
    prompt = null;
    button.disabled = true;
    try {
      await install.prompt();
      const choice = await install.userChoice;
      if (!installedThisPage && !standalone()) explain(choice?.outcome === 'accepted'
        ? 'Instalación solicitada. Confirma en tu dispositivo y busca CL360 en la pantalla de inicio.'
        : 'Puedes instalar CL360 cuando quieras desde el menú de tu navegador.');
    } catch {
      explain('Abre el menú de Chrome y elige Instalar aplicación o Agregar a pantalla principal.');
    } finally {
      button.disabled = false;
      sync();
    }
  });
  sync();
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    const scope = new URL('./', location.href);
    navigator.serviceWorker.register(new URL('sw.js', scope), {scope:scope.href})
      .catch(() => { /* Browser installation help remains available. */ });
  }
})();
