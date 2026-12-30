// main.js: starts the app.
//
// Order: draw the panels from the layout as fast as possible (the first screen
// is usable before the 3D library has even loaded), then load three.js and
// draw the house, then register the service worker for offline use.

import { VERSION } from './config.js';
import { $, debounce, clone } from './util.js';
import { L, V, hub, setLayout, onChange, changed, undo, redo, canUndo, canRedo } from './state.js';
import { loadData, DEFAULT } from './data.js';
import { migrate } from './migrate.js';
import { initStorage, get, set, status } from './storage.js';
import { show, hide, say } from './messages.js';
import { initViewPanel, syncView, renderOrient, drawChart, renderWhy, setTab } from './viewpanel.js';
import { initEditor, renderPlan, renderProps, renderTodo } from './editor.js';
import { initPanels, renderElec, renderWater, renderPartCard } from './panels.js';
import { initBackup } from './backup.js';
import { loadThree, init3D } from './scene.js';
import { startUpdates } from './update.js';

const saveLayout = debounce(() => set('layout', L).then(ok => { if (!ok && !status.ok) storageMessage(); }), 300);
hub.saveSettings = debounce(() => set('settings', {lvl:V.lvl, month:V.month, hour:V.hour, heat:V.heat === 'day' ? 'off' : V.heat, ef:V.ef, show:V.show}), 500);

function storageMessage(){
  show('storage', 'Saving is switched off in this browser, so changes last only until you close the app. Use "Back up to a file" in Edit plan to keep your work.', {kind:'warn'});
}
function updUndo(){ $('undo').disabled = !canUndo(); $('redo').disabled = !canRedo(); }

// Everything that must happen after any change to the layout.
let lastSide = null;
function onLayoutChange(){
  saveLayout();
  if (hub.three){ hub.three.build(); if (lastSide && lastSide !== L.site.sideRoad) setTimeout(() => hub.three.cam('corner'), 80); }
  lastSide = L.site.sideRoad;
  renderPlan(); renderProps(); renderTodo(); renderElec(); renderWater(); renderOrient(); drawChart(); renderWhy(); updUndo();
  if (V.tab === 'part') renderPartCard();
}

async function boot(){
  $('ver').textContent = 'Version ' + VERSION;
  if (matchMedia('(pointer: coarse)').matches) $('hint').textContent = 'Drag to rotate · two fingers to pan and zoom · tap anything to select it';
  try { await loadData(); }
  catch (e){
    $('status').textContent = 'The house data could not be loaded.';
    show('data', (navigator.onLine ? 'A file is missing: ' + e.message : 'You are offline and this app has not been saved for offline use yet.') + ' Reload to try again.', {kind:'warn', action:{label:'Reload', run:() => location.reload()}});
    return;
  }
  await initStorage();
  if (!status.ok) storageMessage();
  let saved = null;
  try { saved = await get('layout'); } catch (e){ saved = null; }
  try { setLayout(migrate(saved || clone(DEFAULT), DEFAULT)); }
  catch (e){ setLayout(migrate(clone(DEFAULT), DEFAULT)); show('migrate', 'The saved layout could not be read, so the first guess is shown. ' + e.message, {kind:'warn'}); }
  const st = await get('settings').catch(() => null);
  if (st && typeof st === 'object'){ ['lvl','month','hour','heat','ef'].forEach(k => { if (st[k] != null) V[k] = st[k]; }); if (st.show) Object.assign(V.show, st.show); }
  lastSide = L.site.sideRoad;

  initViewPanel(); initEditor(); initPanels(); initBackup();
  onChange(onLayoutChange);
  $('undo').addEventListener('click', () => { if (undo()){ V.sel = null; changed({}); say('Undone'); } });
  $('redo').addEventListener('click', () => { if (redo()){ V.sel = null; changed({}); say('Redone'); } });
  document.addEventListener('keydown', e => {     // Ctrl+Z / Ctrl+Y anywhere except while typing
    if (!(e.ctrlKey || e.metaKey) || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'z'){ e.preventDefault(); (e.shiftKey ? redo() : undo()) && (V.sel = null, changed({})); }
    if (k === 'y'){ e.preventDefault(); redo() && (V.sel = null, changed({})); }
  });
  syncView(); setTab('view'); onLayoutChange();
  document.body.dataset.ready = '1';                    // the first screen is usable now
  // A handle for the browser console and the tests: type houseApp.layout to see the data.
  globalThis.houseApp = { get layout(){ return L; }, view:V, hub };

  addEventListener('offline', () => show('net', 'You are offline. Everything still works, and changes save on this device.'));
  addEventListener('online', () => hide('net'));

  // The 3D view comes second, so it never holds up the first screen.
  setTimeout(async () => {
    try { await loadThree(); hub.three = init3D($('view')); hub.three.update({vis:true, sun:true, heat:V.heat !== 'off'}); }
    catch (e){ $('status').textContent = 'The 3D view could not start in this browser. The plan, electric and water screens still work.'; console.error(e); }
  }, 0);
  startUpdates();
}
boot();
