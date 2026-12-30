// panels.js: the Electric, Water and Part info screens.

import { L, V, hub, snap, changed, nextId } from './state.js';
import { C } from './data.js';
import { $, esc } from './util.js';
import { fmtTime } from './sun.js';
import { floorName } from './geometry.js';
import { elecCalc, waterCalc, LEN } from './systems.js';
import { formHTML, bindForm, NUM } from './forms.js';
import { itemName } from './names.js';

const pill = st => `<span class="pill ${st}">${st === 'ok' ? 'OK' : st === 'warn' ? 'Check' : 'Problem'}</span>`;

/* ================= electric ================= */
let openCirc = null;
export function renderElec(){
  const r = elecCalc(), ev = L.elec;
  let o = `<h3>Electric system</h3><p class="muted">230 V single phase. Every socket, light and appliance belongs to a circuit, and every circuit has its own breaker in the panel. Choose a row to edit it.</p>
  <div class="big"><div><b>${(r.total/1000).toFixed(1)} kW</b><span>connected in total</span></div><div><b>${r.peakA.toFixed(0)} A</b><span>likely at a busy time</span></div><div><b>${ev.mainA} A</b><span>main breaker ${pill(r.mainSt)}</span></div></div><div id="mainF"></div>`;
  r.warn.forEach(w => o += `<p>${pill('warn')} ${esc(w)}</p>`);
  o += `<table class="t"><thead><tr><th>Circuit</th><th class="n">Load</th><th class="n">All on</th><th class="n">Breaker</th><th><span class="sr">Status</span></th></tr></thead><tbody>`;
  r.circuits.forEach(c => {
    o += `<tr><td><button class="linkish" data-c="${esc(c.c.id)}" aria-expanded="${openCirc === c.c.id}"><span class="sw" style="background:${c.color}"></span>${esc(c.c.id)} ${esc(c.c.name)}</button><br><span class="muted">${c.pts.length} items · cable ${c.c.mm} mm² · ${c.Lmax.toFixed(0)} m run · drop ${c.vd.toFixed(1)}%</span></td><td class="n">${Math.round(c.W)} W</td><td class="n">${c.I.toFixed(1)} A</td><td class="n">${c.c.A} A</td><td>${pill(c.st)}</td></tr>`;
    if (openCirc === c.c.id) o += `<tr><td colspan="5"><div id="circF"></div>${c.issues.map(i => `<p class="muted">• ${esc(i)}</p>`).join('')}<table class="t">${c.pts.map(p => `<tr><td><button class="linkish" data-p="${esc(p.id)}">${esc(itemName('elec', p))}</button><br><span class="muted">${esc(floorName(p.f))}</span></td><td class="n">${p.W || 0} W</td><td class="n">${(LEN.get(p.id) || 0).toFixed(1)} m</td></tr>`).join('')}</table><button class="btn sm dng" id="delCirc">Delete this circuit</button></td></tr>`;
  });
  o += `</tbody></table><div class="seg"><button class="btn sm" id="addCirc">Add a circuit</button></div>
  <h4>How this is worked out</h4><p class="muted">Current = power ÷ 230 V (÷ power factor for motors). "Likely" multiplies each circuit by the share usually on at once. Cable limits: 1.5 mm² about 16 A, 2.5 mm² about 22 A, 4 mm² about 30 A. Voltage drop uses the cable route drawn in the model. A licensed electrician must size the real installation.</p>`;
  $('pane-elec').innerHTML = o;
  const mf = [NUM('mainA','Main breaker (A)',{step:5,min:10,max:200})]; $('mainF').innerHTML = formHTML(ev, mf); bindForm($('mainF'), ev, mf);
  $('pane-elec').querySelectorAll('button[data-c]').forEach(b => b.addEventListener('click', () => { openCirc = openCirc === b.dataset.c ? null : b.dataset.c; renderElec(); }));
  $('pane-elec').querySelectorAll('button[data-p]').forEach(b => b.addEventListener('click', () => hub.selectItem({t:'elec', id:b.dataset.p})));
  $('addCirc').addEventListener('click', () => { snap(); const id = nextId('C', ev.circuits); ev.circuits.push({id, name:'New circuit', A:16, mm:2.5, div:0.6}); openCirc = id; changed({}); });
  const cc = ev.circuits.find(c => c.id === openCirc);
  if (cc && $('circF')){
    const cf = [{k:'name',label:'Name',type:'text',wide:true}, {k:'A',label:'Breaker (A)',type:'sel',num:true,opts:[6,10,16,20,25,32,40].map(a => [a, a + ' A'])}, {k:'mm',label:'Cable (mm²)',type:'sel',num:true,opts:[1.5,2.5,4,6,10].map(a => [a, a + ' mm²'])}, NUM('div','Share on at once (0–1)',{step:0.1,min:0,max:1})];
    $('circF').innerHTML = formHTML(cc, cf); bindForm($('circF'), cc, cf);
    $('delCirc').addEventListener('click', () => { snap(); ev.circuits = ev.circuits.filter(c => c.id !== cc.id); ev.pts.forEach(p => { if (p.c === cc.id) p.c = ''; }); openCirc = null; changed({}); });
  }
}

