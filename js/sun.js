// sun.js: where the sun is, and how strong it is, in Ho Chi Minh City.
// Pure maths, no DOM, so it can be tested on its own.

import { rad, norm360 } from './util.js';

const LAT = rad(10.8);                                       // latitude of HCMC
const DOY = [15,46,74,105,135,166,196,227,258,288,319,349];  // middle day of each month

// Sun altitude (up from the horizon) and azimuth (bearing, clockwise from north), in radians.
export function sunAt(month, hour){
  const n = DOY[month], dec = rad(23.45 * Math.sin(2 * Math.PI * (284 + n) / 365)), H = rad(15 * (hour - 12));
  const sa = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H);
  const alt = Math.asin(Math.max(-1, Math.min(1, sa)));
  let az = Math.acos(Math.max(-1, Math.min(1, (Math.sin(dec) - Math.sin(alt) * Math.sin(LAT)) / (Math.cos(alt) * Math.cos(LAT)))));
  if (H > 0) az = 2 * Math.PI - az;
  return {alt, az};
}

// Direction to the sun in the model's frame: +z is where the highway facade faces, +y is up.
export function sunVec(sun, faceDeg){
  const d = sun.az - rad(faceDeg), c = Math.cos(sun.alt);
  return {x:-Math.sin(d) * c, y:Math.sin(sun.alt), z:Math.cos(d) * c};
}

// Clear-sky direct sunlight (W/m² facing the sun) and diffuse sky light (W/m² on flat ground).
export function beam(alt){ if (alt <= 0.01) return 0; return 1353 * Math.pow(0.7, Math.pow(1 / Math.sin(alt), 0.678)); }
export const diffuse = alt => alt <= 0 ? 0 : 110 * Math.pow(Math.sin(alt), 0.3);

const DIRS = ['north','north-north-east','north-east','east-north-east','east','east-south-east','south-east','south-south-east','south','south-south-west','south-west','west-south-west','west','west-north-west','north-west','north-north-west'];
export const dirName = b => DIRS[Math.round(norm360(b) / 22.5) % 16];
export const fmtTime = t => { const h = Math.floor(t), m = Math.round((t - h) * 60); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
