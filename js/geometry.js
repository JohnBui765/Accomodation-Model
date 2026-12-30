// geometry.js: measurements of the house worked out from the layout.
//
// The house frame used everywhere: x runs across the lot from the neighbour
// wall (0) to the side-road wall (lot width); y runs back from the highway (0)
// to the back wall (lot depth); z is height above the ground floor. All metres.

import { L } from './state.js';
import { ELEC, WATER } from './data.js';
import { r2, norm360, unionIv, subIv } from './util.js';

export const TH = {front:0.2, back:0.2, road:0.2, party:0.12};  // outside wall thickness, inward from the lot edge
export const SLAB = 0.12;                                       // floor slab thickness
export const IW = 0.1;                                          // inside wall thickness

export const nF = () => L.storeys.length;                       // number of storeys (3)
export const E = f => { let z = 0; for (let i = 0; i < f && i < L.storeys.length; i++) z += L.storeys[i].h; return z; };  // floor level
export const H = f => f < nF() ? L.storeys[f].h : 0;           // floor-to-floor height
export const Wd = () => L.site.lotWidth;
export const Dp = () => L.site.lotDepth;
export const sx = () => L.site.sideRoad === 'left' ? -1 : 1;    // mirrors the house when the side road is on the left

// Which way the highway facade faces, from the reading the user trusts.
export function faceDeg(){
  const s = L.site;
  if (s.sunFrom === 'side') return norm360(s.sideRoad === 'left' ? s.sideBearing - 90 : s.sideBearing + 90);
  return norm360(s.frontBearing);
}
export const roadBearing = () => norm360(faceDeg() + (L.site.sideRoad === 'left' ? 90 : -90));

export const roomsOn = f => L.rooms.filter(r => r.f === f);
export const isTerrace = r => !!r && r.use === 'terrace';
export function roomAt(f, x, y){
  return roomsOn(f).filter(r => x >= r.x - 1e-6 && x <= r.x + r.w + 1e-6 && y >= r.y - 1e-6 && y <= r.y + r.d + 1e-6)
    .sort((a, b) => a.w * a.d - b.w * b.d)[0] || null;
}
export const stairRect = s => ({x:s.x, y:s.y, w:s.w, d:s.type === 'spiral' ? s.w : s.d});
export const voidsFor = f => L.stairs.filter(s => s.f === f - 1).map(stairRect);   // holes in the slab of floor f

// Keep a room, opening or stair inside the lot and the right way round.
export function tidy(o, kind){
  const W = Wd(), D = Dp();
  if (kind === 'room' || kind === 'stair'){
    o.w = r2(Math.max(0.3, Math.min(W, o.w))); if (kind === 'stair' && o.type === 'spiral') o.d = o.w;
    o.d = r2(Math.max(0.3, Math.min(D, o.d)));
    o.x = r2(Math.max(0, Math.min(W - o.w, o.x))); o.y = r2(Math.max(0, Math.min(D - o.d, o.y)));
  }
  if (kind === 'open'){
    const len = o.wall === 'front' || o.wall === 'back' ? W : D;
    if (o.to < o.from) [o.from, o.to] = [o.to, o.from];
    o.from = r2(Math.max(0, Math.min(len - 0.1, o.from))); o.to = r2(Math.max(o.from + 0.1, Math.min(len, o.to)));
    if (o.top < o.sill) [o.sill, o.top] = [o.top, o.sill];
    o.sill = r2(Math.max(0, o.sill)); o.top = r2(Math.max(o.sill + 0.2, o.top));
  }
  return o;
}

// One edge of a room as a line. ax 'h' = constant y (runs along x); 'v' = constant x.
export function edgeLine(r, e){
  if (e === 'front') return {ax:'h', c:r.y, a0:r.x, a1:r.x + r.w};
  if (e === 'back') return {ax:'h', c:r.y + r.d, a0:r.x, a1:r.x + r.w};
  if (e === 'party') return {ax:'v', c:r.x, a0:r.y, a1:r.y + r.d};
  return {ax:'v', c:r.x + r.w, a0:r.y, a1:r.y + r.d};
}

