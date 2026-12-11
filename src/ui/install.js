// Installazione come app: su Android/desktop il browser offre il suo pulsante,
// su iPhone si passa dal menu Condividi e quindi lo si spiega.

export function setupInstall() {
  const btn = document.querySelector('#install');
  const help = document.querySelector('#ios-help');
  const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let prompt = null;

  if (!installed && ios) btn.hidden = false;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    btn.hidden = false;
  });
  window.addEventListener('appinstalled', () => (btn.hidden = true));
  btn.addEventListener('click', async () => {
    if (!prompt) return help.showModal();
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    prompt = null;
    if (outcome === 'accepted') btn.hidden = true;
  });

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {}); // senza HTTPS non parte: si gioca online
  }
}
