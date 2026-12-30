// viewpanel.js: the tabs, the "View" screen (floors, shows, sun time, heat view),
// the orientation card, the sunlight chart, the evening-heat steps and the glossary.

import { L, V, hub } from './state.js';
import { $, esc, norm360 } from './util.js';
import { loadGlossary } from './data.js';
import { sunAt, sunVec, beam, diffuse, dirName, fmtTime } from './sun.js';
import { faceDeg, roadBearing, sx } from './geometry.js';

/* ================= tabs ("routing" between screens) ================= */
const TABS = ['view', 'edit', 'elec', 'water', 'part'];
export function setTab(t){
  V.tab = t;
  document.querySelectorAll('[role=tab]').forEach(b => { const on = b.dataset.t === t; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'pane-' + t));
  if (t === 'edit') hub.renderPlan?.();
  if (t === 'part') hub.renderPartCard?.();
  hub.three?.highlight();
}

/* ================= view controls ================= */
export function syncView(){
  document.querySelectorAll('#lvl button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v === V.lvl)));
  document.querySelectorAll('#heat button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === V.heat)));
  document.querySelectorAll('#efloor button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v === V.ef)));
  document.querySelectorAll('#shows input').forEach(i => { i.checked = !!V.show[i.dataset.s]; });
  $('exp').value = V.exp; $('expV').textContent = V.exp.toFixed(1) + ' m';
  $('month').value = String(V.month); $('hour').value = V.hour; $('hourV').textContent = fmtTime(V.hour);
  const sun = sunAt(V.month, V.hour);
  $('sunread').textContent = sun.alt > 0 ? `Sun ${Math.round(sun.alt * 180 / Math.PI)}° up, from the ${dirName(sun.az * 180 / Math.PI)}. Direct sunlight about ${Math.round(beam(sun.alt))} W/m².` : 'The sun is below the horizon.';
}
function viewChange(what){ syncView(); drawChart(); hub.three?.update(what); if (V.tab === 'part') hub.renderPartCard?.(); hub.saveSettings?.(); if (what.vis && V.tab === 'edit') hub.renderPlan?.(); }

export function renderOrient(){
  const s = L.site, f = norm360(s.frontBearing), sq = norm360(f + (s.sideRoad === 'left' ? 90 : -90)), diff = Math.round(((norm360(s.sideBearing) - sq + 540) % 360) - 180);
  $('orient').innerHTML = `<h3>Which way the house faces</h3>
    <p>Highway facade faces <b>${f}°</b> (${dirName(f)}). The side road is on the <b>${s.sideRoad}</b> as you stand on the highway looking at the house.</p>
    <p>On a square plot the side-road wall faces ${Math.round(sq)}° (${dirName(sq)}). The side reading is ${norm360(s.sideBearing)}°, ${Math.abs(diff)}° ${diff >= 0 ? 'more' : 'less'}. ${Math.abs(diff) > 8 ? 'Phone compasses near steel and concrete often drift this much, so the sun here uses the ' + (s.sunFrom === 'side' ? 'side reading' : 'front reading') + '.' : 'The two readings agree well.'}</p>
    <p class="muted">Sun worked out with the highway facade at ${Math.round(faceDeg())}°. Change the readings, the side and which one to trust in Edit plan → Site and floors.</p>`;
}

/* ================= chart and explanation ================= */
function surfaces(){
  const S = sx(), f = faceDeg();
  return [{n:'Roof and terrace', v:{x:0,y:1,z:0}, c:'#a86a4b'}, {n:`Back wall (${Math.round(norm360(f + 180))}°)`, v:{x:0,y:0,z:-1}, c:'#c2255c'},
    {n:`Highway facade (${Math.round(f)}°)`, v:{x:0,y:0,z:1}, c:'#e8590c'}, {n:`Side-road wall (${Math.round(roadBearing())}°)`, v:{x:S,y:0,z:0}, c:'#1971c2'}];
}
// Sunlight on a surface with outward direction v at one moment (clear sky).
const onSurface = (month, t, v, f) => { const sun = sunAt(month, t), sv = sunVec(sun, f); return beam(sun.alt) * Math.max(0, sv.x*v.x + sv.y*v.y + sv.z*v.z) + diffuse(sun.alt) * (1 + v.y) / 2; };
function dayTotals(month){ const f = faceDeg(); return surfaces().map(s => { let tot = 0, pm = 0; for (let t = 6; t <= 18.001; t += 0.25){ const I = onSurface(month, t, s.v, f); tot += I*0.25; if (t > 12) pm += I*0.25; } return {s, tot:tot/1000, pm:pm/1000}; }); }

export function drawChart(){
  const svg = $('chart'), w = svg.clientWidth || 600, h = svg.clientHeight || 320, Lm = 36, R = Math.min(190, w*0.38), T0 = 14, B = 30, f = faceDeg();
  const X = t => Lm + (t - 6)/12*(w - Lm - R), Y = v => T0 + (1 - v/1000)*(h - T0 - B);
  let out = '';
  for (let v = 0; v <= 1000; v += 250) out += `<line x1="${Lm}" x2="${w-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" opacity=".15"/><text x="${Lm-6}" y="${Y(v)+4}" text-anchor="end" font-size="12" fill="currentColor">${v}</text>`;
  for (let t = 6; t <= 18; t += 3) out += `<text x="${X(t)}" y="${h-8}" text-anchor="middle" font-size="12" fill="currentColor">${t < 12 ? t + ' am' : t == 12 ? 'noon' : (t-12) + ' pm'}</text>`;
  const ends = [];
  surfaces().forEach(s => { const pts = []; let tot = 0, lastI = 0;
    for (let t = 6; t <= 18.001; t += 0.25){ const I = onSurface(V.month, t, s.v, f); tot += I*0.25; lastI = I; pts.push(`${X(t).toFixed(1)},${Y(I).toFixed(1)}`); }
    out += `<polyline points="${pts.join(' ')}" fill="none" stroke="${s.c}" stroke-width="3" stroke-linejoin="round"/>`; ends.push({s, yy:Y(lastI), tot}); });
  ends.sort((a, b) => a.yy - b.yy); let last = -99;
  ends.forEach(e => { const y = Math.max(e.yy, last + 30); last = y; out += `<text x="${w-R+8}" y="${y}" font-size="13" font-weight="600" fill="${e.s.c}">${esc(e.s.n)}</text><text x="${w-R+8}" y="${y+15}" font-size="12" fill="currentColor">${(e.tot/1000).toFixed(1)} kWh/m² a day</text>`; });
  const xn = X(V.hour); out += `<line x1="${xn}" x2="${xn}" y1="${T0}" y2="${h-B}" stroke="currentColor" stroke-dasharray="4 4" opacity=".6"/><text x="${xn+4}" y="${T0+10}" font-size="12" fill="currentColor">${fmtTime(V.hour)}</text><text x="${Lm}" y="${T0-2}" font-size="12" fill="currentColor">W/m²</text>`;
  svg.innerHTML = out;
  const mn = $('month').selectedOptions[0] ? $('month').selectedOptions[0].textContent.replace(/ \(.*/, '') : '';
  $('chartSub').textContent = `Sunlight falling on each outside surface through a clear ${mn} day in Ho Chi Minh City, with the highway facade at ${Math.round(f)}°. No shading from neighbours is counted here; switch on Heat view in the model to see shade.`;
}
export function renderWhy(){
  const t = dayTotals(3), roof = t[0], back = t[1], road = t[3], tDec = dayTotals(11)[3];
  const steps = [
    ['Morning','6–11 am','The highway facade takes the morning sun. The roof and the garden terrace start to warm.'],
    ['Midday','11 am–2 pm',`In April the sun is almost overhead, so the study roof and the terrace take the most heat: about ${roof.tot.toFixed(1)} kWh per square metre a day.`],
    ['Afternoon','2–6 pm',`The back wall faces ${Math.round(norm360(faceDeg() + 180))}° and takes about ${back.tot.toFixed(1)} kWh/m² a day in April, ${Math.round(back.pm / Math.max(0.01, back.tot) * 100)}% of it after noon${L.site.behind === 'house' ? ', unless the house behind shades it' : ''}. The side-road wall takes ${road.tot.toFixed(1)} in April and ${tDec.tot.toFixed(1)} in December.`],
    ['Evening','6–11 pm','The sun has gone, but brick and concrete now release what they stored. A 120 mm slab passes heat inward about 4 hours later, a 200 mm brick wall about 6–8 hours later. That is why the house feels hot after the daytime.'],
    ['Night','after 11 pm','Outside air only falls to about 26 °C in the hot season. With the café shutters down, warm air has no low inlet, and the top of the L stair has no high outlet to let it out.']
  ];
  $('why').innerHTML = `<ol class="steps">${steps.map(s => `<li><div><b>${s[0]}</b><br><span class="muted">${s[1]}</span></div><p>${esc(s[2])}</p></li>`).join('')}</ol>`;
}

// Load and show the glossary only when its section scrolls into view.
function lazyGlossary(){
  const el = $('gloss');
  const go = () => loadGlossary().then(G => { el.innerHTML = G.map(g => `<div><b>${esc(g.term)}</b><span class="ipa">/${esc(g.ipa)}/</span><p>${esc(g.text)}</p></div>`).join(''); })
    .catch(() => { el.innerHTML = '<p class="muted">The word list could not be loaded. It will appear when you are back online.</p>'; });
  if (!('IntersectionObserver' in window)) return go();
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)){ io.disconnect(); go(); } }, {rootMargin:'300px'});
  io.observe(el);
}

