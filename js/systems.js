// systems.js: the electric and water calculations, and the routes cables and pipes take.
// Pure maths on the layout; the 3D view draws the same routes.
//
// Electric: 230 V single phase. Current = power ÷ (230 V × power factor).
// Water: pressure at a tap = height of the tank above it − pipe friction.
// Friction uses the Hazen–Williams formula for plastic (PPR) pipe, plus 30% for bends.

import { L } from './state.js';
import { ELEC, WATER, CABLE_A, CIRC_COLORS, PIPE_ID } from './data.js';
import { plen } from './util.js';
import { E, H, nF, SLAB, Wd, mountPos, elecZ, waterZ, tankDims } from './geometry.js';

/* ================= routes ================= */

// Cable from a point up to the ceiling, across to above the panel, then down into it.
// Each circuit runs a few centimetres apart (ci) so the colours don't overlap.
export function elecRoute(p, panel, ci){
  const off = ci * 0.035;
  const pz = E(p.f) + elecZ(p), ceil = E(p.f) + H(p.f) - SLAB - 0.06 - off * 0.3;
  const P = mountPos(p), Pp = mountPos(panel);
  const px = Pp.x + (Pp.ax === 'y' ? off - 0.18 : 0), py = Pp.y + (Pp.ax === 'x' ? off - 0.18 : 0), pzp = E(panel.f) + elecZ(panel) + 0.24;
  const pts = [[P.x, P.y, pz]];
  if (Math.abs(pz - ceil) > 0.01) pts.push([P.x, P.y, ceil]);
  pts.push([px, P.y, ceil], [px, py, ceil], [px, py, pzp]);
  return pts;
}

// Supply pipes run from the tank across the roof to the riser, down the riser to
// each floor, then low along the floor to each tap. Drains fall to the soil stack.
export function waterRoutes(){
  const w = L.water, out = {supply:[], pumped:null, drains:[], stack:null};
  const tank = w.pts.find(p => p.k === 'tank'); if (!tank) return out;
  const top = E(nF()), outletZ = E(tank.f) + (tank.stand ?? 0.8), rx = w.riserX, ry = w.riserY;
  w.pts.filter(p => WATER[p.k] && WATER[p.k].q).forEach(p => {
    const fz = E(p.f), low = fz + 0.25, tz = fz + waterZ(p);
    const main = [[tank.x, tank.y, outletZ], [tank.x, tank.y, top + 0.15], [rx, tank.y, top + 0.15], [rx, ry, top + 0.15], [rx, ry, low]];
    const branch = [[rx, ry, low], [p.x, ry, low], [p.x, p.y, low], [p.x, p.y, tz]];
    out.supply.push({p, main, branch, Lm:plen(main), Lb:plen(branch), dz:outletZ - tz});
  });
  const mains = w.pts.find(p => p.k === 'mains'), pump = w.pts.find(p => p.k === 'pump');
  if (mains && pump){
    const td = tankDims(tank), inlet = outletZ + td.dia, ix = tank.x + td.len/2 - 0.1;
    const pts = [[mains.x, mains.y, E(mains.f) + 0.3], [mains.x, mains.y, 0.2], [pump.x, mains.y, 0.2], [pump.x, pump.y, 0.2],
      [rx + 0.08, pump.y, 0.2], [rx + 0.08, ry + 0.06, 0.2], [rx + 0.08, ry + 0.06, top + 0.3], [ix, ry + 0.06, top + 0.3], [ix, tank.y, top + 0.3], [ix, tank.y, inlet]];
    out.pumped = {pts, L:plen(pts.slice(3)), lift:inlet - 0.2, inlet, mainsZ:E(mains.f) + 0.3};
  }
  const drained = w.pts.filter(p => ['sink','basin','shower','wc','washer','drain'].includes(p.k));
  drained.forEach(p => {
    const fz = E(p.f) - (p.f === 0 ? 0.25 : 0.2);
    out.drains.push([[p.x, p.y, E(p.f) + Math.min(0.3, waterZ(p))], [p.x, p.y, fz], [w.stackX, p.y, fz], [w.stackX, w.stackY, fz]]);
  });
  if (drained.length){
    const topf = Math.max(...drained.map(p => p.f));
    out.stack = [[w.stackX, w.stackY, E(topf) + 0.4], [w.stackX, w.stackY, -0.3], [Wd() + 0.6, w.stackY, -0.3]];
  }
  return out;
}

/* ================= electric ================= */
export const LEN = new Map();   // cable length (m) from the panel to each point, by id

