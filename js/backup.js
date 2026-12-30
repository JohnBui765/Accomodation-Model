// backup.js: back up and restore all saved data, as a JSON file or as text,
// and reset to the first guess.

import { L, V, setLayout, snap, changed } from './state.js';
import { DEFAULT } from './data.js';
import { PREFIX } from './config.js';
import { $, clone } from './util.js';
import { migrate } from './migrate.js';
import { exportAll } from './storage.js';
import { say } from './messages.js';

const note = t => { $('saveMsg').textContent = t; say(t); };

// A backup file holds {app, layout, settings}. A bare layout (copied from the old
// Claude page) is accepted too. Either way it is checked and upgraded by migrate().
function readBackup(obj){
  const layout = obj && obj.layout && obj.layout.rooms ? obj.layout : obj;
  return {layout:migrate(layout, DEFAULT), settings:obj && obj.settings};
}
function apply({layout, settings}){
  snap(); setLayout(layout); V.sel = null;
  if (settings && typeof settings === 'object') ['lvl','month','hour','heat','ef'].forEach(k => { if (settings[k] != null) V[k] = settings[k]; });
  changed({site:true});
}

async function download(){
  try {
    const data = await exportAll(); data.layout = L;     // always the layout on screen
    const blob = new Blob([JSON.stringify(data, null, 1)], {type:'application/json'}), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${PREFIX}backup-${new Date().toLocaleDateString('en-CA')}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    note('Backup file made. On an iPhone it goes to the Files app, in Downloads.');
  } catch (e){ note('The backup file could not be made here. Use "Copy or paste text" instead.'); }
}

export function initBackup(){
  $('exportBtn').addEventListener('click', download);
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { try { apply(readBackup(JSON.parse(rd.result))); note('Backup loaded. Undo brings back what you had before.'); } catch (err){ note('That file could not be loaded: ' + err.message); } };
    rd.onerror = () => note('That file could not be read.');
    rd.readAsText(f); e.target.value = '';
  });
  $('copyBtn').addEventListener('click', () => { $('dlgText').value = JSON.stringify(L); $('dlgMsg').textContent = ''; $('dlg').showModal(); });
  $('dlgClose').addEventListener('click', () => $('dlg').close());
  $('dlgCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('dlgText').value); $('dlgMsg').textContent = 'Copied.'; } catch (e){ $('dlgText').select(); $('dlgMsg').textContent = 'Select all and copy with Ctrl+C (or tap and hold on iPhone).'; } });
  $('dlgLoad').addEventListener('click', () => { try { apply(readBackup(JSON.parse($('dlgText').value))); $('dlg').close(); note('Layout loaded. Undo brings back what you had before.'); } catch (err){ $('dlgMsg').textContent = 'That text is not a layout: ' + err.message; } });
  let armed = null;
  $('resetBtn').addEventListener('click', () => {      // two clicks, so it can't happen by accident
    const b = $('resetBtn');
    if (!armed){ b.textContent = 'Click again to reset'; armed = setTimeout(() => { armed = null; b.textContent = 'Reset to first guess'; }, 4000); return; }
    clearTimeout(armed); armed = null; b.textContent = 'Reset to first guess';
    apply({layout:migrate(clone(DEFAULT), DEFAULT)}); note('Back to the first guess. Undo brings your changes back.');
  });
}
