// names.js: plain names for things, used by several screens.

import { FURN, ELEC, WATER } from './data.js';

export const wallName = w => ({front:'highway facade', back:'back wall', road:'side-road wall', party:'neighbour wall'})[w] || w;

export function itemName(t, o){
  if (!o) return '';
  if (t === 'room') return o.name || 'Room';
  if (t === 'open') return `${({open:'Open side', glass:'Glass door', window:'Window', louvre:'Louvred vent', door:'Door'})[o.type] || 'Opening'} on the ${wallName(o.wall)}`;
  if (t === 'stair') return ({spiral:'Spiral stair', L:'L-shaped stair', straight:'Straight stair'})[o.type] || 'Stair';
  if (t === 'furn') return (FURN[o.k] || {}).n || o.k;
  if (t === 'elec') return o.name || (ELEC[o.k] || {}).n || o.k;
  if (t === 'water') return o.name || (WATER[o.k] || {}).n || o.k;
  return '';
}
