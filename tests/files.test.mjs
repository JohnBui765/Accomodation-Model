// tests/files.test.mjs: checks the repo itself: the offline file list, version
// numbers, the manifest, icons, and that no private details slipped in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const txt = f => readFile(new URL(f, root), 'utf8');
const exists = f => stat(new URL(f, root)).then(() => true, () => false);

test('every module is cached for offline use, and every cached file exists', async () => {
  const sw = await txt('sw.js'), list = JSON.parse(sw.match(/SHELL_FILES = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
  for (const f of await readdir(new URL('js/', root))) assert.ok(list.includes('js/' + f), 'sw.js is missing js/' + f);
  for (const f of list) if (f !== './') assert.ok(await exists(f), 'missing file ' + f);
});
test('the version in sw.js and js/config.js match', async () => {
  const a = (await txt('sw.js')).match(/VERSION = '([^']+)'/)[1], b = (await txt('js/config.js')).match(/VERSION = '([^']+)'/)[1];
  assert.equal(a, b);
});
test('manifest id, start_url and scope follow the rules', async () => {
  const m = JSON.parse(await txt('manifest.json'));
  assert.equal(m.id, '/Accomodation-Model/'); assert.equal(m.start_url, './'); assert.equal(m.scope, './');
  assert.ok(m.icons.some(i => i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(await exists(i.src), i.src);
});
test('every icon and splash screen named in index.html exists', async () => {
  const html = await txt('index.html');
  for (const [, href] of html.matchAll(/href="(icons\/[^"]+)"/g)) assert.ok(await exists(href), href);
});
// Names and places that must never be committed are listed one per line (capitals count) in
// tests/private-words.txt. That file is in .gitignore, so the list itself stays on your computer.
async function privateWords(){
  try { return (await txt('tests/private-words.txt')).split('\n').map(w => w.trim()).filter(w => w && !w.startsWith('#')); }
  catch { return []; }
}
test('no private details in the repo files', async () => {
  const words = await privateWords();
  const files = ['index.html','manifest.json','sw.js','CLAUDE.md','README.md','package.json','css/app.css'];
  for (const f of await readdir(new URL('tests/', root))) if (f !== 'files.test.mjs' && f !== 'private-words.txt') files.push('tests/' + f);
  for (const f of await readdir(new URL('js/', root))) files.push('js/' + f);
  for (const f of await readdir(new URL('data/', root))) files.push('data/' + f);
  for (const f of files){
    if (!await exists(f)) continue;
    const t = await txt(f);
    assert.ok(!/[\w.+-]+@(gmail|yahoo|hotmail|outlook)\.com/i.test(t), f + ' has an email address');
    for (const w of words) assert.ok(!new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(t), f + ' contains a private word from tests/private-words.txt');
    assert.ok(!/\b\d{1,2}\.\d{4,},\s*\d{2,3}\.\d{4,}\b/.test(t), f + ' has map coordinates');
  }
});
