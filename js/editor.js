// editor.js: the "Edit plan" screen. Draws the floor plan as SVG, lets you select,
// drag, resize, add and delete things, and shows the property form for the selection.

import { L, V, hub, snap, changed, findSel, LISTS, PREF, nextId, canUndo, canRedo } from './state.js';
import { FURN, ELEC, WATER, USES, CIRC_COLORS } from './data.js';
import { $, esc, r2, snap5, clone, rad } from './util.js';
import { TH, IW, nF, Wd, Dp, roomsOn, isTerrace, stairRect, intWalls, nearestFace, elecZ, waterZ, tankDims, WALLMOUNT, tidy, floorName } from './geometry.js';
import { elecCalc, waterCalc, LEN } from './systems.js';
import { formHTML, bindForm, NUM } from './forms.js';
import { itemName } from './names.js';

/* ================= plan drawing ================= */
const PLAN = {s:24, m:44, t:30};
function planMap(){
  const W = Wd(), D = Dp(), avail = Math.max(260, ($('planBox').clientWidth || 410) - 16);
  PLAN.s = Math.max(10, Math.min((avail - 2*PLAN.m)/W, 520/D) * V.zoom);
  const s = PLAN.s, left = L.site.sideRoad === 'left';
  // The highway is at the bottom. Seen from the highway, the side road is on its real side.
  PLAN.X = x => PLAN.m + (left ? (W - x) : x)*s;
  PLAN.Y = y => PLAN.t + (D - y)*s;
  PLAN.ix = px => { const v = (px - PLAN.m)/s; return left ? W - v : v; };
  PLAN.iy = py => D - (py - PLAN.t)/s;
  PLAN.w = 2*PLAN.m + W*s; PLAN.h = PLAN.t + D*s + 40;
}
const rectPts = (cx, cy, w, d, rot) => { const t = rad(rot || 0), c = Math.cos(t), sn = Math.sin(t); return [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([u,v]) => [cx + u*c - v*sn, cy + u*sn + v*c]); };
const ptsAttr = pts => pts.map(([x, y]) => `${PLAN.X(x).toFixed(1)},${PLAN.Y(y).toFixed(1)}`).join(' ');
const ELEC_GLYPH = {socket:'S', switch:'K', light:'L', fan:'F', ac:'AC', heater:'H', pump:'P', panel:'DB', meter:'M'};
const WATER_GLYPH = {tank:'T', pump:'P', mains:'M', tap:'t', sink:'s', basin:'b', shower:'sh', wc:'wc', washer:'w', drain:'d'};

