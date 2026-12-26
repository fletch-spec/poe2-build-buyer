import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { realNumbers, rawOf, engineSlot, change } from '../src/real.js';
import { samplePob } from './sample-build.js';
import { guide } from './sample-guide.js';

const tick = () => new Promise((r) => setTimeout(r));
const base = { dps: 100, ehp: 1000, life: 50, es: 0, mana: 10, move: 1 };

test('listings are asked for together, once, and remembered', async () => {
  const asked = []; let changed = 0;
  const R = realNumbers(async (q) => { asked.push(q); return { base, skill: 'Hit', items: q.items.map((w) => ({ ...base, life: w.raw.length })), sets: q.sets.map(() => ({ ...base, dps: 150 })) }; }, () => changed++);
  R.open('<xml>');
  assert.deepEqual([R.item('Boots', 'a'), R.item('Gloves', 'bb'), R.item('Boots', 'a'), R.set([{ slot: 'Boots', raw: 'a' }])], [undefined, undefined, undefined, undefined]);
  await tick();
  assert.deepEqual([asked.length, asked[0].xml, asked[0].items.length, asked[0].sets.length, changed], [1, '<xml>', 2, 1, 1]);
  assert.deepEqual([R.item('Gloves', 'bb').life, R.set([{ slot: 'Boots', raw: 'a' }]).dps, R.skill], [2, 150, 'Hit']);
  await tick();
  assert.equal(asked.length, 1);
  R.item('Boots', 'new'); await tick();
  assert.equal(asked[1].items.length, 1);
  assert.ok(R.item('', 'x').error && R.set([{ slot: '', raw: 'x' }]).error);
});
test('answers for a build that was closed meanwhile are dropped', async () => {
  const waiting = [];
  const R = realNumbers((q) => new Promise((r) => waiting.push(() => r({ base: { ...base, life: q.xml.length }, skill: '', items: q.items.map(() => base), sets: [] }))), () => {});
  R.open('one'); R.item('Boots', 'a'); await tick();
  R.open('second'); R.item('Boots', 'a'); await tick();
  waiting[0](); await tick();
  assert.deepEqual([R.base, R.item('Boots', 'a')], [null, undefined]);
  waiting[1](); await tick();
  assert.equal(R.base.life, 6);
});
test('listings added while the engine is busy are asked for after', async () => {
  const asked = []; let free;
  const R = realNumbers((q) => { asked.push(q.items.length); return new Promise((r) => { free = () => r({ base, skill: '', items: q.items.map(() => base), sets: [] }); }); }, () => {});
  R.open('x'); R.item('Boots', 'a'); await tick(); R.item('Boots', 'b'); R.item('Boots', 'c'); await tick();
  assert.deepEqual(asked, [1]);
  free(); await tick();
  assert.deepEqual(asked, [1, 2]);
});
test('a failed engine is not asked again until the build is opened again', async () => {
  let n = 0;
  const R = realNumbers(async () => { n++; throw new Error('no engine'); }, () => {});
  R.open('x'); R.item('Boots', 'a'); await tick();
  assert.equal(R.failed, 'no engine');
  assert.ok(R.item('Boots', 'b').error); await tick();
  assert.equal(n, 1);
  R.open('x'); assert.equal(R.failed, ''); R.item('Boots', 'b'); await tick();
  assert.equal(n, 2);
});
test('changes are shares for damage and amounts for life', () => {
  const d = change(base, { dps: 110, ehp: 900, life: 80, es: 5, mana: 10, move: 1 });
  assert.deepEqual([+d.dps.toFixed(4), +d.ehp.toFixed(4), d.move, d.life, d.es, d.mana], [0.1, -0.1, 0, 30, 5, 0]);
  assert.equal(change({ ...base, dps: 0 }, base).dps, 0);
});
test('older listings get their text back, and jewels their place on the tree', async () => {
  const text = 'Item Class: Boots\nRarity: Rare\nTest Stride\nVeteran Sabatons\n--------\n+20 to maximum Life (rune)\n+30% to Fire Resistance';
  const item = c.parseCopiedItem(text);
  assert.equal(rawOf({ item, raw: text }), text);
  assert.deepEqual(c.parseCopiedItem(rawOf({ item })).stats, item.stats);
  const build = c.parseBuild(await c.decodePob(samplePob));
  assert.match(engineSlot(build, 'Jewel 1'), /^Jewel \d{3,}$/);
  assert.deepEqual(['Jewel 99', 'Boots', 'Ring (extra 1)', 'Weapon 1 Set 3'].map((s) => engineSlot(build, s)), ['', 'Boots', '', '']);
});
test('the planner can go by any gain, and keeps the best few sets', async () => {
  const build = c.parseBuild(await c.decodePob(samplePob)), rows = c.assign(build, c.targetsFrom(guide.variants['Oro Sacrifice Budget']));
  const like = (slot) => ({ ...build.slots[slot], name: 'x' }), cand = (id, slot, div, g) => ({ id, slot, g, item: like(slot), price: { amount: div, currency: 'div' } });
  const cands = [cand(1, 'Boots', 5, 3), cand(2, 'Boots', 1, 2), cand(3, 'Gloves', 4, 2), cand(4, 'Gloves', 1, -1)];
  const p = c.plan(build, rows, cands, 6, {}, { few: 3, gainOf: (x) => x.g }), ids = (s) => s.picks.map((x) => x.c.id).sort();
  assert.deepEqual(p.sets.map((s) => [s.gain, s.cost, ids(s)]), [[4, 5, [2, 3]], [3, 5, [1]], [2, 1, [2]]]);
  assert.deepEqual([ids(p), p.complete, p.check.breaks], [[2, 3], true, []]);
});

test('a set that lowers a resistance is only offered when asked for', async () => {
  const build = c.parseBuild(await c.decodePob(samplePob)), rows = c.assign(build, c.targetsFrom(guide.variants['Oro Sacrifice Budget']));
  const bare = c.parseCopiedItem('Rarity: Rare\nX\nRuby Ring\n--------\n+1 to maximum Life'), what = (s) => c.check(build, { [s]: bare });
  const slot = Object.keys(build.slots).find((s) => rows.some((r) => r.slot === s) && what(s).breaks.length && !what(s).unmet.length);
  const cands = [{ id: 1, slot, item: bare, price: { amount: 1, currency: 'div' } }], o = { gainOf: () => 1 };
  assert.equal(c.plan(build, rows, cands, 5, {}, o).picks.length, 0);
  const p = c.plan(build, rows, cands, 5, {}, { ...o, lax: true });
  assert.ok(p.picks.length === 1 && p.check.breaks.length);
});