// Inside walls of floor f: every edge of a room that "has its own walls",
// joined up, minus the lot edges (outside walls) and minus the doors.
export function intWalls(f){
  const W = Wd(), D = Dp(), lines = new Map(), cuts = new Map(), doors = [];
  const key = (ax, c) => ax + ':' + c.toFixed(3);
  roomsOn(f).filter(r => r.walls).forEach(r => {
    ['front','back','party','road'].forEach(e => {
      const l = edgeLine(r, e);
      if (l.ax === 'h' && (l.c <= 0.001 || l.c >= D - 0.001)) return;
      if (l.ax === 'v' && (l.c <= 0.001 || l.c >= W - 0.001)) return;
      const k = key(l.ax, l.c); if (!lines.has(k)) lines.set(k, {ax:l.ax, c:l.c, iv:[]});
      lines.get(k).iv.push([l.a0, l.a1]);
    });
    (r.doors || []).forEach(dr => {
      const l = edgeLine(r, dr.e), a0 = l.a0 + Math.max(0, dr.at), a1 = Math.min(l.a1, a0 + Math.max(0.3, dr.w));
      if (a1 <= a0) return;
      const k = key(l.ax, l.c); if (!cuts.has(k)) cuts.set(k, []);
      cuts.get(k).push([a0, a1]); doors.push({ax:l.ax, c:l.c, a0, a1, glass:!!dr.glass, room:r.id});
    });
  });
  const segs = [];
  lines.forEach((ln, k) => subIv(unionIv(ln.iv), cuts.get(k) || []).forEach(([a0, a1]) => segs.push({ax:ln.ax, c:ln.c, a0, a1})));
  return {segs, doors};
}

// Wall faces that items can sit against. side +1: the room is on the + side of the face.
export function wallFaces(f){
  const W = Wd(), D = Dp(), out = [];
  if (f >= nF()) return out;
  out.push({ax:'h', c:TH.front, a0:0, a1:W, side:1}, {ax:'h', c:D - TH.back, a0:0, a1:W, side:-1},
           {ax:'v', c:TH.party, a0:0, a1:D, side:1}, {ax:'v', c:W - TH.road, a0:0, a1:D, side:-1});
  intWalls(f).segs.forEach(s => out.push({ax:s.ax, c:s.c - IW/2, a0:s.a0, a1:s.a1, side:-1}, {ax:s.ax, c:s.c + IW/2, a0:s.a0, a1:s.a1, side:1}));
  return out;
}
export function nearestFace(f, x, y, maxD){
  let best = null;
  wallFaces(f).forEach(fc => {
    const along = fc.ax === 'h' ? x : y, across = fc.ax === 'h' ? y : x;
    if (along < fc.a0 - 0.05 || along > fc.a1 + 0.05) return;
    if ((across - fc.c) * fc.side < -0.02) return;     // must be on the room side of the face
    const dd = Math.abs(across - fc.c);
    if (dd <= maxD && (!best || dd < best.dd)) best = Object.assign({dd}, fc);
  });
  return best;
}

// Size of wall-mounted items: [along the wall, out from the wall, height].
export const WALLMOUNT = {socket:[0.14,0.02,0.09], switch:[0.09,0.02,0.09], pump:[0.14,0.02,0.09], ac:[0.85,0.22,0.29], heater:[0.24,0.09,0.34], panel:[0.36,0.1,0.48], meter:[0.3,0.14,0.4]};

// Where a wall-mounted item really sits, flush against the nearest wall.
export function mountPos(p){
  const dims = WALLMOUNT[p.k];
  if (!dims || p.k === 'meter') return {x:p.x, y:p.y, ax:(Math.abs(p.x - Wd()) < 0.4 || p.x < 0.4) ? 'x' : 'y'};
  const fc = nearestFace(p.f, p.x, p.y, 0.45);
  if (!fc) return {x:p.x, y:p.y, ax:'y'};
  const off = fc.c + fc.side * dims[1] / 2;
  return fc.ax === 'h' ? {x:p.x, y:off, ax:'y'} : {x:off, y:p.y, ax:'x'};
}
export function elecZ(p){
  if (p.z != null) return p.z;
  const z = ELEC[p.k] ? ELEC[p.k].z : 0.4, h = H(p.f) - SLAB;
  if (z === 'ceil') return h - 0.04;
  if (z === 'high') return h - 0.45;
  return z;
}
export const waterZ = p => p.z != null ? p.z : (WATER[p.k] ? WATER[p.k].z : 0.5);
export function tankDims(p){ const cap = (p.cap || 1500) / 1000, dia = cap >= 1 ? 1.0 : 0.8; return {dia, len:cap / (Math.PI * dia * dia / 4)}; }
export const floorName = f => f >= 3 ? 'Roof' : (L.storeys[f] || {}).name || `Floor ${f + 1}`;
