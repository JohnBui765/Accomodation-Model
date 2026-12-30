// state.js: the layout being edited, the view settings, undo/redo, and a simple
// "something changed" signal that the screens listen to.

export let L = null;                       // the layout (rooms, furniture, wiring, pipes...)
export function setLayout(next){ L = next; }

// View settings: what is shown and selected. Saved separately from the layout.
export const V = {
  lvl:3, exp:0, show:{furn:true, elec:true, water:true, xray:false, nb:true, lab:true},
  month:3, hour:16, heat:'off', tab:'view', ef:1, sel:null, part:'roofSlab', zoom:1
};

// Shared functions that screens register so other screens can call them
// without importing each other (keeps the modules independent).
export const hub = {};

const listeners = [];
export function onChange(fn){ listeners.push(fn); }
export function changed(opt = {}){ listeners.forEach(fn => fn(opt)); }

/* ----- undo / redo: whole-layout snapshots ----- */
const UNDO = [], REDO = [];
export function snap(){ UNDO.push(JSON.stringify(L)); if (UNDO.length > 100) UNDO.shift(); REDO.length = 0; }
export const canUndo = () => UNDO.length > 0, canRedo = () => REDO.length > 0;
export function undo(){ if (!UNDO.length) return false; REDO.push(JSON.stringify(L)); L = JSON.parse(UNDO.pop()); return true; }
export function redo(){ if (!REDO.length) return false; UNDO.push(JSON.stringify(L)); L = JSON.parse(REDO.pop()); return true; }

/* ----- finding the selected item ----- */
export const LISTS = {room:() => L.rooms, open:() => L.openings, stair:() => L.stairs, furn:() => L.furn, elec:() => L.elec.pts, water:() => L.water.pts};
export const PREF = {room:'r', open:'o', stair:'s', furn:'u', elec:'e', water:'w'};
export const findSel = s => s && LISTS[s.t] ? LISTS[s.t]().find(o => o.id === s.id) || null : null;
export function nextId(prefix, arr){ let n = 0; arr.forEach(o => { const m = String(o.id).match(/\d+$/); if (m) n = Math.max(n, +m[0]); }); return prefix + (n + 1); }
