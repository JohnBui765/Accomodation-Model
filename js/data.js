// data.js: loads the content files in data/ and keeps them in one place.
//
// Content (part descriptions, furniture names and sizes, the first-guess
// layout, the glossary) lives in JSON so it can be fixed without touching JS.
// Other modules import these names; they are filled in by loadData().

import { SHAPES } from './shapes.js';

export let C = {};            // building parts: name, colour, layers, heat notes
export let USES = {};         // room uses: name and colours
export let FURN = {};         // furniture kinds: name, size, and the drawing recipe from shapes.js
export let ELEC = {};         // electric item kinds
export let WATER = {};        // water item kinds
export let CABLE_A = {};      // cable size (mm²) → safe current (A)
export let CIRC_COLORS = [];  // one colour per circuit
export let PIPE_ID = {};      // pipe size (mm) → inside diameter (m)
export let DEFAULT = null;    // the first-guess layout

const hex = s => parseInt(String(s).replace('#', ''), 16);

// Turn the raw JSON into the shapes the rest of the code expects.
// Kept separate from loadData so the tests can call it with files read from disk.
export function applyData({parts, catalog, layout}){
  C = {}; for (const [k, v] of Object.entries(parts)) C[k] = Object.assign({}, v, {color:hex(v.color)});
  USES = {}; for (const [k, v] of Object.entries(catalog.uses)) USES[k] = {n:v.name, c:hex(v.floor), p:v.plan};
  FURN = {}; for (const [k, v] of Object.entries(catalog.furniture)) FURN[k] = {n:v.name, w:v.w, d:v.d, h:v.h, draw:SHAPES[k] || SHAPES.generic};
  ELEC = {}; for (const [k, v] of Object.entries(catalog.electric)) ELEC[k] = {n:v.name, z:v.z, W:v.watts, pf:v.pf};
  WATER = {}; for (const [k, v] of Object.entries(catalog.water)) WATER[k] = {n:v.name, z:v.z, q:v.flow};
  CABLE_A = catalog.cableAmps; CIRC_COLORS = catalog.circuitColours; PIPE_ID = catalog.pipeInnerDiameter;
  DEFAULT = layout;
}

async function getJSON(name){
  const res = await fetch(`data/${name}.json`);
  if (!res.ok) throw new Error(`The file data/${name}.json could not be loaded (${res.status}).`);
  return res.json();
}

export async function loadData(){
  const [parts, catalog, layout] = await Promise.all(['parts', 'catalog', 'default-layout'].map(getJSON));
  applyData({parts, catalog, layout});
}

// The glossary is only needed when its section comes into view.
export const loadGlossary = () => getJSON('glossary');