export function renderPlan(){
  if (V.tab !== 'edit') return;
  planMap();
  const W = Wd(), D = Dp(), f = V.ef, X = PLAN.X, Y = PLAN.Y, s = PLAN.s, svg = $('plan');
  const left = L.site.sideRoad === 'left', fl = Math.min(f, nF() - 1), isSel = (t, id) => V.sel && V.sel.t === t && V.sel.id === id;
  let o = `<rect x="0" y="0" width="${PLAN.w}" height="${PLAN.h}" fill="transparent"/>`;
  const rx0 = left ? 0 : PLAN.m + W*s + 4, nx0 = left ? PLAN.m + W*s + 4 : 0;
  o += `<rect x="${rx0}" y="${PLAN.t}" width="${PLAN.m-4}" height="${D*s}" fill="#8d9096" opacity=".85"/><text transform="translate(${rx0+(PLAN.m-4)/2+4},${PLAN.t+D*s/2}) rotate(-90)" text-anchor="middle" font-size="11" fill="#fff">side road</text>`;
  o += `<rect x="${nx0}" y="${PLAN.t}" width="${PLAN.m-4}" height="${D*s}" fill="#cfcac2"/><text transform="translate(${nx0+(PLAN.m-4)/2+4},${PLAN.t+D*s/2}) rotate(-90)" text-anchor="middle" font-size="10" fill="#3d3a36">neighbours</text>`;
  o += `<rect x="0" y="${Y(0)+4}" width="${PLAN.w}" height="24" fill="#4b4d51"/><text x="${PLAN.w/2}" y="${Y(0)+20}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#fff">Highway</text>`;
  o += `<text x="${PLAN.w/2}" y="${PLAN.t-10}" text-anchor="middle" font-size="11" fill="currentColor">back of the house</text>`;
  if (f >= nF()){
    roomsOn(nF()-1).forEach(r => { o += `<rect x="${Math.min(X(r.x),X(r.x+r.w))}" y="${Y(r.y+r.d)}" width="${r.w*s}" height="${r.d*s}" fill="${isTerrace(r)?'#cfe8c4':'#e7ddd2'}" stroke="#9a948c" stroke-dasharray="${isTerrace(r)?'4 3':''}"/><text x="${X(r.x+r.w/2)}" y="${Y(r.y+r.d/2)}" text-anchor="middle" font-size="11" fill="#3d3a36">${isTerrace(r)?'open terrace below':'roof over '+esc(r.name)}</text>`; });
  } else {
    roomsOn(f).forEach(r => {
      const x0 = Math.min(X(r.x), X(r.x+r.w)), sel = isSel('room', r.id);
      o += `<rect class="it${sel?' sel':''}" data-t="room" data-id="${r.id}" x="${x0}" y="${Y(r.y+r.d)}" width="${r.w*s}" height="${r.d*s}" fill="${(USES[r.use]||USES.other).p}" stroke="${r.walls?'#9a948c':'#c8c1b7'}" stroke-dasharray="${r.walls?'':'4 3'}"><title>${esc(r.name)}</title></rect>`;
      const fs = Math.max(9, Math.min(13, s*0.5)), ph = ['x','y','w','d'].some(k => !r.m[k]);
      if (r.w*s > 40 && r.d*s > 24) o += `<text x="${X(r.x+r.w/2)}" y="${Y(r.y+r.d/2)+4}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="#2b2925" pointer-events="none">${esc(r.name)}</text><text x="${X(r.x+r.w/2)}" y="${Y(r.y+r.d/2)+4+fs}" text-anchor="middle" font-size="${fs*0.8}" fill="${ph?'#b23d00':'#1f6b33'}" pointer-events="none">${r2(r.w)} × ${r2(r.d)} m${ph?'':' ✓'}</text>`;
    });
    [[0,0,W,0,TH.front],[0,D,W,D,TH.back],[0,0,0,D,TH.party],[W,0,W,D,TH.road]].forEach(([a,b,c,d,t]) => { o += `<line x1="${X(a)}" y1="${Y(b)}" x2="${X(c)}" y2="${Y(d)}" stroke="#1b1a18" stroke-width="${Math.max(3, t*s)}" pointer-events="none"/>`; });
    const iw = intWalls(f);
    iw.segs.forEach(sg => { const p = sg.ax === 'h' ? [sg.a0, sg.c, sg.a1, sg.c] : [sg.c, sg.a0, sg.c, sg.a1]; o += `<line x1="${X(p[0])}" y1="${Y(p[1])}" x2="${X(p[2])}" y2="${Y(p[3])}" stroke="#3a3733" stroke-width="${Math.max(2, IW*s)}" pointer-events="none"/>`; });
    iw.doors.filter(d => d.glass).forEach(dr => { const p = dr.ax === 'h' ? [dr.a0, dr.c, dr.a1, dr.c] : [dr.c, dr.a0, dr.c, dr.a1]; o += `<line x1="${X(p[0])}" y1="${Y(p[1])}" x2="${X(p[2])}" y2="${Y(p[3])}" stroke="#5aa9d0" stroke-width="2" pointer-events="none"/>`; });
    L.openings.filter(op => op.f === f).forEach(op => {
      const p = op.wall === 'front' ? [op.from,0,op.to,0] : op.wall === 'back' ? [op.from,D,op.to,D] : op.wall === 'party' ? [0,op.from,0,op.to] : [W,op.from,W,op.to];
      const col = op.type === 'open' ? '#f59f00' : op.type === 'louvre' ? '#8d6e63' : op.type === 'door' ? '#8a5a35' : '#4dabf7';
      o += `<line class="it${isSel('open',op.id)?' sel':''}" data-t="open" data-id="${op.id}" x1="${X(p[0])}" y1="${Y(p[1])}" x2="${X(p[2])}" y2="${Y(p[3])}" stroke="${col}" stroke-width="${Math.max(8, 0.26*s)}"><title>${esc(itemName('open', op))}</title></line>`;
    });
  }
  L.stairs.forEach(st => {
    const here = st.f === fl && f < nF(), arrive = st.f === f-1 && f < nF();
    if (!here && !arrive) return;
    const rr = stairRect(st), x0 = Math.min(X(rr.x), X(rr.x+rr.w)), y0 = Y(rr.y+rr.d), op = arrive ? 0.45 : 1, cls = here ? `class="it${isSel('stair',st.id)?' sel':''}" data-t="stair" data-id="${st.id}"` : '';
    if (st.type === 'spiral') o += `<circle ${cls} cx="${x0+rr.w*s/2}" cy="${y0+rr.d*s/2}" r="${rr.w*s/2}" fill="#fff" fill-opacity=".85" stroke="#b5542b" stroke-width="2" opacity="${op}"/><circle cx="${x0+rr.w*s/2}" cy="${y0+rr.d*s/2}" r="3" fill="#b5542b" pointer-events="none"/>`;
    else {
      o += `<rect ${cls} x="${x0}" y="${y0}" width="${rr.w*s}" height="${rr.d*s}" fill="#fff" fill-opacity=".55" stroke="#b5542b" stroke-width="2" stroke-dasharray="${st.type==='L'?'5 3':''}" opacity="${op}"/>`;
      if (st.type === 'L'){ const wd = st.wd || 0.95, toRoad = st.turn !== 'party', xa = toRoad ? st.x : st.x + st.w - wd;
        o += `<polyline points="${ptsAttr([[xa+wd/2, st.y+0.2],[xa+wd/2, st.y+st.d-wd/2],[toRoad ? st.x+st.w-0.2 : st.x+0.2, st.y+st.d-wd/2]])}" fill="none" stroke="#b5542b" stroke-width="2" pointer-events="none" opacity="${op}"/>`; }
    }
    o += `<text x="${x0+rr.w*s/2}" y="${y0-3}" text-anchor="middle" font-size="10" font-weight="600" fill="#b5542b" pointer-events="none" opacity="${op}">${arrive?'stair arrives':itemName('stair',st)}</text>`;
  });
  if (V.show.furn) L.furn.filter(u => u.f === f).forEach(u => { const kd = FURN[u.k] || {w:.5, d:.5, n:u.k}; const pts = rectPts(u.x, u.y, u.w||kd.w, u.d||kd.d, u.rot);
    o += `<polygon class="it${isSel('furn',u.id)?' sel':''}" data-t="furn" data-id="${u.id}" points="${ptsAttr(pts)}" fill="#c9a27a" fill-opacity=".55" stroke="#6e4b32" stroke-width="1.2"><title>${esc(kd.n)}</title></polygon><polyline points="${ptsAttr(pts.slice(0,2))}" stroke="#6e4b32" stroke-width="3" pointer-events="none"/>`; });
  const circIdx = id => L.elec.circuits.findIndex(c => c.id === id);
  if (V.show.elec) L.elec.pts.filter(p => p.f === f).forEach(p => { const ci = circIdx(p.c), col = ci >= 0 ? CIRC_COLORS[ci % CIRC_COLORS.length] : '#6b7177', r = p.k === 'panel' || p.k === 'meter' ? 9 : 7, g = ELEC_GLYPH[p.k] || '?';
    o += `<g class="it${isSel('elec',p.id)?' sel':''}" data-t="elec" data-id="${p.id}"><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${r}" fill="${col}" stroke="#fff" stroke-width="1.5"/><text x="${X(p.x)}" y="${Y(p.y)+3.2}" text-anchor="middle" font-size="${g.length>1?7:9}" font-weight="700" fill="#fff" pointer-events="none">${g}</text><title>${esc(itemName('elec',p))}</title></g>`; });
  if (V.show.water){
    if (f < nF()) o += `<circle cx="${X(L.water.riserX)}" cy="${Y(L.water.riserY)}" r="5" fill="none" stroke="#1c7ed6" stroke-width="2" pointer-events="none"/><circle cx="${X(L.water.stackX)}" cy="${Y(L.water.stackY)}" r="5" fill="none" stroke="#7d746a" stroke-width="2" pointer-events="none"/>`;
    L.water.pts.filter(p => p.f === f).forEach(p => {
      if (p.k === 'tank'){ const td = tankDims(p); o += `<polygon class="it${isSel('water',p.id)?' sel':''}" data-t="water" data-id="${p.id}" points="${ptsAttr(rectPts(p.x, p.y, td.len, td.dia, 0))}" fill="#d5d9dd" stroke="#1c7ed6" stroke-width="2"><title>${esc(itemName('water',p))}</title></polygon><text x="${X(p.x)}" y="${Y(p.y)+4}" text-anchor="middle" font-size="10" font-weight="700" fill="#1c4f8a" pointer-events="none">${p.cap||1500} L tank</text>`; return; }
      const cx = X(p.x), cy = Y(p.y), r = 7, g = WATER_GLYPH[p.k] || '?';
      o += `<g class="it${isSel('water',p.id)?' sel':''}" data-t="water" data-id="${p.id}"><rect x="${cx-r}" y="${cy-r}" width="${2*r}" height="${2*r}" transform="rotate(45 ${cx} ${cy})" fill="${p.k==='drain'?'#7d746a':'#1c7ed6'}" stroke="#fff" stroke-width="1.5"/><text x="${cx}" y="${cy+3}" text-anchor="middle" font-size="${g.length>1?7:9}" font-weight="700" fill="#fff" pointer-events="none">${g}</text><title>${esc(itemName('water',p))}</title></g>`;
    });
  }
  const sr = V.sel && V.sel.t === 'room' ? findSel(V.sel) : null;
  if (sr && sr.f === f) [['x0y0',sr.x,sr.y],['x1y0',sr.x+sr.w,sr.y],['x0y1',sr.x,sr.y+sr.d],['x1y1',sr.x+sr.w,sr.y+sr.d]].forEach(([h,x,y]) => { o += `<circle class="it" data-h="${h}" cx="${X(x)}" cy="${Y(y)}" r="9" fill="#ff7a1a" stroke="#fff" stroke-width="2"><title>Resize</title></circle>`; });
  o += `<g pointer-events="none"><line x1="8" y1="${PLAN.h-8}" x2="${8+s}" y2="${PLAN.h-8}" stroke="currentColor" stroke-width="2"/><text x="${12+s}" y="${PLAN.h-4}" font-size="10" fill="currentColor">1 m</text></g>`;
  svg.setAttribute('width', PLAN.w); svg.setAttribute('height', PLAN.h); svg.setAttribute('viewBox', `0 0 ${PLAN.w} ${PLAN.h}`);
  svg.innerHTML = o;
  renderItemList();
}

