// tests/browser.test.mjs: drives the real app in Chrome (Puppeteer) at iPhone size
// and desktop size. Run with: npm test   (needs Node 22 or newer)
//
// Each test opens the app in a fresh, empty browser profile, so tests never share
// saved data. houseApp (set in js/main.js) lets a test read the layout directly.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer';
import { startServer } from './server.mjs';

const DEVICES = {
  iphone:  {width:375, height:812, deviceScaleFactor:3, isMobile:true, hasTouch:true},
  desktop: {width:1440, height:900, deviceScaleFactor:1, isMobile:false, hasTouch:false},
};
let browser, srv;

before(async () => {
  srv = await startServer();
  browser = await puppeteer.launch({args:['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
});
after(async () => { await browser?.close(); srv?.server.close(); });

// Open the app in a new empty profile. Returns {page, errors, ctx, readyMs}.
async function open(device, {prep, wait3D = false} = {}){
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('page error: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/GPU stall|WebGL/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.setViewport(DEVICES[device]);
  if (prep) await prep(page);
  const t0 = Date.now();
  await page.goto(srv.url, {waitUntil:'domcontentloaded'});
  await page.waitForSelector('body[data-ready="1"], .msg.warn', {timeout:15000});
  const readyMs = Date.now() - t0;
  if (wait3D) await page.waitForFunction(() => globalThis.houseApp?.hub.three, {timeout:20000});
  return {page, errors, ctx, readyMs};
}
const L = page => page.evaluate(() => JSON.parse(JSON.stringify(houseApp.layout)));
const pause = ms => new Promise(r => setTimeout(r, ms));
async function tab(page, t){ await page.click(`#tab-${t}`); await page.waitForSelector(`#pane-${t}.on`); }
// choose an item from the accessible list in Edit plan (the way VoiceOver users pick items)
async function pick(page, value, floor){
  await tab(page, 'edit');
  if (floor != null) await page.click(`#efloor button[data-v="${floor}"]`);
  await page.select('#itemList', value);
  await page.waitForSelector('#toSite');
}
// type a value into a form box and leave it, as a person would
async function setField(page, sel, value){
  await page.$eval(sel, (e, v) => { e.focus(); e.value = v; e.dispatchEvent(new Event('change', {bubbles:true})); }, String(value));
}

for (const device of Object.keys(DEVICES)){

  test(`${device}: opens fast, draws the 3D house, no errors`, async () => {
    const {page, errors, ctx, readyMs} = await open(device, {wait3D:true});
    assert.ok(readyMs < 3000, `first screen ready in ${readyMs} ms`);
    const st = await page.evaluate(() => houseApp.hub.three.stats());
    assert.ok(st.meshes > 50 && st.meshes < 900, `meshes after merging: ${st.meshes}`);
    assert.match(await page.$eval('#ver', e => e.textContent), /Version \d+\.\d+\.\d+/);
    await pause(500);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  test(`${device}: tabs work by tap and by arrow keys`, async () => {
    const {page, errors, ctx} = await open(device);
    for (const t of ['edit', 'elec', 'water', 'part', 'view']) await tab(page, t);
    await page.focus('#tab-view'); await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-edit');
    assert.ok(await page.$('#pane-edit.on'));
    assert.deepEqual(errors, []); await ctx.close();
  });

  test(`${device}: view controls (floor, heat, shows, hour)`, async () => {
    const {page, errors, ctx} = await open(device, {wait3D:true});
    await page.click('#lvl button[data-v="1"]');
    assert.equal(await page.evaluate(() => houseApp.view.lvl), 1);
    await page.click('#heat button[data-v="now"]');
    assert.equal(await page.evaluate(() => houseApp.view.heat), 'now');
    await page.click('#heat button[data-v="day"]');
    await page.waitForFunction(() => houseApp.view.heat === 'day', {timeout:10000});
    await page.click('#shows input[data-s="furn"]');
    assert.equal(await page.evaluate(() => houseApp.view.show.furn), false);
    await page.$eval('#hour', e => { e.value = '15'; e.dispatchEvent(new Event('input', {bubbles:true})); });
    assert.match(await page.$eval('#hourV', e => e.textContent), /3/);
    await pause(300); assert.deepEqual(errors, []); await ctx.close();
  });

  test(`${device}: edit a room from the list, then undo and redo`, async () => {
    const {page, errors, ctx} = await open(device);
    await pick(page, 'room:r1', 0);
    await setField(page, '#propsCard input[data-k="w"]', 4.5);
    await page.waitForFunction(() => houseApp.layout.rooms[0].w === 4.5);
    await page.click('#undo'); assert.equal((await L(page)).rooms[0].w, 5);
    await page.click('#redo'); assert.equal((await L(page)).rooms[0].w, 4.5);
    assert.deepEqual(errors, []); await ctx.close();
  });

  test(`${device}: add, duplicate, nudge with arrows and delete an item`, async () => {
    const {page, errors, ctx} = await open(device);
    await tab(page, 'edit');
    const n0 = (await L(page)).furn.length;
    await page.select('#addSel', 'furn:sofa'); await page.click('#addBtn');
    assert.equal((await L(page)).furn.length, n0 + 1);
    await page.click('#dupBtn');
    assert.equal((await L(page)).furn.length, n0 + 2);
    const before = (await L(page)).furn.at(-1);
    await page.$eval('#plan', e => e.focus()); await page.keyboard.press('ArrowUp');
    const moved = (await L(page)).furn.at(-1);
    assert.equal(Math.round((moved.y - before.y) * 100), 5);
    await page.keyboard.press('Delete');
    assert.equal((await L(page)).furn.length, n0 + 1);
    assert.deepEqual(errors, []); await ctx.close();
  });

  test(`${device}: drag furniture on the plan`, async () => {
    const {page, errors, ctx} = await open(device);
    await tab(page, 'edit');
    const id = (await L(page)).furn.find(p => p.f === 1 && p.k === 'bedDouble').id;
    const before = (await L(page)).furn.find(p => p.id === id);
    const el = await page.$(`#plan [data-t="furn"][data-id="${id}"]`);
    await el.scrollIntoView();
    const b = await el.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (DEVICES[device].hasTouch){
      await page.touchscreen.touchStart(x, y); await page.touchscreen.touchMove(x, y - 20); await page.touchscreen.touchMove(x, y - 40); await page.touchscreen.touchEnd();
    } else {
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 20, {steps:4}); await page.mouse.move(x, y - 40, {steps:4}); await page.mouse.up();
    }
    const now = (await L(page)).furn.find(p => p.id === id);
    assert.ok(now.x !== before.x || now.y !== before.y, 'the bed moved');
    await page.click('#undo');
    assert.deepEqual((await L(page)).furn.find(p => p.id === id), before, 'undo puts it back');
    assert.deepEqual(errors, []); await ctx.close();
  });

  test(`${device}: electric and water screens recalculate`, async () => {
    const {page, errors, ctx} = await open(device);
    await tab(page, 'elec');
    await page.click('#pane-elec button[data-c="C1"]');
    await page.waitForSelector('#circF select[data-k="A"]');
    await page.select('#circF select[data-k="A"]', '40');
    assert.equal((await L(page)).elec.circuits.find(c => c.id === 'C1').A, 40);
    assert.match(await page.$eval('#pane-elec', e => e.textContent), /C1/);
    await tab(page, 'water');
    await setField(page, '#wF input[data-k="people"]', 8);
    await page.waitForFunction(() => houseApp.layout.water.people === 8);
    assert.match(await page.$eval('#pane-water', e => e.textContent), /8 people/);
    assert.deepEqual(errors, []); await ctx.close();
  });

  test(`${device}: flipping the side road redraws the house`, async () => {
    const {page, errors, ctx} = await open(device, {wait3D:true});
    await tab(page, 'edit');
    await page.waitForSelector('#propsCard select[data-k="sideRoad"]');
    await page.select('#propsCard select[data-k="sideRoad"]', 'right');
    assert.equal((await L(page)).site.sideRoad, 'right');
    await pause(400); assert.deepEqual(errors, []); await ctx.close();
  });

  test(`${device}: changes are saved on the device and survive a reload`, async () => {
    const {page, errors, ctx} = await open(device);
    await pick(page, 'room:r1', 0);
    await setField(page, '#propsCard input[data-k="name"]', 'Front café');
    await pause(800);                                  // the save waits 300 ms after the last change
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('body[data-ready="1"]');
    assert.equal((await L(page)).rooms[0].name, 'Front café');
    assert.deepEqual(errors, []); await ctx.close();
  });

  test(`${device}: every button and box is at least 44 px`, async () => {
    const {page, ctx} = await open(device);
    for (const t of ['view', 'edit', 'elec', 'water', 'part']){
      await tab(page, t);
      const small = await page.evaluate(() => [...document.querySelectorAll('button, select, input[type=number], input[type=text], input[type=range]')]
        .filter(e => e.offsetParent && !e.closest('svg'))
        .map(e => ({e, r:e.getBoundingClientRect()})).filter(({r}) => r.width > 0 && r.height < 43.5)
        .map(({e, r}) => (e.id || e.textContent.trim().slice(0, 20) || e.tagName) + ' ' + Math.round(r.height)));
      assert.deepEqual(small, [], `small targets on ${t}`);
    }
    await ctx.close();
  });

  test(`${device}: every input has a label`, async () => {
    const {page, ctx} = await open(device);
    await pick(page, 'room:r1', 0);
    const bare = await page.evaluate(() => [...document.querySelectorAll('input:not([type=hidden]):not([type=file]), select, textarea')]
      .filter(e => !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')).map(e => e.id || e.outerHTML.slice(0, 60)));
    assert.deepEqual(bare, []); await ctx.close();
  });
}

/* ---------- desktop-only checks (they do not depend on screen size) ---------- */

test('backup: download a file, import it, copy dialog, two-click reset', async () => {
  const {page, errors, ctx} = await open('desktop');
  const dir = await import('node:fs/promises').then(fs => fs.mkdtemp('/tmp/house-dl-'));
  await ctx.setDownloadBehavior({policy:'allow', downloadPath:dir});
  await pick(page, 'room:r1', 0);
  await setField(page, '#propsCard input[data-k="name"]', 'Backed up');
  await page.click('#exportBtn');
  const fs = await import('node:fs/promises');
  let file = null;
  for (let i = 0; i < 40 && !file; i++){ await pause(100); file = (await fs.readdir(dir)).find(f => f.endsWith('.json')); }
  assert.ok(file && /^accomodation-model-backup-\d{4}-\d\d-\d\d\.json$/.test(file), 'backup file name ' + file);
  const data = JSON.parse(await fs.readFile(dir + '/' + file, 'utf8'));
  assert.equal(data.layout.rooms[0].name, 'Backed up'); assert.equal(data.app, 'accomodation-model');

  // reset needs two clicks
  await page.click('#resetBtn'); assert.equal((await L(page)).rooms[0].name, 'Backed up');
  await page.click('#resetBtn'); assert.notEqual((await L(page)).rooms[0].name, 'Backed up');

  // import the file again
  const [chooser] = await Promise.all([page.waitForFileChooser(), page.click('#importBtn')]);
  await chooser.accept([dir + '/' + file]);
  await page.waitForFunction(() => houseApp.layout.rooms[0].name === 'Backed up');

  // a broken file gives a plain message, not a crash
  await fs.writeFile(dir + '/bad.json', '{"hello": 1}');
  const [ch2] = await Promise.all([page.waitForFileChooser(), page.click('#importBtn')]);
  await ch2.accept([dir + '/bad.json']);
  await page.waitForFunction(() => /could not be loaded/.test(document.getElementById('saveMsg').textContent));

  // copy-or-paste dialog
  await page.click('#copyBtn');
  assert.ok(await page.$eval('#dlg', d => d.open));
  assert.match(await page.$eval('#dlgText', t => t.value), /"rooms"/);
  await page.click('#dlgClose');
  assert.deepEqual(errors, []); await ctx.close();
  await fs.rm(dir, {recursive:true});
});

test('an old saved layout (format 1) is upgraded on first run', async () => {
  const {page, ctx} = await open('desktop', {prep: async p => {
    await p.evaluateOnNewDocument(() => {
      if (sessionStorage.seeded) return; sessionStorage.seeded = 1;
      const rq = indexedDB.open('accomodation-model-db', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
      rq.onsuccess = () => { const tx = rq.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put({v:1, site:{width:5, depth:20, sideRoad:'left'}, storeys:[{h:4}], rooms:[{id:'a', f:0, name:'Old room', use:'cafe', x:0, y:0, w:'5', d:10}], elec:{pts:[{id:'e1', f:0, k:'socket', x:1, y:1, c:'C1', _len:3}], circuits:[{id:'C1', name:'x', A:16, mm:2.5}]}}, 'layout');
        tx.oncomplete = () => rq.result.close(); };
    });
  }});
  await page.reload({waitUntil:'domcontentloaded'}); await page.waitForSelector('body[data-ready="1"]');
  const l = await L(page);
  assert.equal(l.v, 2); assert.equal(l.rooms[0].name, 'Old room'); assert.equal(l.rooms[0].w, 5);
  assert.equal(l.elec.pts[0]._len, undefined);
  await ctx.close();
});

test('a missing data file shows a plain message with Reload', async () => {
  srv.state.missing.add('data/catalog.json');
  try {
    const {page, ctx} = await open('desktop');
    const txt = await page.$eval('#messages', e => e.textContent);
    assert.match(txt, /missing/i); assert.match(txt, /Reload/);
    await ctx.close();
  } finally { srv.state.missing.delete('data/catalog.json'); }
});

test('blocked storage shows a plain message and the app still works', async () => {
  const {page, errors, ctx} = await open('desktop', {prep: p => p.evaluateOnNewDocument(() => {
    Object.defineProperty(window, 'indexedDB', {value:{open(){ throw new DOMException('blocked', 'SecurityError'); }}});
  })});
  await page.waitForSelector('body[data-ready="1"]');
  assert.match(await page.$eval('#messages', e => e.textContent), /Saving is switched off/);
  await pick(page, 'room:r1', 0);
  assert.deepEqual(errors, []); await ctx.close();
});

test('dark mode and reduced motion load without errors', async () => {
  const {page, errors, ctx} = await open('iphone', {wait3D:true, prep: p => p.emulateMediaFeatures([{name:'prefers-color-scheme', value:'dark'}, {name:'prefers-reduced-motion', value:'reduce'}])});
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const [r, g, b] = bg.match(/\d+/g).map(Number);
  assert.ok(r + g + b < 200, 'dark background ' + bg);
  await pause(300); assert.deepEqual(errors, []); await ctx.close();
});

test('the glossary loads when it scrolls into view', async () => {
  const {page, ctx} = await open('desktop');
  assert.equal(await page.$eval('#gloss', e => e.children.length), 0);
  await page.$eval('#gloss', e => e.scrollIntoView());
  await page.waitForFunction(() => document.getElementById('gloss').textContent.length > 200, {timeout:5000});
  assert.match(await page.$eval('#gloss', e => e.innerHTML), /class="ipa"/);
  await ctx.close();
});

test('works offline after the first visit, and an update waits for the user', async () => {
  const {page, errors, ctx} = await open('desktop');
  // a cache that belongs to another app on the same site must never be touched
  await page.evaluate(() => caches.open('other-app-shell-9').then(c => c.put('/x', new Response('keep me'))));
  await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => 0), {timeout:10000});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, {timeout:10000});
  // open the data files once so they are cached on first use
  await page.waitForSelector('body[data-ready="1"]');
  await page.$eval('#gloss', e => e.scrollIntoView()); await pause(800);

  await page.setOfflineMode(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('body[data-ready="1"]', {timeout:10000});
  await page.setOfflineMode(false);

  // pretend version 1.0.1 was released
  srv.state.swVersion = '1.0.1';
  try {
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
    await page.waitForFunction(() => /Update ready/.test(document.getElementById('messages').textContent), {timeout:15000});
    const before = await page.evaluate(() => caches.keys());
    assert.ok(before.includes('accomodation-model-shell-1.0.0'), 'old version still in use until the user chooses');
    const btn = await page.waitForSelector('#messages button.btn:not(.ghost)');
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), btn.click()]);
    await page.waitForSelector('body[data-ready="1"]');
    const keys = await page.evaluate(() => caches.keys());
    assert.ok(keys.includes('accomodation-model-shell-1.0.1'), 'new shell cache ' + keys);
    assert.ok(!keys.includes('accomodation-model-shell-1.0.0'), 'old shell cache removed ' + keys);
    assert.ok(keys.includes('other-app-shell-9'), 'other apps\' caches are left alone ' + keys);
  } finally { srv.state.swVersion = null; }
  assert.deepEqual(errors, []); await ctx.close();
});
