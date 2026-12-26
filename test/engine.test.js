// Needs the engine: npm run engine. Skipped without it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as c from '../src/core.js';
import { samplePob } from './sample-build.js';
import engine from '../engine-lua.cjs';

const dir = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'engine');
const skip = !existsSync(path.join(dir, 'version.json')) && 'the engine is not here: npm run engine';
const xml = await c.decodePob(samplePob);
let run;
const ask = (q) => (run ??= engine.start(dir))({ xml, ...q });
const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const boots = 'Item Class: Boots\nRarity: Rare\nTest Stride\nVeteran Sabatons\n--------\nQuality: +20% (augmented)\n--------\nRequires: Level 65\n--------\nItem Level: 82\n--------\n+150(140-149) to maximum Life\n35% increased Movement Speed\n--------\nNote: ~b/o 5 divine';
const gloves = 'Rarity: RARE\nTest Grip\nTitan Mitts\n+100 to maximum Life\nAdds 30 to 50 Fire damage to Attacks\n';

test('the engine reads a build as Path of Building saved it', { skip }, () => {
  const { base, skill } = ask({});
  const saved = (k) => +new RegExp(`<PlayerStat stat="${k}" value="([^"]+)"`).exec(xml)[1];
  assert.equal(skill, 'Infernal Step');
  assert.ok(base.dps > 0 && base.ehp > 0 && base.life > 0);
  // Later engine versions may correct a calculation, so only the version the sample was made for has to agree exactly.
  if (JSON.parse(readFileSync(path.join(dir, 'version.json'), 'utf8')).version === '0.28.0') { near(base.dps, saved('CombinedDPS')); near(base.ehp, saved('TotalEHP')); near(base.life, saved('Life')); }
});
test('worn items change nothing, and listings do', { skip }, () => {
  const worn = [...xml.matchAll(/<Item id="(\d+)"[^>]*>([\s\S]*?)<\/Item>/g)].find((m) => m[2].includes('Morbid Stride'))[2].replace(/<ModRange[^>]*\/>/g, '').replace(/&apos;/g, "'").trim();
  const { base, items: [same, b, g] } = ask({ items: [{ slot: 'Boots', raw: worn }, { slot: 'Boots', raw: boots }, { slot: 'Gloves', raw: gloves }] });
  for (const k in base) near(same[k], base[k]);
  assert.ok(b.life > base.life && b.ehp !== base.ehp);
  near(b.dps, base.dps);
  assert.ok(g.dps > base.dps && g.life < base.life);
  assert.deepEqual([b.unread, g.unread], [[], []]);
});
test('a set of one is the same as the item, and the build is put back after', { skip }, () => {
  const w = { slot: 'Boots', raw: boots }, h = { slot: 'Gloves', raw: gloves };
  const { base, items: [i], sets: [a, both] } = ask({ items: [w], sets: [[w], [w, h]] });
  for (const k in base) near(a[k], i[k]);
  assert.ok(both.dps > base.dps && both.ehp !== a.ehp);
  assert.deepEqual(ask({}).base, base);
});
test('your runes move to a listing without any', { skip }, () => {
  const r = ask({ items: [{ slot: 'Gloves', raw: gloves }, { slot: 'Gloves', raw: `Rarity: RARE\nTest Grip\nTitan Mitts\nSockets: S S\nRune: Greater Body Rune\nRune: Greater Body Rune\nImplicits: 1\n{enchant}{rune}+100 to maximum Life\n+100 to maximum Life\nAdds 30 to 50 Fire damage to Attacks\n` }] }).items;
  near(r[0].life, r[1].life);
});
test('what cannot be calculated is said, and does not stop the rest', { skip }, () => {
  const r = ask({ items: [{ slot: 'Jewel 999', raw: boots }, { slot: 'Boots', raw: 'nonsense' }, { slot: 'Boots', raw: `${boots}\n12% increased Nonsense` }] }).items;
  assert.ok(r[0].error && r[1].error);
  assert.ok(r[2].life > 0);
  assert.deepEqual(r[2].unread, ['12% increased Nonsense']);
  assert.throws(() => ask({ xml: '<nope/>' })); // keep this last: the app starts a new engine after it
});
