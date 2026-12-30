// messages.js: calm, plain messages at the top of the app (offline, storage blocked, a file missing...).

import { $, esc } from './util.js';

const shown = new Map();

// show(id, text, {kind:'info'|'warn', action:{label, run}}) – one message per id; showing again replaces it.
export function show(id, text, opt = {}){
  hide(id);
  const el = document.createElement('div');
  el.className = 'msg ' + (opt.kind || 'info');
  el.innerHTML = `<span>${esc(text)}</span>`;
  if (opt.action){ const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = opt.action.label; b.addEventListener('click', opt.action.run); el.appendChild(b); }
  const x = document.createElement('button'); x.className = 'btn sm ghost'; x.setAttribute('aria-label', 'Close message'); x.textContent = '✕'; x.addEventListener('click', () => hide(id)); el.appendChild(x);
  $('messages').appendChild(el); shown.set(id, el);
}
export function hide(id){ const el = shown.get(id); if (el){ el.remove(); shown.delete(id); } }

// A short note in the live region, read out by VoiceOver, for things like "Saved".
export function say(text){ const r = $('live'); r.textContent = ''; setTimeout(() => { r.textContent = text; }, 30); }
