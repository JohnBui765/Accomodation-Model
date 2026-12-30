// update.js: registers the service worker and offers updates. Updates are never silent:
// when a new version has downloaded, an "Update ready" message appears and the
// user chooses when to reload.

import { show } from './messages.js';

export function startUpdates(){
  if (!('serviceWorker' in navigator)) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload(); });
  const offer = reg => {
    if (!reg.waiting) return;
    show('update', 'Update ready. Reload when you are ready, your work is saved.', {action:{label:'Reload now', run:() => { reloading = true; reg.waiting.postMessage({type:'SKIP_WAITING'}); }}});
  };
  navigator.serviceWorker.register('sw.js').then(reg => {
    offer(reg);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing; if (!w) return;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(reg); });
    });
    // look for a new version when the app comes back to the front, and every 30 minutes
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 30 * 60 * 1000);
  }).catch(() => { /* offline support unavailable; the app still works online */ });
}
