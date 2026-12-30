// util.js: small helpers used everywhere. No DOM work except $().

export const $ = id => document.getElementById(id);

// Escape text before it goes into an HTML string, so names can't inject markup.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const r2 = v => Math.round(v * 100) / 100;        // round to centimetres
export const snap5 = v => Math.round(v * 20) / 20;       // round to 5 cm
export const clone = o => JSON.parse(JSON.stringify(o));
export const norm360 = b => ((b % 360) + 360) % 360;     // any angle into 0–359
export const rad = d => d * Math.PI / 180;
export const deg = r => r * 180 / Math.PI;
export const num = (v, fallback = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };

// Run fn at most once per `ms`, after the last call (for saving and rebuilding).
export function debounce(fn, ms){ let t = null; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

/* ----- intervals on a line: [[start, end], ...] ----- */
export function unionIv(iv){
  iv = iv.filter(a => a[1] - a[0] > 1e-4).sort((a, b) => a[0] - b[0]);
  const out = [];
  iv.forEach(a => { const last = out[out.length - 1]; if (last && a[0] <= last[1] + 1e-4) last[1] = Math.max(last[1], a[1]); else out.push([a[0], a[1]]); });
  return out;
}
export function subIv(iv, cuts){
  let out = iv;
  cuts.forEach(([c0, c1]) => {
    const next = [];
    out.forEach(([a, b]) => { if (c1 <= a || c0 >= b){ next.push([a, b]); return; } if (c0 > a) next.push([a, c0]); if (c1 < b) next.push([c1, b]); });
    out = next;
  });
  return out.filter(a => a[1] - a[0] > 0.02);
}

/* ----- rectangles ----- */
export const inRect = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d;

// Split `rect` into a grid by the edges of `cuts`, label each cell with cls(cx, cy)
// (null = leave the cell out), and merge neighbouring cells in a row that share a label.
export function cells(rect, cuts, cls){
  const xs = new Set([rect.x, rect.x + rect.w]), ys = new Set([rect.y, rect.y + rect.d]);
  cuts.forEach(c => {
    [c.x, c.x + c.w].forEach(v => { if (v > rect.x && v < rect.x + rect.w) xs.add(r2(v)); });
    [c.y, c.y + c.d].forEach(v => { if (v > rect.y && v < rect.y + rect.d) ys.add(r2(v)); });
  });
  const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b), out = [];
  for (let j = 0; j < Y.length - 1; j++){
    let run = null;
    for (let i = 0; i < X.length - 1; i++){
      const c = cls((X[i] + X[i+1]) / 2, (Y[j] + Y[j+1]) / 2);
      if (run && run.c === c && c !== null){ run.x1 = X[i+1]; continue; }
      if (run && run.c !== null) out.push(run);
      run = {c, x0:X[i], x1:X[i+1], y0:Y[j], y1:Y[j+1]};
    }
    if (run && run.c !== null) out.push(run);
  }
  return out;
}

// Length of a path made of straight, axis-aligned legs [[x,y,z], ...].
export const plen = pts => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.abs(pts[i][0]-pts[i-1][0]) + Math.abs(pts[i][1]-pts[i-1][1]) + Math.abs(pts[i][2]-pts[i-1][2]); return s; };
