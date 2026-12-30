// migrate.js: checks a layout and upgrades older formats, so saved work is never lost.
//
// Every saved layout carries `v`, the format version. When the format changes,
// add a step to STEPS that turns version n into n + 1. Old files then upgrade
// themselves on first load.

import { SCHEMA } from './config.js';
import { clone, num } from './util.js';

const STEPS = {
  // 1 → 2: files from the first Claude page. Remove working values that were
  // saved by mistake (_len) and make sure every number really is a number.
  1(o){
    (o.elec?.pts || []).forEach(p => delete p._len);
    return o;
  }
};

const NUMS = {rooms:['x','y','w','d'], openings:['from','to','sill','top'], stairs:['x','y','w','d','turn','wd'], furn:['x','y','rot','w','d','h']};

// Check, repair and upgrade a layout. Throws a plain-English error if it isn't one.
export function migrate(input, DEFAULT){
  if (!input || typeof input !== 'object' || !Array.isArray(input.rooms) || !input.site || !Array.isArray(input.storeys))
    throw new Error('This is not a house layout.');
  let o = clone(input);
  let v = num(o.v, 1);
  if (v > SCHEMA) throw new Error('This layout was saved by a newer version of the app. Update the app first.');
  while (v < SCHEMA){ o = (STEPS[v] || (x => x))(o); v++; }
  o.v = SCHEMA;

  const d = clone(DEFAULT);
  o.site = Object.assign({}, d.site, o.site); o.site.m = o.site.m || {};
  o.elec = Object.assign({}, d.elec, o.elec || {}); o.water = Object.assign({}, d.water, o.water || {});
  ['openings','stairs','furn'].forEach(k => { if (!Array.isArray(o[k])) o[k] = []; });
  if (!Array.isArray(o.elec.pts)) o.elec.pts = [];
  if (!Array.isArray(o.elec.circuits)) o.elec.circuits = [];
  if (!Array.isArray(o.water.pts)) o.water.pts = [];
  while (o.storeys.length < 3) o.storeys.push(clone(d.storeys[o.storeys.length]));
  o.storeys = o.storeys.slice(0, 3);
  o.storeys.forEach((s, i) => { s.h = Math.min(7, Math.max(2.2, num(s.h, d.storeys[i].h))); s.m = s.m || {}; });
  for (const [list, keys] of Object.entries(NUMS)) o[list].forEach(it => { keys.forEach(k => { if (it[k] != null) it[k] = num(it[k], 0); }); if (list !== 'furn') it.m = it.m || {}; });
  o.rooms.forEach(r => { r.doors = Array.isArray(r.doors) ? r.doors : []; r.f = Math.min(2, Math.max(0, num(r.f, 0))); });
  ['lotWidth','lotDepth','frontBearing','sideBearing','nbStoreys'].forEach(k => { o.site[k] = num(o.site[k], d.site[k]); });
  // ids must be unique, or selecting one item would select another
  ['rooms','openings','stairs','furn'].forEach(k => dedupe(o[k]));
  dedupe(o.elec.pts); dedupe(o.water.pts);
  return o;
}
function dedupe(arr){ const seen = new Set(); arr.forEach((it, i) => { if (!it.id || seen.has(it.id)) it.id = (it.id || 'x') + '_' + i; seen.add(it.id); }); }