/* ================= wiring up ================= */
let playing = false, playT = null;
export function initViewPanel(){
  const tablist = document.querySelector('[role=tablist]');
  tablist.addEventListener('click', e => { const b = e.target.closest('[role=tab]'); if (b) setTab(b.dataset.t); });
  tablist.addEventListener('keydown', e => {   // arrow keys move between tabs
    const i = TABS.indexOf(V.tab), d = {ArrowRight:1, ArrowLeft:-1}[e.key]; if (!d) return;
    const t = TABS[(i + d + TABS.length) % TABS.length]; setTab(t); document.querySelector(`[role=tab][data-t=${t}]`).focus(); e.preventDefault();
  });
  $('lvl').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; V.lvl = +b.dataset.v; viewChange({vis:true}); });
  $('heat').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; V.heat = b.dataset.v; viewChange({heat:true}); });
  $('exp').addEventListener('input', e => { V.exp = +e.target.value; viewChange({vis:true}); });
  $('shows').addEventListener('change', e => { const i = e.target; if (!i.dataset.s) return; V.show[i.dataset.s] = i.checked; viewChange({vis:true}); });
  $('month').addEventListener('change', e => { V.month = +e.target.value; viewChange({sun:true}); renderWhy(); });
  $('hour').addEventListener('input', e => { V.hour = +e.target.value; viewChange({sun:true, hourOnly:true}); });
  $('cams').addEventListener('click', e => { const b = e.target.closest('button'); if (b) hub.three?.cam(b.dataset.c); });
  $('play').addEventListener('click', () => {
    playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; $('play').setAttribute('aria-pressed', String(playing)); clearInterval(playT);
    if (playing){ if (V.hour >= 18) V.hour = 6; playT = setInterval(() => { V.hour = Math.round((V.hour + 0.25)*4)/4; if (V.hour >= 18){ V.hour = 18; playing = false; clearInterval(playT); $('play').textContent = 'Play'; $('play').setAttribute('aria-pressed', 'false'); } viewChange({sun:true, hourOnly:true}); }, 260); }
  });
  new ResizeObserver(drawChart).observe($('chart'));
  lazyGlossary();
  hub.setTab = setTab; hub.syncView = syncView;
}
