// tests/server.mjs: a tiny web server for the tests. It serves the repo at
// http://127.0.0.1:<port>/Accomodation-Model/ like GitHub Pages does, and can
// pretend a new version was released (for the update test).

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {'.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml', '.txt':'text/plain'};
export const BASE = '/Accomodation-Model/';

export function startServer(port = 0){
  const state = {swVersion:null, missing:new Set()};
  const server = http.createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p.startsWith(BASE)){ res.writeHead(404); return res.end('not found'); }
    p = p.slice(BASE.length) || 'index.html';
    if (p.endsWith('/')) p += 'index.html';
    if (state.missing.has(p)){ res.writeHead(404); return res.end('missing'); }
    try {
      let body = await readFile(join(ROOT, p));
      if (p === 'sw.js' && state.swVersion) body = Buffer.from(body.toString().replace(/const VERSION = '[^']+'/, `const VERSION = '${state.swVersion}'`));
      res.writeHead(200, {'Content-Type':TYPES[extname(p)] || 'application/octet-stream', 'Cache-Control':'no-cache'});
      res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({server, state, url:`http://127.0.0.1:${server.address().port}${BASE}`})));
}