// A plain list of everything on this floor, for the keyboard and VoiceOver.
function renderItemList(){
  const f = V.ef, opts = [['', 'Choose an item on this floor…']];
  const add = (t, list) => list.filter(o => o.f === f).forEach(o => opts.push([t + ':' + o.id, itemName(t, o)]));
  add('room', L.rooms); add('open', L.openings); add('stair', L.stairs); add('furn', L.furn); add('elec', L.elec.pts); add('water', L.water.pts);
  const cur = V.sel ? V.sel.t + ':' + V.sel.id : '';
  $('itemList').innerHTML = opts.map(([v, n]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
}

/* ================= dragging on the plan ================= */
let drag = null;
function planPt(e){ const r = $('plan').getBoundingClientRect(); return [PLAN.ix(e.clientX - r.left), PLAN.iy(e.clientY - r.top)]; }
function select(sel){ V.sel = sel; renderPlan(); renderProps(); hub.three?.highlight(); }

function onDown(e){
  const t = e.target.closest('[data-t],[data-h]'), [mx, my] = planPt(e);
  if (!t){ select(null); return; }
  if (t.dataset.h){ const r = findSel(V.sel); if (!r) return; drag = {h:t.dataset.h, o:clone(r), mx, my, moved:false}; }
  else { select({t:t.dataset.t, id:t.dataset.id}); drag = {o:clone(findSel(V.sel)), mx, my, moved:false}; }
  $('plan').setPointerCapture(e.pointerId); e.preventDefault();
}
function onMove(e){
  if (!drag) return;
  const [mx, my] = planPt(e), dx = mx - drag.mx, dy = my - drag.my;
  if (!drag.moved && Math.hypot(dx, dy)*PLAN.s < 4) return;     // ignore tiny wobbles of a tap
  if (!drag.moved){ snap(); drag.moved = true; }
  const it = findSel(V.sel); if (!it) return;
  if (drag.h){
    const o = drag.o, W = Wd(), D = Dp(); let x0 = o.x, x1 = o.x + o.w, y0 = o.y, y1 = o.y + o.d;
    if (drag.h.includes('x0')) x0 = snap5(Math.max(0, Math.min(x1 - 0.5, o.x + dx))); else x1 = snap5(Math.min(W, Math.max(x0 + 0.5, o.x + o.w + dx)));
    if (drag.h.includes('y0')) y0 = snap5(Math.max(0, Math.min(y1 - 0.5, o.y + dy))); else y1 = snap5(Math.min(D, Math.max(y0 + 0.5, o.y + o.d + dy)));
    Object.assign(it, {x:r2(x0), y:r2(y0), w:r2(x1 - x0), d:r2(y1 - y0)});
  } else if (V.sel.t === 'open'){
    const along = it.wall === 'front' || it.wall === 'back' ? dx : dy, len = drag.o.to - drag.o.from, max = it.wall === 'front' || it.wall === 'back' ? Wd() : Dp();
    const a = snap5(Math.max(0, Math.min(max - len, drag.o.from + along))); it.from = r2(a); it.to = r2(a + len);
  } else {
    let nx = snap5(drag.o.x + dx), ny = snap5(drag.o.y + dy);
    if ((V.sel.t === 'elec' && WALLMOUNT[it.k] && it.k !== 'meter') || (V.sel.t === 'water' && !['tank','drain','pump','mains'].includes(it.k))){
      const fc = nearestFace(it.f, nx, ny, 0.3); if (fc){ if (fc.ax === 'h') ny = r2(fc.c); else nx = r2(fc.c); }   // snap to the wall
    }
    it.x = r2(nx); it.y = r2(ny);
    if (V.sel.t === 'room' || V.sel.t === 'stair') tidy(it, V.sel.t);
  }
  renderPlan(); hub.three?.build();
}
function onUp(){ if (drag && drag.moved) changed({}); drag = null; }

function onKey(e){
  const it = findSel(V.sel); if (!it) return;
  const st = 0.05, left = L.site.sideRoad === 'left';
  const mv = {ArrowUp:[0,st], ArrowDown:[0,-st], ArrowLeft:[left?st:-st,0], ArrowRight:[left?-st:st,0]}[e.key];
  if (mv){ e.preventDefault(); snap();
    if (V.sel.t === 'open'){ const a = it.wall === 'front' || it.wall === 'back' ? mv[0] : mv[1]; it.from = r2(it.from + a); it.to = r2(it.to + a); tidy(it, 'open'); }
    else { it.x = r2(it.x + mv[0]); it.y = r2(it.y + mv[1]); if (V.sel.t === 'room' || V.sel.t === 'stair') tidy(it, V.sel.t); }
    changed({}); return; }
  if (e.key === 'Delete' || e.key === 'Backspace'){ e.preventDefault(); delSel(); return; }
  if (e.key.toLowerCase() === 'r' && V.sel.t === 'furn'){ e.preventDefault(); snap(); it.rot = ((it.rot || 0) + 90) % 360; changed({}); }
}

/* ================= add, delete, duplicate ================= */
function fillAdd(){
  const g = (label, items) => `<optgroup label="${label}">${items.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</optgroup>`;
  $('addSel').innerHTML = g('Rooms and structure', [['room','Room'],['open:window','Window'],['open:glass','Glass door or window wall'],['open:open','Open side (no wall)'],['open:door','Solid door'],['open:louvre','Louvred vent'],['stair:spiral','Spiral stair'],['stair:L','L-shaped stair'],['stair:straight','Straight stair']])
    + g('Furniture', Object.entries(FURN).map(([k, v]) => ['furn:' + k, v.n]))
    + g('Electric', Object.entries(ELEC).map(([k, v]) => ['elec:' + k, v.n]))
    + g('Water', Object.entries(WATER).map(([k, v]) => ['water:' + k, v.n]));
}
function addItem(){
  const [t, k] = $('addSel').value.split(':'), f = V.ef, W = Wd(), D = Dp();
  const base = findSel(V.sel); let cx = W/2, cy = D/2;
  if (base && base.f === f && base.x != null){ cx = base.w ? base.x + base.w/2 : base.x + 0.4; cy = base.d ? base.y + base.d/2 : base.y + 0.4; }
  const fl = Math.min(f, nF() - 1);
  snap(); let obj, list;
  if (t === 'room'){ list = L.rooms; obj = tidy({f:fl, name:'New room', use:'other', x:r2(cx - 1.5), y:r2(cy - 1.5), w:3, d:3, walls:true, doors:[{e:'front', at:1, w:0.8}], m:{}}, 'room'); }
  else if (t === 'open'){ list = L.openings; obj = tidy({f:fl, wall:'road', from:r2(cy - 0.6), to:r2(cy + 0.6), sill:k === 'window' || k === 'louvre' ? 1.0 : 0, top:k === 'louvre' ? 1.6 : 2.3, type:k, m:{}}, 'open'); }
  else if (t === 'stair'){ list = L.stairs; obj = tidy(k === 'spiral' ? {f:fl, type:'spiral', x:r2(cx - 1), y:r2(cy - 1), w:2, d:2, turn:330, m:{}} : k === 'L' ? {f:fl, type:'L', x:r2(cx - 1.4), y:r2(cy - 2), w:2.8, d:4, wd:0.95, turn:'road', m:{}} : {f:fl, type:'straight', x:r2(cx - 0.5), y:r2(cy - 2.5), w:1, d:5, m:{}}, 'stair'); }
  else if (t === 'furn'){ list = L.furn; obj = {f:fl, k, x:r2(cx), y:r2(cy), rot:0}; }
  else if (t === 'elec'){ list = L.elec.pts;
    // put it on the circuit that already feeds this kind of item on this floor
    const like = L.elec.pts.find(p => p.k === k && p.f === fl && p.c) || L.elec.pts.find(p => p.k === k && p.c) || L.elec.pts.find(p => p.f === fl && p.c);
    obj = {f:fl, k, x:r2(cx), y:r2(cy), c:k === 'panel' || k === 'meter' ? '' : (like ? like.c : (L.elec.circuits[0] || {}).id || ''), W:ELEC[k].W, name:''}; }
  else if (t === 'water'){ list = L.water.pts; obj = {f:k === 'tank' ? nF() : fl, k, x:r2(cx), y:r2(cy), name:''}; if (k === 'tank'){ obj.cap = 1500; obj.stand = 0.8; } }
  else return;
  obj.id = nextId(PREF[t], list); list.push(obj);
  if (obj.f !== V.ef){ V.ef = obj.f; hub.syncView?.(); }
  V.sel = {t, id:obj.id}; changed({});
}
function delSel(){
  if (!V.sel) return; const list = LISTS[V.sel.t](), i = list.findIndex(o => o.id === V.sel.id); if (i < 0) return;
  snap(); list.splice(i, 1); V.sel = null; changed({});
}
function dupSel(){
  const it = findSel(V.sel); if (!it) return; snap();
  const c = clone(it), list = LISTS[V.sel.t](); c.id = nextId(PREF[V.sel.t], list);
  if (V.sel.t === 'open'){ const len = c.to - c.from; c.from = r2(c.to + 0.4); c.to = r2(c.from + len); tidy(c, 'open'); }
  else { c.x = r2(c.x + 0.4); c.y = r2(c.y + 0.4); if (c.name) c.name += ' (copy)'; if (V.sel.t === 'room' || V.sel.t === 'stair') tidy(c, V.sel.t); }
  list.push(c); V.sel = {t:V.sel.t, id:c.id}; changed({});
}

/* ================= property forms ================= */
const SIDES = [['front','Highway facade'],['road','Side-road wall'],['back','Back wall'],['party','Neighbour wall']];
const EDGE_OPTS = [['front','Highway side'],['back','Back side'],['party','Neighbour side'],['road','Side-road side']];
const circOpts = () => [['', 'No circuit']].concat(L.elec.circuits.map(c => [c.id, `${c.id} ${c.name}`]));
function fieldsFor(t, o){
  if (t === 'room') return [{k:'name',label:'Name',type:'text',wide:true}, {k:'use',label:'Used as',type:'sel',opts:Object.entries(USES).map(([k,v]) => [k, v.n])}, {k:'walls',label:'Walls',type:'chk',text:'Has its own walls'},
    NUM('x','From the neighbour wall (m)',{meas:true,min:0}), NUM('y','From the highway (m)',{meas:true,min:0}), NUM('w','Width across (m)',{meas:true,min:0.3}), NUM('d','Depth (m)',{meas:true,min:0.3})];
  if (t === 'open') return [{k:'type',label:'Type',type:'sel',opts:[['window','Window'],['glass','Glass door or wall'],['open','Open (no wall)'],['louvre','Louvred vent'],['door','Solid door']]}, {k:'wall',label:'Wall',type:'sel',opts:SIDES},
    NUM('from', (o.wall === 'front' || o.wall === 'back') ? 'Starts, from the neighbour wall (m)' : 'Starts, from the highway (m)', {meas:true,min:0}), NUM('to','Ends at (m)',{meas:true,min:0}), NUM('sill','Bottom above floor (m)',{meas:true,min:0}), NUM('top','Top above floor (m)',{meas:true,min:0.2})];
  if (t === 'stair'){ const f = [{k:'type',label:'Type',type:'sel',opts:[['spiral','Spiral'],['L','L-shaped'],['straight','Straight']]}, NUM('x','From the neighbour wall (m)',{meas:true,min:0}), NUM('y','From the highway (m)',{meas:true,min:0})];
    if (o.type === 'spiral') return f.concat([NUM('w','Diameter (m)',{meas:true,min:1.2,set:(ob,v) => { ob.w = r2(v); ob.d = r2(v); }}), NUM('turn','Turns through (degrees)',{step:15,min:180,max:720})]);
    if (o.type === 'L') return f.concat([NUM('w','Width across (m)',{meas:true,min:1.5}), NUM('d','Depth (m)',{meas:true,min:1.5}), NUM('wd','Flight width (m)',{min:0.7,max:1.5}), {k:'turn',label:'Second flight turns toward',type:'sel',opts:[['road','Side road'],['party','Neighbours']]}]);
    return f.concat([NUM('w','Width (m)',{meas:true,min:0.7}), NUM('d','Length (m)',{meas:true,min:2})]); }
  if (t === 'furn'){ const kd = FURN[o.k] || {}; return [{k:'k',label:'Piece',type:'sel',wide:true,opts:Object.entries(FURN).map(([k,v]) => [k, v.n])}, NUM('x','Centre from the neighbour wall (m)'), NUM('y','Centre from the highway (m)'), NUM('rot','Turned (degrees)',{step:15}),
    NUM('w',`Width (m), normally ${kd.w}`,{get:ob => ob.w || kd.w, min:0.1}), NUM('d',`Depth (m), normally ${kd.d}`,{get:ob => ob.d || kd.d, min:0.1}), NUM('h',`Height (m), normally ${kd.h}`,{get:ob => ob.h || kd.h, min:0.01})]; }
  if (t === 'elec'){ const f = [{k:'name',label:'Label',type:'text',wide:true}, {k:'k',label:'Kind',type:'sel',opts:Object.entries(ELEC).map(([k,v]) => [k, v.n])}, NUM('x','From the neighbour wall (m)'), NUM('y','From the highway (m)'), NUM('z','Height above floor (m)',{get:ob => r2(elecZ(ob)), min:0})];
    if (!['panel','meter'].includes(o.k)) f.push({k:'c',label:'Circuit',type:'sel',opts:circOpts()}, NUM('W','Power of what is plugged in (W)',{step:10,min:0}));
    return f; }
  if (t === 'water'){ const f = [{k:'name',label:'Label',type:'text',wide:true}, {k:'k',label:'Kind',type:'sel',opts:Object.entries(WATER).map(([k,v]) => [k, v.n])}, NUM('x','From the neighbour wall (m)'), NUM('y','From the highway (m)')];
    if (o.k === 'tank') return f.concat([NUM('cap','Size (litres)',{step:100,min:200}), NUM('stand','Stand height (m)',{min:0})]);
    f.push(NUM('z','Height above floor (m)',{get:ob => r2(waterZ(ob)), min:0}));
    if (o.k === 'shower') f.push({k:'heated',label:'Water heater',type:'chk',text:'Has an instant electric heater'});
    return f; }
  return [];
}
const siteFields = () => [NUM('lotWidth','Lot width along the highway (m)',{meas:true,min:3,max:30}), NUM('lotDepth','Lot depth (m)',{meas:true,min:6,max:60}),
  NUM('frontBearing','Highway facade faces (°)',{meas:true,step:1,min:0,max:359}), NUM('sideBearing','Side-road wall faces (°)',{meas:true,step:1,min:0,max:359}),
  {k:'sideRoad',label:'Side road, seen from the highway',type:'sel',opts:[['left','On the left'],['right','On the right']]},
  {k:'sunFrom',label:'Trust for the sun',type:'sel',opts:[['front','Front reading'],['side','Side reading']]},
  {k:'behind',label:'Behind the house',type:'sel',opts:[['house','Another house'],['open','Open (alley or yard)']]}, NUM('nbStoreys','Neighbour height (storeys)',{step:1,min:1,max:8})];

export function renderProps(){
  const el = $('propsCard'), it = findSel(V.sel);
  if (!it){
    el.innerHTML = `<h3>Site and floors</h3><p class="muted">Select something on the plan, or choose it from the list above, to edit it. These settings shape the whole house.</p>${formHTML(L.site, siteFields())}<h4>Floor heights</h4><div id="stF"></div>`;
    bindForm(el, L.site, siteFields());
    $('stF').innerHTML = L.storeys.map((s, i) => `<div id="st${i}"></div>`).join('');
    L.storeys.forEach((s, i) => { const fl = [NUM('h', `${s.name} (m, floor to floor)`, {meas:true, min:2.2, max:7})]; $('st' + i).innerHTML = formHTML(s, fl); bindForm($('st' + i), s, fl); });
    return;
  }
  const t = V.sel.t, fields = fieldsFor(t, it);
  let extra = '';
  if (t === 'room') extra = `<h4>Doors in its walls</h4><div class="doors" id="doorList">${(it.doors || []).map((d, i) => `<div class="d" data-i="${i}"><div class="f"><label for="de${i}">Wall</label><select id="de${i}" data-dk="e">${EDGE_OPTS.map(([a,b]) => `<option value="${a}" ${a === d.e ? 'selected' : ''}>${b}</option>`).join('')}</select></div><div class="f"><label for="da${i}">Starts at (m)</label><input id="da${i}" type="number" inputmode="decimal" step="0.05" data-dk="at" value="${d.at}"></div><div class="f"><label for="dw${i}">Width (m)</label><input id="dw${i}" type="number" inputmode="decimal" step="0.05" data-dk="w" value="${d.w}"></div><button class="btn sm dng" data-drm="${i}" aria-label="Remove door ${i+1}">✕</button></div>`).join('')}</div><button class="btn sm" id="addDoor">Add a door</button><p class="muted">"Starts at" counts from the room's corner nearest the highway and the neighbour wall. Doors only show in walls this room has.</p>`;
  let where = '';
  if (t === 'elec'){ const r = elecCalc().circuits.find(c => c.c.id === it.c); if (r) where = `<p class="muted">On ${esc(r.c.id)} ${esc(r.c.name)}: ${Math.round(r.W)} W in total, about ${r.I.toFixed(1)} A if all on. Cable run to the panel about ${(LEN.get(it.id) || 0).toFixed(1)} m.</p>`; }
  if (t === 'water' && WATER[it.k] && WATER[it.k].q){ const r = waterCalc().fix.find(x => x.p.id === it.id); if (r) where = `<p class="muted">Pressure here about ${r.alone.toFixed(2)} bar with only this tap on, ${r.busy.toFixed(2)} bar at a busy time.</p>`; }
  el.innerHTML = `<div class="lbl"><h3>${esc(itemName(t, it))}</h3><button class="btn sm" id="toSite">Site and floors</button></div><p class="muted">${esc(floorName(it.f))}</p>${formHTML(it, fields)}${extra}${where}
    <div class="seg">${t === 'furn' ? '<button class="btn sm" id="rotBtn">Rotate 90°</button>' : ''}<button class="btn sm" id="dupBtn">Duplicate</button><button class="btn sm dng" id="delBtn">Delete</button></div>`;
  bindForm(el, it, fields, k => {
    if (t === 'water' && k === 'k'){ if (it.k === 'tank'){ it.f = nF(); it.cap = it.cap || 1500; it.stand = it.stand ?? 0.8; } else if (it.f >= nF()) it.f = nF() - 1; }
    if (t === 'elec' && k === 'k') it.W = ELEC[it.k].W;
    if (t === 'room' || t === 'stair' || t === 'open') tidy(it, t);
  });
  $('toSite').addEventListener('click', () => select(null));
  $('dupBtn').addEventListener('click', dupSel); $('delBtn').addEventListener('click', delSel);
  if ($('rotBtn')) $('rotBtn').addEventListener('click', () => { snap(); it.rot = ((it.rot || 0) + 90) % 360; changed({}); });
  if (t === 'room'){
    $('addDoor').addEventListener('click', () => { snap(); it.doors.push({e:'front', at:0.5, w:0.8}); changed({}); });
    el.querySelectorAll('[data-drm]').forEach(b => b.addEventListener('click', () => { snap(); it.doors.splice(+b.dataset.drm, 1); changed({}); }));
    el.querySelectorAll('#doorList [data-dk]').forEach(inp => inp.addEventListener('change', () => { const i = +inp.closest('.d').dataset.i, k = inp.dataset.dk; snap(); it.doors[i][k] = k === 'e' ? inp.value : r2(Math.max(k === 'w' ? 0.3 : 0, +inp.value || 0)); changed({}); }));
  }
}

/* ================= sizes still to measure ================= */
export function todoList(){
  const out = [], s = L.site;
  [['lotWidth','Lot width'],['lotDepth','Lot depth'],['frontBearing','Highway facade bearing'],['sideBearing','Side-road wall bearing']].forEach(([k, n]) => { if (!s.m[k]) out.push({n, sel:null}); });
  L.storeys.forEach(st => { if (!st.m.h) out.push({n:`${st.name} height`, sel:null}); });
  L.rooms.forEach(r => { const miss = ['x','y','w','d'].filter(k => !r.m[k]); if (miss.length) out.push({n:`${r.name} (${floorName(r.f)}): ${miss.map(k => ({x:'start across', y:'start from highway', w:'width', d:'depth'})[k]).join(', ')}`, sel:{t:'room', id:r.id}, f:r.f}); });
  L.openings.forEach(o => { if (['from','to','sill','top'].some(k => !o.m[k])) out.push({n:`${itemName('open', o)} (${floorName(o.f)})`, sel:{t:'open', id:o.id}, f:o.f}); });
  L.stairs.forEach(o => { if (['x','y','w'].some(k => !o.m[k])) out.push({n:`${itemName('stair', o)} (${floorName(o.f)})`, sel:{t:'stair', id:o.id}, f:o.f}); });
  return out;
}
export function renderTodo(){
  const l = todoList();
  $('todoSum').textContent = l.length ? `${l.length} things still use placeholder sizes. Choose one to edit it.` : 'Every size is ticked as measured.';
  $('todo').innerHTML = l.slice(0, 40).map((x, i) => `<li><button class="linkish" data-i="${i}">${esc(x.n)}</button></li>`).join('') + (l.length > 40 ? `<li>…and ${l.length - 40} more</li>` : '');
  $('todo').onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; const x = l[+b.dataset.i]; if (x.f != null){ V.ef = x.f; hub.syncView?.(); } select(x.sel); $('propsCard').scrollIntoView({block:'nearest'}); };
}

/* ================= wiring up ================= */
export function initEditor(){
  fillAdd();
  const plan = $('plan');
  plan.addEventListener('pointerdown', onDown); plan.addEventListener('pointermove', onMove);
  plan.addEventListener('pointerup', onUp); plan.addEventListener('pointercancel', onUp);
  plan.addEventListener('keydown', onKey);
  $('addBtn').addEventListener('click', addItem);
  $('zoomIn').addEventListener('click', () => { V.zoom = Math.min(4, V.zoom * 1.25); renderPlan(); });
  $('zoomOut').addEventListener('click', () => { V.zoom = Math.max(0.5, V.zoom / 1.25); renderPlan(); });
  $('itemList').addEventListener('change', e => { const v = e.target.value; select(v ? {t:v.split(':')[0], id:v.slice(v.indexOf(':') + 1)} : null); $('propsCard').querySelector('input,select')?.focus(); });
  $('efloor').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; V.ef = +b.dataset.v; const s = findSel(V.sel); if (s && s.f !== V.ef) V.sel = null; hub.syncView?.(); renderPlan(); renderProps(); hub.three?.highlight(); });
  new ResizeObserver(() => renderPlan()).observe($('planBox'));
  hub.selectItem = sel => { const it = findSel(sel); if (!it) return; V.sel = sel; V.ef = Math.min(it.f, 3); hub.syncView?.(); hub.setTab('edit'); renderPlan(); renderProps(); hub.three?.highlight(); };
  hub.renderPlan = renderPlan; hub.renderProps = renderProps;
}
export const undoState = () => ({undo:canUndo(), redo:canRedo()});