/* ================= water ================= */
export function renderWater(){
  const r = waterCalc(), w = L.water;
  let o = `<h3>Water system</h3><p class="muted">City water fills the roof tank through the pump. Taps and the shower are fed by gravity from the tank down the riser (blue). Drains (brown) fall to the soil stack and out to the side road.</p>`;
  r.warn.forEach(x => o += `<p>${pill('warn')} ${esc(x)}</p>`);
  if (r.tank){
    o += `<div class="big"><div><b>${r.tank.cap || 1500} L</b><span>tank, about ${r.days.toFixed(1)} days for ${w.people} people</span></div><div><b>${r.outletZ.toFixed(1)} m</b><span>tank outlet above the street</span></div><div><b>${(r.massKg/1000).toFixed(1)} t</b><span>tank full, on the roof</span></div></div>`;
    if (r.pumpNeed != null){
      o += `<p>${pill(r.pumpOk ? 'ok' : 'warn')} The pump has to lift water about <b>${r.pumpNeed.toFixed(1)} m</b> (height plus pipe friction). Its rating here is ${w.pumpHead} m, so ${r.pumpOk ? 'it has enough margin' : 'it is near or past its limit'}. Filling the empty tank takes about ${Math.round(r.fillMin)} minutes.</p>`;
      o += `<p>${pill(r.mainsHead > r.mainsLift ? 'ok' : 'warn')} City pressure of ${w.mainsBar} bar lifts water about ${r.mainsHead.toFixed(1)} m, and the tank inlet is ${r.mainsLift.toFixed(1)} m up, so ${r.mainsHead > r.mainsLift ? 'the tank could fill without the pump when pressure is good' : 'the tank cannot fill without the pump'}.</p>`;
    }
    o += `<table class="t"><thead><tr><th>Tap or fixture</th><th class="n">Still</th><th class="n">Alone</th><th class="n">Busy</th><th><span class="sr">Status</span></th></tr></thead><tbody>${r.fix.map(x => `<tr><td><button class="linkish" data-p="${esc(x.p.id)}">${esc(itemName('water', x.p))}</button><br><span class="muted">${esc(floorName(x.p.f))} · needs about ${x.need} bar</span></td><td class="n">${x.static.toFixed(2)}</td><td class="n">${x.alone.toFixed(2)}</td><td class="n">${x.busy.toFixed(2)}</td><td>${pill(x.st)}</td></tr>`).join('')}</tbody></table>
    <p class="muted">Pressures in bar. Still: no water flowing. Alone: only this tap open. Busy: about 40% of all taps open at once.</p>`;
    const weak = r.fix.filter(x => x.st !== 'ok');
    if (weak.length) o += `<div class="card"><p><b>What the numbers say.</b> ${weak.map(x => esc(itemName('water', x.p))).join(', ')} ${weak.length > 1 ? 'get' : 'gets'} weak pressure because ${weak.length > 1 ? 'they sit' : 'it sits'} close below the tank. Every metre of height between the tank and a tap gives only 0.1 bar. Raising the tank stand, or a small booster pump after the tank, fixes this.</p></div>`;
  }
  o += `<h4>Settings</h4><div id="wF"></div><p class="muted">Pipe friction uses the Hazen–Williams formula for PPR pipe, with 30% added for bends and fittings. The riser and the soil stack are the two rings on the plan. A licensed plumber must check the real system.</p>`;
  $('pane-water').innerHTML = o;
  const wf = [NUM('people','People in the house',{step:1,min:1,max:30}), NUM('mainsBar','City water pressure (bar)',{step:0.1,min:0,max:6}), NUM('pumpHead','Pump rated lift (m)',{step:1,min:1}), NUM('pumpLps','Pump flow (litres a second)',{step:0.1,min:0.1}),
    NUM('riserX','Riser from the neighbour wall (m)',{min:0}), NUM('riserY','Riser from the highway (m)',{min:0}), NUM('stackX','Soil stack from the neighbour wall (m)',{min:0}), NUM('stackY','Soil stack from the highway (m)',{min:0}),
    {k:'mainD',label:'Riser pipe size',type:'sel',num:true,opts:[[20,'20 mm'],[25,'25 mm'],[32,'32 mm'],[40,'40 mm']]}, {k:'branchD',label:'Branch pipe size',type:'sel',num:true,opts:[[20,'20 mm'],[25,'25 mm'],[32,'32 mm']]}];
  $('wF').innerHTML = formHTML(w, wf); bindForm($('wF'), w, wf);
  $('pane-water').querySelectorAll('button[data-p]').forEach(b => b.addEventListener('click', () => hub.selectItem({t:'water', id:b.dataset.p})));
}