export function elecCalc(){
  const ev = L.elec, panel = ev.pts.find(p => p.k === 'panel');
  const res = {circuits:[], warn:[], total:0, peakA:0, connA:0, panel};
  LEN.clear();
  ev.circuits.forEach((c, ci) => {
    const pts = ev.pts.filter(p => p.c === c.id);
    let W = 0, I = 0, Lmax = 0;
    pts.forEach(p => {
      const pf = (ELEC[p.k] && ELEC[p.k].pf) || 1, watts = Math.max(0, +p.W || 0);
      W += watts; I += watts / (230 * pf);
      if (panel){ const len = plen(elecRoute(p, panel, ci)); LEN.set(p.id, len); Lmax = Math.max(Lmax, len); }
    });
    const amp = CABLE_A[c.mm] || 16, Id = I * (c.div ?? 1);
    const vd = Lmax ? 2 * Lmax * I * 0.0175 / c.mm / 230 * 100 : 0;     // copper, out and back
    const issues = [];
    let st = 'ok';
    const worse = s => { if (s === 'bad' || st === 'ok') st = s; };
    if (c.A > amp){ issues.push(`The ${c.A} A breaker is bigger than a ${c.mm} mm² cable can safely carry (about ${amp} A).`); worse('bad'); }
    if (Id > c.A){ issues.push(`Likely use (${Id.toFixed(1)} A) is above the ${c.A} A breaker, so it would trip.`); worse('bad'); }
    else if (I > c.A){ issues.push(`With everything on at once (${I.toFixed(1)} A) the breaker would trip.`); worse('warn'); }
    else if (I > 0.8 * c.A){ issues.push(`Everything on at once uses ${Math.round(I / c.A * 100)}% of the breaker.`); worse('warn'); }
    if (vd > 5){ issues.push(`Voltage drop to the farthest point is about ${vd.toFixed(1)}%, above 5%. A thicker cable would help.`); worse('bad'); }
    else if (vd > 3){ issues.push(`Voltage drop to the farthest point is about ${vd.toFixed(1)}%.`); worse('warn'); }
    res.circuits.push({c, ci, pts, W, I, Id, amp, Lmax, vd, st, issues, color:CIRC_COLORS[ci % CIRC_COLORS.length]});
    res.total += W; res.connA += I; res.peakA += Id;
  });
  const orphan = ev.pts.filter(p => !['panel','meter'].includes(p.k) && !ev.circuits.some(c => c.id === p.c));
  if (orphan.length) res.warn.push(`${orphan.length} item${orphan.length > 1 ? 's are' : ' is'} not on any circuit.`);
  if (!panel) res.warn.push('There is no breaker panel. Add one so cable lengths can be worked out.');
  res.mainSt = res.peakA > ev.mainA ? 'bad' : res.peakA > 0.8 * ev.mainA ? 'warn' : 'ok';
  return res;
}

/* ================= water ================= */
// Head lost to friction (m) for flow q (litres a second) along Lm metres of pipe size dmm.
export const friction = (Lm, q, dmm) => {
  const d = PIPE_ID[dmm] || 0.0162, Q = q / 1000;
  return q > 0 ? 10.67 * Lm * 1.3 * Math.pow(Q, 1.852) / (Math.pow(150, 1.852) * Math.pow(d, 4.87)) : 0;
};
const bar = m => m * 0.0981;    // metres of water → bar

export function waterCalc(){
  const w = L.water, R = waterRoutes(), res = {fix:[], warn:[], R};
  const tank = w.pts.find(p => p.k === 'tank');
  if (!tank){ res.warn.push('There is no water tank. Add one on the roof to work out pressures.'); return res; }
  res.tank = tank; res.outletZ = E(tank.f) + (tank.stand ?? 0.8);
  const qAll = R.supply.reduce((s, r) => s + WATER[r.p.k].q, 0);
  R.supply.forEach(r => {
    const q = WATER[r.p.k].q;
    const alone = r.dz - friction(r.Lm, q, w.mainD) - friction(r.Lb, q, w.branchD);
    const busy = r.dz - friction(r.Lm, Math.max(q, qAll * 0.4), w.mainD) - friction(r.Lb, q, w.branchD);
    const need = r.p.k === 'shower' && r.p.heated ? 0.4 : r.p.k === 'shower' ? 0.3 : r.p.k === 'wc' ? 0.1 : 0.2;
    const st = bar(busy) < need * 0.6 || alone <= 0 ? 'bad' : bar(busy) < need ? 'warn' : 'ok';
    res.fix.push({p:r.p, q, static:bar(r.dz), alone:bar(alone), busy:bar(busy), need, st, len:r.Lm + r.Lb});
  });
  const people = w.people || 4;
  res.use = people * 120; res.days = (tank.cap || 1500) / res.use; res.massKg = (tank.cap || 1500) + 60;
  if (R.pumped){
    res.pumpNeed = R.pumped.lift + friction(R.pumped.L, w.pumpLps, w.mainD);
    res.pumpOk = res.pumpNeed < w.pumpHead * 0.8;
    res.mainsHead = w.mainsBar * 10.2; res.mainsLift = R.pumped.inlet - R.pumped.mainsZ;
    res.fillMin = (tank.cap || 1500) / (w.pumpLps * 60);
  } else res.warn.push('Add a city water meter and a pump to check how the tank gets filled.');
  return res;
}
