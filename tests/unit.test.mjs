// tests/unit.test.mjs: checks the maths and data handling without a browser.
// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async f => JSON.parse(await readFile(new URL('../data/' + f, import.meta.url)));
const { applyData, DEFAULT: _d } = await import('../js/data.js');
applyData({parts:await read('parts.json'), catalog:await read('catalog.json'), layout:await read('default-layout.json')});
const data = await import('../js/data.js');
const { setLayout } = await import('../js/state.js');
const { migrate } = await import('../js/migrate.js');
const { sunAt, beam } = await import('../js/sun.js');
const { unionIv, subIv, cells } = await import('../js/util.js');
const G = await import('../js/geometry.js');
const { elecCalc, waterCalc, friction } = await import('../js/systems.js');
const fresh = () => setLayout(migrate(data.DEFAULT, data.DEFAULT));

test('sun is almost overhead at noon in April in HCMC', () => {
  const s = sunAt(3, 12); assert.ok(s.alt * 180 / Math.PI > 80); assert.ok(beam(s.alt) > 900);
  assert.ok(sunAt(3, 5).alt < 0, 'sun is down at 5 am');
});
test('interval helpers', () => {
  assert.deepEqual(unionIv([[0,2],[1,3],[5,6]]), [[0,3],[5,6]]);
  assert.deepEqual(subIv([[0,10]], [[2,3]]), [[0,2],[3,10]]);
  assert.equal(cells({x:0,y:0,w:4,d:4}, [{x:1,y:1,w:2,d:2}], (x,y) => (x>1&&x<3&&y>1&&y<3) ? null : 1).length, 4);
});
test('first-guess layout loads and upgrades to the current format', () => {
  fresh(); const L = migrate(data.DEFAULT, data.DEFAULT);
  assert.equal(L.v, 2); assert.equal(L.storeys.length, 3); assert.equal(L.rooms.length, 12);
});
test('old files from the Claude page are upgraded and keep their content', () => {
  const old = JSON.parse(JSON.stringify(data.DEFAULT)); old.v = 1; old.elec.pts[0]._len = 3; old.rooms[0].name = 'My café';
  const up = migrate(old, data.DEFAULT);
  assert.equal(up.v, 2); assert.equal(up.elec.pts[0]._len, undefined); assert.equal(up.rooms[0].name, 'My café');
});
test('bad files are refused with a plain message', () => {
  assert.throws(() => migrate({hello:1}, data.DEFAULT), /not a house layout/);
  const future = JSON.parse(JSON.stringify(data.DEFAULT)); future.v = 99;
  assert.throws(() => migrate(future, data.DEFAULT), /newer version/);
});
test('numbers typed as text are repaired', () => {
  const o = JSON.parse(JSON.stringify(data.DEFAULT)); o.rooms[0].w = '4.5'; o.storeys[0].h = 'abc';
  const up = migrate(o, data.DEFAULT); assert.equal(up.rooms[0].w, 4.5); assert.equal(up.storeys[0].h, 4);
});
test('inside walls and doors on floor 2', () => {
  fresh(); const iw = G.intWalls(1);
  assert.ok(iw.segs.length >= 6); assert.equal(iw.doors.length, 4);
});
test('tidy keeps openings inside the wall and the right way round', () => {
  fresh(); const o = G.tidy({wall:'front', from:6, to:-1, sill:2, top:1}, 'open');
  assert.ok(o.from >= 0 && o.to <= 5 && o.from < o.to && o.sill < o.top);
});
test('electric: water heater circuit and busy-time load', () => {
  fresh(); const r = elecCalc(), c9 = r.circuits.find(c => c.c.id === 'C9');
  assert.ok(Math.abs(c9.I - 4500/230) < 0.01);
  assert.equal(r.mainSt, 'bad'); assert.ok(r.peakA > 60 && r.peakA < 72);
  assert.ok(r.circuits.every(c => c.Lmax > 0), 'every circuit has a cable length');
});
test('electric: a breaker bigger than its cable is flagged', () => {
  fresh(); const L = migrate(data.DEFAULT, data.DEFAULT); L.elec.circuits[0].A = 40; setLayout(L);
  assert.equal(elecCalc().circuits[0].st, 'bad');
});
test('water: pressures follow the height below the tank', () => {
  fresh(); const r = waterCalc();
  const by = n => r.fix.find(x => x.p.name === n);
  assert.ok(by('Café bar sink').static > by('Kitchen sink').static);
  assert.ok(by('Garden tap').st !== 'ok'); assert.equal(by('Café bar sink').st, 'ok');
  assert.ok(friction(10, 0.15, 20) > friction(10, 0.15, 25), 'thinner pipe loses more');
  assert.ok(r.pumpNeed > 12 && r.pumpOk);
});
test('every circuit colour and furniture kind is defined', () => {
  assert.ok(data.CIRC_COLORS.length >= 10);
  fresh(); const L = migrate(data.DEFAULT, data.DEFAULT);
  L.furn.forEach(f => assert.ok(data.FURN[f.k] && typeof data.FURN[f.k].draw === 'function', f.k));
});