/* ================= part info ================= */
export function renderPartCard(){
  const c = C[V.part]; if (!c) return;
  const absLine = c.glass ? `about ${Math.round(c.abs*100)}% of sunlight passes through as heat` : `about ${Math.round(c.abs*100)}% of sunlight absorbed`;
  const fi = hub.faceInfo;
  let sun = '';
  if (fi && fi.k === V.part) sun = `<div class="sunnow">Sun on the face you chose at ${fmtTime(V.hour)}: <b>${fi.now} W/m²</b>${fi.shade ? ' (in shade now)' : ''}<br>${c.glass ? 'Heat let in' : 'Heat absorbed'} over the whole day: about <b>${fi.day.toFixed(1)}</b> kWh/m²</div>`;
  else if (V.part !== 'neighbour') sun = `<div class="sunnow">Click this part in the model to see how much sun that face gets.</div>`;
  $('props').innerHTML = `<div class="card props"><h3>${esc(c.name)}</h3><div class="muted" lang="vi">${esc(c.vn)}</div>
    <dl><dt>Type</dt><dd>${esc(c.type)}</dd><dt>Layers</dt><dd><ul>${c.layers.map(l => `<li>${esc(l)}</li>`).join('')}</ul></dd><dt>Typical U-value</dt><dd>${esc(c.u)}</dd><dt>Heat delay</dt><dd>${esc(c.lag)}</dd><dt>Sunlight</dt><dd>${esc(absLine)}</dd></dl>
    ${sun}<p>${esc(c.heat)}</p>${c.fix !== '—' ? `<p class="muted"><b>What helps:</b> ${esc(c.fix)}</p>` : ''}</div>`;
  $('browser').innerHTML = Object.keys(C).map(k => `<button class="btn sm" data-k="${k}" aria-pressed="${k === V.part}">${esc(C[k].name)}</button>`).join('');
}
export function initPanels(){
  $('browser').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b){ hub.faceInfo = null; hub.selectPart(b.dataset.k); } });
  hub.renderPartCard = renderPartCard;
  hub.selectPart = k => { V.part = k; V.sel = null; hub.setTab('part'); renderPartCard(); hub.three?.highlight(); };
}
