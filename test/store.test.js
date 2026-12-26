import test from 'node:test';
import assert from 'node:assert/strict';
import * as st from '../src/store.js';

const old = { pob: 'CODE', guideName: 'Ulf', variants: { A: [{ name: 'x' }], B: [] }, league: 'L', variant: 'B', money: { div: 7, ex: 1, chaos: 2 }, rates: { ex: 9, chaos: 1 }, reserve: 0, keep: { Belt: true }, caps: { Ring: 3 }, cands: [{ id: 1 }], notes: [{ id: 'n' }], tab: 'setup', split: 0.5 };
const again = (S) => st.openStore(JSON.stringify(S), null);

test('a save from version 0.2 becomes the first character', () => {
  const S = st.openStore(null, JSON.stringify(old));
  assert.deepEqual([S.chars.length, S.pob, S.guideName, S.league, S.variant, S.money, S.reserve, S.rates.ex, S.notes.length, S.tab, S.split], [1, 'CODE', 'Ulf', 'L', 'B', old.money, 0, 9, 1, 'gear', 0.5]);
  assert.deepEqual([S.keep, S.caps, S.cands], [old.keep, old.caps, old.cands]);
  const T = again(S);
  assert.deepEqual([T.pob, T.guideName, T.variant, T.cands, Object.keys(JSON.parse(JSON.stringify(T))).includes('pob')], ['CODE', 'Ulf', 'B', old.cands, false]);
});
test('missing or damaged saves still open', () => {
  for (const text of [null, '', 'nope', '[]', 'null', '{}', '{"chars":{},"guides":"x","money":null}', '{"chars":[null],"guides":[{"id":"a"}],"char":"gone"}']) {
    const S = st.openStore(text, null);
    assert.deepEqual([S.chars.length, S.guides.length, S.pob, S.variant, S.money.div, S.cands], [1, 0, '', '', 100, []], String(text));
  }
  assert.equal(st.openStore('damaged', JSON.stringify(old)).pob, 'CODE');
});
test('each character keeps its own build, budget and listings', () => {
  const S = st.openStore(null, JSON.stringify(old)), first = S.me.id, guide = S.me.guide;
  st.addChar(S);
  assert.deepEqual([S.pob, S.guideName, S.money, S.cands], ['', '', old.money, []]);
  S.pob = 'TWO'; S.money.div = 50; S.me.guide = guide;
  assert.deepEqual([S.variant, S.cands], ['A', []]);
  S.cands.push({ id: 5 });
  S.char = first;
  assert.deepEqual([S.pob, S.money.div, S.cands, S.variant], ['CODE', 7, old.cands, 'B']);
  st.removeChar(S);
  assert.deepEqual([S.chars.length, S.pob, S.cands], [1, 'TWO', [{ id: 5 }]]);
  st.removeChar(S);
  assert.deepEqual([S.chars.length, S.pob, S.guides.length], [1, '', 1]);
});
test('listings and ticks come back with their stage', () => {
  const S = st.openStore(null, JSON.stringify(old));
  S.variant = 'A';
  assert.deepEqual([S.cands, S.keep], [[], {}]);
  S.keep.Boots = true; S.cands = [{ id: 9 }];
  S.variant = 'B';
  assert.deepEqual([S.cands, S.keep], [old.cands, old.keep]);
  st.clearTicks(S);
  assert.deepEqual([S.keep, S.cands], [{}, old.cands]);
  S.variant = 'A';
  assert.deepEqual([S.keep, S.cands], [{}, [{ id: 9 }]]);
});
test('guides are kept apart, shared, and removed everywhere', () => {
  const S = st.openStore(null, null), A = { X: [1] }, B = { X: [2], Y: [3] };
  assert.equal(st.addGuide(S, { name: 'Monk guide', variants: A }), true);
  assert.equal(st.addGuide(S, { name: 'Monk guide', variants: B, stage: 'Y' }), true);
  assert.deepEqual([S.guides.map((g) => g.name), S.variant], [['Monk guide', 'Monk guide 2'], 'Y']);
  assert.equal(st.addGuide(S, { name: 'Again', variants: { X: [1] } }), false);
  assert.deepEqual([S.guides.length, S.guideName], [2, 'Monk guide']);
  S.cands.push({ id: 1 });
  st.addChar(S); S.me.guide = S.guides[0].id;
  st.removeGuide(S);
  assert.deepEqual([S.guides.length, S.chars.map((c) => c.guide), S.chars.map((c) => Object.keys(c.spots).length)], [1, ['', ''], [0, 0]]);
});
test('stages copied from one page collect in one guide', () => {
  const url = st.guideUrl(' https://www.mobalytics.gg/poe-2/builds/some-monk-build/?tab=3#x ');
  assert.equal(url, 'https://mobalytics.gg/poe-2/builds/some-monk-build');
  for (const bad of ['http://mobalytics.gg/poe-2/builds/x', 'https://mobalytics.gg.evil.com/poe-2/x', 'https://mobalytics.gg/lol', 'eNrt', '']) assert.equal(st.guideUrl(bad), '');
  const S = st.openStore(null, null), page = { title: 'Monk', url, league: 'L' };
  st.addGuideUrl(S, url);
  assert.deepEqual([S.guideName, S.variant], ['Some Monk Build', '']);
  st.addStage(S, [1], { ...page, stage: 'Early' });
  st.addStage(S, [2], { ...page, stage: 'Late', url: '' }); // copied without its address
  assert.deepEqual([S.guides.length, S.guideName, S.variants, S.variant, S.league], [1, 'Monk', { Early: [1], Late: [2] }, 'Late', 'L']);
  st.addStage(S, [4], { ...page, stage: 'Early', url: `${url}-2` }); // another page with the same title
  assert.deepEqual([S.guides.map((g) => g.name), S.variants], [['Monk', 'Monk 2'], { Early: [4] }]);
  st.addGuideUrl(S, url); S.guide.name = 'Mine'; S.guide.auto = false; S.variant = 'Early'; S.cands.push({ id: 1 }); S.keep.Belt = true;
  st.addStage(S, [5], { ...page, stage: 'Early' });
  assert.deepEqual([S.guideName, S.variants.Early, S.cands, S.keep], ['Mine', [5], [{ id: 1 }], {}]);
  st.addStage(S, [6], {}); st.addStage(S, [7], {}); // nothing known about the page
  assert.deepEqual([S.guides.length, S.guideName, Object.keys(S.variants)], [3, 'My guide', ['Stage 1', 'Stage 2']]);
});
test('stat importance belongs to a character and is saved', () => {
  const S = st.openStore(null, JSON.stringify(old));
  st.setWeight(S, 'explicit.stat_1', 2); st.setWeight(S, 'explicit.stat_2', 0); st.setWeight(S, 'explicit.stat_3', 0.5); st.setWeight(S, 'explicit.stat_3', 1);
  assert.deepEqual(again(S).weights, { 'explicit.stat_1': 2, 'explicit.stat_2': 0 });
  st.addChar(S);
  assert.deepEqual(S.weights, {});
  for (const weights of [null, 'x', [], { a: 'high', b: -1, c: null }]) assert.deepEqual(st.openStore(JSON.stringify({ chars: [{ weights }] }), null).weights, {}, JSON.stringify(weights));
});

test('nothing is held back unless the player says so', () => {
  const S = st.openStore('', '');
  assert.deepEqual([S.reserve, S.limit], [0, false]);
  S.reserve = 6; const again = st.openStore(JSON.stringify(S), '');
  assert.equal(again.reserve, 6);
  const before = JSON.parse(JSON.stringify(S)); delete before.noHold;
  assert.equal(st.openStore(JSON.stringify(before), '').reserve, 0);
});
