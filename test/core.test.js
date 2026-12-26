import { baseSlot } from '../src/itemdata.js';
import { helmet, dagger } from './sample-listings.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { samplePob } from './sample-build.js';
import { guide } from './sample-guide.js';
import { readNumber, stop } from '../ocr.cjs';
import { iconFor } from '../src/icons.js';
import { appendNotes, refLabel } from '../src/feedback.js';
import { readFileSync } from 'node:fs';

const build = c.parseBuild(await c.decodePob(samplePob));
const rowsFor = (v) => c.assign(build, c.targetsFrom(guide.variants[v]));

test('decodes the sample build', () => {
  assert.equal(build.level, 93);
  assert.equal(build.cls, 'Master at Arms');
  assert.equal(build.slots['Weapon 1'].name, "Oro's Sacrifice");
  assert.equal(build.slots['Jewel 1'].name, 'Against the Darkness');
  assert.deepEqual(build.res.Cold, { total: 85, cap: 76 });
  assert.equal(build.res.Chaos.cap, 75);
});
test('reads rolled values', () => {
  const b = build.slots.Boots;
  assert.deepEqual([b.totals.Fire, b.totals.Cold, b.totals.Lightning], [36, 40, 25]);
  assert.equal(c.valueOf(build.slots.Gloves, 'explicit.stat_2557965901'), 8.8);
  assert.equal(c.valueOf(build.slots.Amulet, 'explicit.stat_9187492'), 2);
  assert.equal(c.valueOf(build.slots.Gloves, 'explicit.stat_3299347043'), 28); // rune life not counted
});
test('every guide stat has a readable name and every target a slot', () => {
  for (const v in guide.variants) for (const r of rowsFor(v)) {
    assert.ok(!/extra|Other/.test(r.slot), `${v} ${r.slot} ${r.target.name}`);
    r.target.stats.forEach((s) => assert.ok(!/stat_/.test(s.label), s.id));
  }
  assert.equal(new Set(rowsFor('Uber Oro').map((r) => r.slot)).size, guide.variants['Uber Oro'].length);
});
test('trade search survives a round trip, with price cap and looser matching', async () => {
  const row = rowsFor('Oro Sacrifice Budget').find((r) => r.slot === 'Amulet');
  const q = c.buildSearch(row.target, { cap: 25, loosen: 0.8, need: 4 });
  const [back] = await c.decodeTradeLinks(await c.tradeUrl(q, guide.league));
  assert.equal(back.league, 'Conquerors of Wraeclast');
  assert.deepEqual(back.query, q);
  assert.equal(q.stats[0].type, 'count');
  assert.equal(q.stats[0].filters[1].value.min, 80);
  assert.equal(q.filters.trade_filters.filters.price.max, 25);
});
test("decodes one of the guide's own links", async () => {
  const [l] = await c.decodeTradeLinks('<a href="https://pathofexile2.com/trade/search/poe2/Conquerors%20of%20Wraeclast/H4sIAAAAAAAA_1SOsQrCQBBEf0WmsckX3E9YWEqQ9dzAQryLu3tFOPbfJdqc3TzmDUyHOXkzpI66udSCBOPclB4rIyYUejESLlrPdrpSVlkkM6bv0JBuHb5vh0LliQmLrM56FHPMA_60-8BDVFLx_e9EK_JujIiI-AwAApFQqqYAAAA">');
  assert.equal(l.query.name, "Oro's Sacrifice");
});
const listing = (mods, note = '20 divine') => `Item Class: Boots\nRarity: Rare\nTest Stride\nVeteran Sabatons\n--------\nArmour: 300 (augmented)\n--------\nRequires: Level 65, 80 Str\n--------\nItem Level: 80\n--------\n${mods.join('\n')}\n--------\nNote: ~b/o ${note}`;
test('parses a copied listing', () => {
  const it = c.parseCopiedItem(listing(['+20% to Fire Resistance (rune)', '{ Prefix Modifier "X" (Tier: 1) }', '+145(140-149) to maximum Life', '30% increased Movement Speed (fractured)', '+10% to all Elemental Resistances', 'Adds 10 to 20 Fire damage to Attacks']));
  assert.equal(it.name, 'Test Stride');
  assert.equal(it.totals.Life, 145);
  assert.equal(it.totals.Fire, 30);
  assert.equal(c.valueOf(it, 'pseudo.pseudo_total_elemental_resistance'), 30);
  assert.equal(c.valueOf(it, 'explicit.stat_1573130764'), 15);
  assert.equal(c.valueOf(it, 'explicit.stat_2250533757'), 30);
  assert.deepEqual(it.price, { amount: 20, currency: 'div' });
});
test("a ring swap counts twice with Kalandra's Touch", () => {
  const bare = c.parseCopiedItem('Item Class: Rings\nRarity: Rare\nA\nRuby Ring\n--------\n+10 to Strength');
  assert.equal(c.check(build, { 'Ring 1': bare }).delta.Lightning, -76);
});
test('plan respects budget and refuses to break resistances', () => {
  const rows = rowsFor('Oro Sacrifice Budget');
  const good = c.parseCopiedItem(listing(['+140 to maximum Life', '+32% to Cold Resistance', '+30% to Chaos Resistance', '35% increased Movement Speed', '+170 to Stun Threshold']));
  const strong = c.parseCopiedItem(listing(['+150 to maximum Life', '+40% to Fire Resistance', '+30% to Chaos Resistance', '35% increased Movement Speed', '+170 to Stun Threshold', '+150 to Armour']));
  const cand = [{ id: 1, slot: 'Boots', item: good, price: { amount: 10, currency: 'div' } }, { id: 2, slot: 'Boots', item: strong, price: { amount: 10, currency: 'div' } }];
  const p = c.plan(build, rows, cand, 50, { ex: 300 });
  assert.deepEqual(p.picks.map((x) => x.c.id), [1]); // the stronger pair uncaps cold
  assert.match(c.check(build, { Boots: strong }).breaks.join(), /Cold/);
  assert.equal(c.plan(build, rows, cand, 5, { ex: 300 }).picks.length, 0);
  assert.equal(c.toDiv({ amount: 600, currency: 'ex' }, { ex: 300 }), 2);
  assert.ok(Number.isNaN(c.toDiv({ amount: 5, currency: 'chaos' }, { ex: 300 })));
});
// 22 numbers from a real currency tab, each boxed tightly and loosely.
test('reads real stack numbers', async () => {
  const wrong = [];
  try {
    for (const { number, width, height, rgb } of JSON.parse(readFileSync(new URL('./stack-numbers.json', import.meta.url)))) {
      const px = Buffer.from(rgb, 'base64'), rgba = new Uint8Array(width * height * 4).fill(255);
      for (let i = 0; i < width * height; i++) rgba.set(px.subarray(i * 3, i * 3 + 3), i * 4);
      const d = c.cleanDigits(rgba, width, height);
      const { text } = await readNumber(Buffer.concat([Buffer.from(`P5\n${d.width} ${d.height}\n255\n`), d.gray]));
      if (text !== String(number) || d.digits !== text.length) wrong.push(`${number} read as ${text}, ${d.digits} digits`);
    }
  } finally { await stop(); }
  assert.deepEqual(wrong, []);
});
test('finds item pictures by name, base, or the base inside a magic name', () => {
  const file = (slot) => iconFor(build.slots[slot]).split('/').pop();
  assert.equal(file('Belt'), 'Mageblood.png');
  assert.equal(file('Charm 2'), 'ThawingCharm.png');
  assert.equal(file('Flask 1'), 'FlaskLife08.png');
  assert.match(iconFor(build.slots.Boots), /^https:\/\/web\.poecdn\.com\//);
  assert.equal(iconFor({ rarity: 'UNIQUE', name: 'Not A Real Item', base: 'Solar Amulet' }), ''); // never show the wrong item
  assert.equal(iconFor(undefined), '');
});
test('feedback appends to one file', () => {
  assert.equal(refLabel({ screen: 'Gear', slot: 'Boots', area: undefined, text: 'Boots' }), 'Gear › Boots');
  const ids = (t) => JSON.parse(t).notes.map((n) => n.id).join('');
  const one = appendNotes('', [{ id: 'a' }, { id: 'b' }]);
  assert.equal(ids(one), 'ab');
  assert.equal(ids(appendNotes(one, [{ id: 'a' }, { id: 'b' }, { id: 'c' }])), 'abc'); // no repeats
  assert.equal(ids(appendNotes(one, [{ id: 'c' }])), 'abc'); // older notes stay
  assert.equal(ids(appendNotes(one, [{ id: 'b' }], ['a'])), 'b'); // removed ones go
  for (const bad of ['{"notes":', '[]', 'null']) assert.throws(() => appendNotes(bad, []));
});
test('rates come from the matching league only', () => {
  const list = [{ Value: 'Standard', DivinePrice: 100, ChaosDivinePrice: 9 }, { Value: 'New', DivinePrice: 352.69, ChaosDivinePrice: 2.5744 }, { Value: 'NoChaos', DivinePrice: 80.04, ChaosDivinePrice: 50 }, { Value: 'Empty', DivinePrice: 0, ChaosDivinePrice: 0 }];
  assert.deepEqual(c.readRates(list, 'New'), { ex: 353, chaos: 2.57 });
  assert.deepEqual(c.readRates(list, 'NoChaos'), { ex: 80, chaos: 0 });
  for (const l of ['Empty', 'Missing']) assert.equal(c.readRates(list, l), null);
  assert.equal(c.readRates(null, 'New'), null);
});
test('a build used as its own guide matches itself everywhere', async () => {
  const g = c.guideFromPob(await c.decodePob(samplePob));
  assert.deepEqual([g.name, g.stage, Object.keys(g.variants)], ['Master at Arms guide', 'Default', ['Default']]);
  const rows = c.assign(build, c.targetsFrom(g.variants.Default));
  assert.deepEqual(rows.filter((r) => r.score < 0.999).map((r) => `${r.slot} ${r.score}`), []);
  assert.ok(rows.length >= 18 && !rows.some((r) => /extra/.test(r.slot)));
  const boots = rows.find((r) => r.slot === 'Boots').target;
  assert.equal(boots.query.filters.type_filters.filters.category.option, 'armour.boots');
  assert.equal(boots.stats.find((s) => s.id.startsWith('pseudo')).min, 101); // three resistances as one total
  assert.equal(boots.stats.find((s) => s.id.endsWith('2250533757')).min, 35); // rune speed not counted
  assert.equal(rows.find((r) => r.slot === 'Weapon 1 Swap').target.query.filters.type_filters.filters.category.option, 'weapon.twomace');
});
test('stats the trade site lists twice are searched both ways', async () => {
  const g = c.guideFromPob(await c.decodePob(samplePob));
  const t = c.assign(build, c.targetsFrom(g.variants.Default)).find((r) => r.slot === 'Gloves').target;
  const q = c.buildSearch(t, { need: 4 });
  const ids = q.stats[0].filters.map((f) => f.id);
  for (const id of ['1062208444', '2866361420', '3484657501', '809229260']) assert.ok(ids.includes(`explicit.stat_${id}`), id);
  assert.deepEqual([q.stats[0].type, q.stats[0].value.min], ['count', 4]);
  assert.equal(c.buildSearch(t).stats[0].value.min, t.stats.length); // all of them still means all of them
  assert.ok(!JSON.stringify(q).includes('"alt"') && !('group' in q));
});
test('each gear set in a build becomes a guide stage', () => {
  const item = (id, text) => `<Item id="${id}">\nRarity: RARE\n${text}\n</Item>`;
  const xml = `<PathOfBuilding2><Build className="Monk" ascendClassName="None" level="70"/><Items activeItemSet="2">
${item(1, 'A\nVeteran Sabatons\nImplicits: 0\n30% increased Movement Speed')}${item(2, 'B\nVeteran Sabatons\nImplicits: 0\n35% increased Movement Speed')}${item(3, 'J\nRuby\nImplicits: 0\n11% increased Melee Damage')}
<ItemSet id="1" title="^7Early {1}"><Slot name="Boots" itemId="1"/></ItemSet><ItemSet id="2" title="Late {2}"><Slot name="Boots" itemId="2"/></ItemSet><ItemSet id="3" title="Empty"><Slot name="Boots" itemId="0"/></ItemSet></Items>
<Tree activeSpec="2"><Spec title="x {1}"><Sockets><Socket nodeId="5" itemId="3"/></Sockets></Spec><Spec title="y {2}"><Sockets/></Spec></Tree></PathOfBuilding2>`;
  const g = c.guideFromPob(xml);
  assert.deepEqual([Object.keys(g.variants), g.stage, g.name], [['Early', 'Late'], 'Late', 'Monk guide']);
  assert.deepEqual(g.variants.Early.map((e) => e.group), ['Boots', 'Jewel']);
  assert.equal(g.variants.Late[0].query.stats[0].filters[0].value.min, 35);
  assert.throws(() => c.guideFromPob('<PathOfBuilding2><Items><ItemSet id="1"/></Items></PathOfBuilding2>'), /no gear/);
});
test('guide page headings become short names', () => {
  assert.equal(c.guideTitle('PoE 2 [1.0] WHIRLING Trinity Martial Artist Monk Build - League Starter to Endgame'), 'WHIRLING Trinity Martial Artist Monk Build');
  assert.equal(c.guideTitle(''), '');
});
test('a stat counts as much as the player says', () => {
  const rows = rowsFor('Oro Sacrifice Budget'), boots = rows.find((r) => r.slot === 'Boots'), [first, ...rest] = boots.target.stats;
  const at = (w) => c.weigh(rows, w).find((r) => r.slot === 'Boots');
  const part = (s) => { const v = c.valueOf(boots.eff, s.id); return s.min == null ? +!!v : Math.max(0, Math.min(1, v / s.min)); };
  const share = (l) => l.reduce((a, [w, s]) => a + w * part(s), 0) / l.reduce((a, [w]) => a + w, 0);
  assert.deepEqual(c.weigh(rows, {}).map((r) => [r.slot, r.score]), rows.map((r) => [r.slot, r.score]));
  assert.ok(Math.abs(at({ [first.id]: 2 }).score - share([[2, first], ...rest.map((s) => [1, s])])) < 1e-9);
  assert.ok(Math.abs(at({ [first.id]: 0 }).score - share(rest.map((s) => [1, s]))) < 1e-9);
  assert.equal(at(Object.fromEntries(boots.target.stats.map((s) => [s.id, 0]))).score, 1); // nothing left to want
  const named = rows.find((r) => r.target.name);
  assert.equal(c.weigh([named], { x: 0 })[0], named);
  assert.equal(boots.target.stats[0].w, undefined); // the guide itself is not changed
});
test('the plan follows what matters most', () => {
  const rows = rowsFor('Oro Sacrifice Budget');
  const boots = rows.find((r) => r.slot === 'Boots'), item = (stats) => ({ rarity: 'RARE', name: 'x', stats, totals: build.slots.Boots.totals });
  const key = (id) => (id.startsWith('pseudo') ? id : id.split('stat_')[1]);
  const [a, b] = boots.target.stats.filter((s) => s.min > 0), all = Object.fromEntries(boots.target.stats.map((s) => [key(s.id), s.min || 1]));
  const cand = [a, b].map((s, i) => ({ id: i, slot: 'Boots', item: item({ ...all, [key(s.id)]: 0 }), price: { amount: 1, currency: 'div' } })); // each lacks one stat
  const picks = (w) => c.plan(build, c.weigh(rows, w), cand, 5, {}).picks.map((p) => p.c.id);
  assert.deepEqual([picks({ [a.id]: 2 }), picks({ [b.id]: 2 })], [[1], [0]]);
});

test('text selected on the trade page is read like a copied item, price included', () => {
  const all = c.fromPage(`${helmet}\nSeller\nDirect Whisper\n${dagger}`).map(c.parseCopiedItem);
  assert.deepEqual(all.map((i) => [i.name, i.base, i.rarity, i.price]), [['Brood Brow', 'Kamasan Tiara', 'RARE', { amount: 1, currency: 'div' }], ['Horror Hunger', 'Plate Piercer', 'RARE', { amount: 2, currency: 'div' }]]);
  assert.deepEqual(all[0].mods.map((m) => m.kind), ['rune', 'rune', ...Array(7).fill('explicit')]);
  // The page's own marks win over guessing, and rings have no runes to guess.
  const marked = c.parseCopiedItem(c.fromPage(helmet, new Map([['+23 to maximum Mana', 'rune'], ['+48 to maximum Life', 'explicit']]))[0]);
  assert.deepEqual(marked.mods.filter((m) => m.kind !== 'explicit').map((m) => m.text), ['13% reduced Attribute Requirements', '28% increased Energy Shield', '+23 to maximum Mana']);
  const ring = c.parseCopiedItem(c.fromPage('Agony KnotRuby Ring\nRing\nItem Level: 80\n+25% to Fire Resistance\n+30% to Fire Resistance\nAsking Price: 1,250×exalted')[0]);
  assert.deepEqual([ring.mods.map((m) => m.kind), ring.price], [['explicit', 'explicit'], { amount: 1250, currency: 'ex' }]);
  // Name and base on their own lines, a magic item, and text that is not a listing or is already in the game's form.
  assert.deepEqual(c.fromPage(helmet.replace('Brow', 'Brow\n')).map((t) => t.split('\n').slice(2, 4)), [['Brood Brow', 'Kamasan Tiara']].map(([a, b]) => [a, b]));
  const magic = c.parseCopiedItem(c.fromPage('Healthy Ruby Ring of Ice\nRing\nItem Level: 80\n+30 to maximum Life')[0]);
  assert.deepEqual([magic.rarity, magic.name, magic.price ?? null], ['MAGIC', 'Healthy Ruby Ring of Ice', null]);
  assert.deepEqual([c.fromPage('hello\nRuby Ring'), c.fromPage(c.fromPage(helmet)[0])], [[], []]);
});
test('old pasted listings are read again, and pasted items find their slot', () => {
  const old = { id: 1, slot: 'Helmet', raw: helmet, price: { amount: 3, currency: 'div' }, item: {} }, now = c.reread(old);
  assert.deepEqual([now.item.name, now.price.amount, c.reread(now)], ['Brood Brow', 3, now]);
  const slots = ['Weapon 1', 'Weapon 2', 'Helmet', 'Ring 1', 'Ring 2', 'Flask 1', 'Flask 2'], at = (item, open) => c.slotFor({ name: '', base: '', ...item }, open, slots);
  assert.deepEqual([at({ base: 'Kamasan Tiara' }, 'Weapon 1'), at({ base: 'Ruby Ring' }, 'Ring 2'), at({ base: 'Ruby Ring' }, 'Helmet'), at({ base: 'Plate Piercer' }, 'Weapon 2'), at({ name: 'Healthy Ruby Ring of Ice' }, 'Helmet'), at({ base: 'Ultimate Mana Flask' }, 'Helmet'), at({ base: 'What' }, 'Ring 2')], ['Helmet', 'Ring 2', 'Ring 1', 'Weapon 2', 'Ring 1', 'Flask 2', 'Ring 2']);
  assert.ok(Number.isNaN(c.toDiv({ amount: null, currency: 'div' }, {})));
});
test('every base is found in trade page text, with its class on the next line', () => {
  const classOf = { 'Body Armour': 'Body Armour', 'Weapon 1': 'Quarterstaff', 'Weapon 2': 'Shield' }, wrong = [];
  for (const [base, slot] of Object.entries(baseSlot)) {
    const got = c.fromPage(`Agony Knot${base}\n${classOf[slot] || slot}\nItem Level: 80\n+30 to maximum Life\nAsking Price: 2×divine`).map(c.parseCopiedItem);
    if (got.length !== 1 || got[0].name !== 'Agony Knot' || got[0].base !== base || got[0].mods.length !== 1 || got[0].price?.amount !== 2) wrong.push(base);
  }
  assert.deepEqual(wrong, []);
});
test('a stat that names a base does not start a new listing', () => {
  const ring = 'Agony KnotRuby Ring\nRing\nItem Level: 80\n+30 to maximum Life\nCan roll Ring Modifiers\nCorrupted\n~b/o 1 divine\nAsking Price: 1×divine';
  assert.deepEqual(c.fromPage(`${ring}\n${helmet}\n${ring}`).map((t) => c.parseCopiedItem(t).name), ['Agony Knot', 'Brood Brow', 'Agony Knot']);
});
