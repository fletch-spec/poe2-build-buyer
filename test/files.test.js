import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import * as c from '../src/core.js';
import * as st from '../src/store.js';
import { unzip } from '../src/zip.js';

/** The smallest valid zip: local headers, directory, end record. */
function zip(files, claim = null) {
  const parts = [], dir = [];
  let at = 0;
  for (const [name, text, method = 8] of files) {
    const n = Buffer.from(name), raw = Buffer.from(text), data = method ? zlib.deflateRawSync(raw) : raw;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(method, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50); d.writeUInt16LE(method, 10); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(claim ?? raw.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(d, n); at += 30 + n.length + data.length;
  }
  const size = Buffer.concat(dir).length, e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(size, 12); e.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...dir, e]));
}
const slot = (inventory_id, additional_text, slot_x = 0, more = {}) => ({ inventory_id, additional_text, slot_x, slot_y: 0, ...more });
const link = 'https://mobalytics.gg/poe-2/builds/test-build';
const file = (name, slots) => [`${name}.build`, JSON.stringify({ name, link, ...(slots ? { inventory_slots: slots } : {}) })];
const early = file('Early - [1.0] Test Build - League Sta', [
  slot('Weapon1', 'Ritual Dagger\n1. 23% increased Attack Speed'), slot('Offhand2', 'Radiant Focus\n1. +31 to Intelligence'),
  slot('Boots1', 'Silk Slippers\n1. +31% to Fire Resistance\n2. +26% to Cold Resistance\n3. 25% increased Movement Speed'),
  slot('Flask1', 'Ultimate Life Flask\n1. Instant Recovery'), slot('Flask1', 'Transcendent Mana Flask', 1),
  slot('Charm1', '', 0, { unique_name: 'Nascent Hope' }), slot('Charm1', 'Stone Charm', 1), slot('Mystery9', 'Thing'),
]);
const shop = file('Shopping - [1.0] Test Build - League Sta'), late = file('Late - CI - [1.0] Test Build - League Sta', [slot('Ring2', '', 0, { unique_name: "Kalandra's Touch" })]);

test('a downloaded build zip holds every stage', async () => {
  const files = await Promise.all((await unzip(zip([early, shop, late]))).map(async (f) => ({ name: f.name, text: await f.text() })));
  const g = c.guideFromFiles(files, '[1.0] Test Build - League Starter (1).zip');
  assert.deepEqual([g.name, g.url, Object.keys(g.variants)], ['Test Build', link, ['Early', 'Late - CI']]);
  const t = c.targetsFrom(g.variants.Early);
  assert.deepEqual(t.map((x) => x.group), ['Weapon 1', 'Weapon 2', 'Boots', 'Life Flask', 'Mana Flask', 'Charm', 'Charm']);
  assert.deepEqual([t[5].name, t[6].type, c.targetsFrom(g.variants['Late - CI'])[0].name], ['Nascent Hope', 'Stone Charm', "Kalandra's Touch"]);
  assert.deepEqual(t[2].stats.map((s) => s.min), [25, 57]); // resistances as one total
  assert.equal(t[0].query.filters.type_filters.filters.category.option, 'weapon.dagger');
});
test('one build file is one stage, and other files are not guides', () => {
  const one = c.guideFromFiles([{ name: early[0], text: early[1] }], early[0]);
  assert.deepEqual([one.name, Object.keys(one.variants)], ['Test Build', ['Early']]);
  assert.equal(c.guideFromFiles([{ name: 'a.build', text: '{"inventory_slots":[null,{}]}' }, { name: 'b.build', text: 'nope' }, { name: 'c.build', text: 'null' }]), null);
});
test('damaged or oversized zips are refused', async () => {
  await assert.rejects(unzip(new Uint8Array(10)));
  await assert.rejects(unzip(new Uint8Array(500)));
  assert.equal((await unzip(zip([['big', 'x']], 9e6))).length, 0);
  await assert.rejects((await unzip(zip([['lies', 'x'.repeat(6e6)]], 5)))[0].text());
  assert.equal(await (await unzip(zip([['plain', 'hello', 0]])))[0].text(), 'hello');
});
test('a downloaded guide fills in the one waiting for it', () => {
  const S = st.openStore(null, null), g = { name: 'Test Build', variants: { A: [1], B: [2] }, url: link };
  st.addGuideUrl(S, `${link}-old`);
  st.addWhole(S, g);
  assert.deepEqual([S.guides.length, S.guideName, S.guide.url, S.variant], [1, 'Test Build', link, 'A']);
  S.cands.push({ id: 1 }); S.keep.Belt = true; S.me.guide = '';
  st.addWhole(S, { ...g, variants: { A: [3] } });
  assert.deepEqual([S.guides.length, S.variants, S.cands, S.keep], [1, { A: [3] }, [{ id: 1 }], {}]);
  st.addWhole(S, { ...g, url: `${link}-2` });
  assert.deepEqual(S.guides.map((x) => x.name), ['Test Build', 'Test Build 2']);
});
test('links get a useful answer', async () => {
  await assert.rejects(c.decodePob('https://app.solvedexile.com/u/a/b'), /copy its Path of Building code/);
});
