// forms.js: builds the little property forms (number boxes, menus, ticks) from a field list,
// and writes changes back into the layout.
//
// A field is {k, label, type:'num'|'text'|'sel'|'chk', ...}.
//   meas: true   adds a "measured" tick; unticked sizes show orange as placeholders
//   get / set    read or write the value in a special way
//   opts         [[value, label], ...] for menus; num: true stores the menu value as a number

import { esc, r2 } from './util.js';
import { snap, changed } from './state.js';

export const NUM = (k, label, o = {}) => Object.assign({k, label, type:'num', step:0.05}, o);
let uid = 0;

export function formHTML(obj, fields){
  return `<div class="form">${fields.map(fd => {
    const v = fd.get ? fd.get(obj) : obj[fd.k], ph = fd.meas && !(obj.m || {})[fd.k], id = 'f' + (++uid);
    const mk = fd.meas ? `<label class="mk"><input type="checkbox" data-mk="${fd.k}" ${ph ? '' : 'checked'}> measured</label>` : '';
    let inp;
    if (fd.type === 'num') inp = `<input id="${id}" type="number" inputmode="decimal" data-k="${fd.k}" value="${v ?? ''}" step="${fd.step}" ${fd.min != null ? `min="${fd.min}"` : ''} ${fd.max != null ? `max="${fd.max}"` : ''}>`;
    else if (fd.type === 'text') inp = `<input id="${id}" type="text" data-k="${fd.k}" value="${esc(v ?? '')}" maxlength="60">`;
    else if (fd.type === 'sel') inp = `<select id="${id}" data-k="${fd.k}">${fd.opts.map(([a, b]) => `<option value="${esc(a)}" ${String(a) === String(v) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
    else if (fd.type === 'chk') return `<div class="f${fd.wide ? ' wide' : ''}"><span class="flabel">${esc(fd.label)}</span><label class="mk big"><input id="${id}" type="checkbox" data-k="${fd.k}" ${v ? 'checked' : ''}> ${esc(fd.text || '')}</label></div>`;
    return `<div class="f${fd.wide ? ' wide' : ''}${ph ? ' ph' : ''}"><span class="flabel"><label for="${id}">${esc(fd.label)}</label>${mk}</span>${inp}</div>`;
  }).join('')}</div>`;
}

// Listen to the form; after(k) runs after a value is stored (for follow-up fixes).
export function bindForm(el, obj, fields, after){
  el.querySelectorAll('[data-k]').forEach(inp => inp.addEventListener('change', () => {
    const fd = fields.find(f => f.k === inp.dataset.k); if (!fd) return;
    let v = fd.type === 'num' ? parseFloat(inp.value) : fd.type === 'chk' ? inp.checked : inp.value;
    if (fd.type === 'num' && !Number.isFinite(v)){ changed({}); return; }   // empty or not a number: put the old value back
    if (fd.type === 'num' && fd.min != null) v = Math.max(fd.min, v);
    if (fd.type === 'num' && fd.max != null) v = Math.min(fd.max, v);
    if (fd.type === 'sel' && fd.num) v = +v;
    snap();
    if (fd.set) fd.set(obj, v); else obj[fd.k] = fd.type === 'num' ? r2(v) : v;
    if (after) after(fd.k);
    changed({});
  }));
  el.querySelectorAll('[data-mk]').forEach(inp => inp.addEventListener('change', () => { snap(); obj.m = obj.m || {}; obj.m[inp.dataset.mk] = inp.checked; changed({}); }));
}
