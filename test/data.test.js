import test from 'node:test';
import assert from 'node:assert/strict';
import { statData, itemData } from '../scripts/data.mjs';

const nd = (...rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';

test('stat lines are read from the source data', () => {
  const row = (ref, matchers, ids) => ({ ref, matchers, trade: { ids } });
  const { by, lab } = statData(nd(
    row('#% increased Charges gained', [{ string: '#% increased Charges gained' }, { string: '#% reduced Charges gained', negate: true }], { explicit: ['explicit.stat_1'], fractured: ['fractured.stat_1'] }),
    row('# Charm Slot', [{ string: '# Charm Slots' }, { string: '# Charm Slot', value: 1 }], { rune: ['rune.stat_2'] }),
    row('# Crafted Modifiers', [{ string: '# Crafted Modifiers' }], { pseudo: ['pseudo.pseudo_x'] }),
    row('# Honour', [{ string: '# Honour' }], { sanctum: ['sanctum.stat_9'] }),
    { resolve: { strat: 'select' }, stats: [row('# Armour', [{ string: '# to Armour' }], { explicit: ['explicit.stat_3'] }), row('# Armour (Global)', [{ string: '# to Armour' }], { explicit: ['explicit.stat_4'] })] },
  ));
  assert.deepEqual(by, {
    '#% increased Charges gained': { i: ['1'] }, '#% reduced Charges gained': { i: ['1'], n: 1 },
    '# Charm Slots': { i: ['2'] }, '# Charm Slot': { i: ['2'], v: 1 }, '# to Armour': { i: ['3', '4'] },
  });
  assert.deepEqual(lab, { 1: '#% increased Charges gained', 2: '# Charm Slot', 3: '# Armour', 4: '# Armour (Global)' });
});

test('bases and uniques get their slot, under old and new names', () => {
  const base = (name, category) => ({ name, refName: name, namespace: 'ITEM', craftable: { category } });
  const uniq = (name, refName, b) => ({ name, refName, namespace: 'UNIQUE', unique: { base: b } });
  const d = itemData(nd(
    uniq('The Road Warrior', 'The Immortan', 'Raider Plate'), uniq('Clear Skies', 'Clear Skies', 'Delirium Tablet'), { namespace: 'UNIQUE', unique: { base: 'Raider Plate' } },
    base('Raider Plate', 'Body Armour'), base('Oak Bow', 'Bow'), base('Broadhead Quiver', 'Quiver'), base('Lesser Life Flask', 'Flask'), base('Delirium Tablet', 'TowerAugment'), base('Odd Thing', 'Boomerang'),
    { name: 'Fireball', namespace: 'GEM' },
  ));
  assert.deepEqual(d.baseSlot, { 'Broadhead Quiver': 'Weapon 2', 'Lesser Life Flask': 'Life Flask', 'Oak Bow': 'Weapon 1', 'Raider Plate': 'Body Armour' });
  assert.deepEqual(d.uniqueSlot, { 'Molten Tenet': 'Belt', 'The Immortan': 'Body Armour', 'The Road Warrior': 'Body Armour' });
  assert.deepEqual(d.unknown, ['Boomerang']);
});
