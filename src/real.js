// Asks Path of Building's engine what listings would really change, and remembers the answers for the build that is open.
// No DOM here. Tested in test/real.test.js

/** The text of a listing. Ones saved before the text was kept are put together again from what was read. */
export const rawOf = ({ raw, item }) => raw?.replace(/\n-+\nNote:.*$/m, '') || [`Rarity: ${item.rarity}`, item.name, item.base, '--------', ...item.mods.map((m) => m.text + (m.kind === 'explicit' ? '' : ` (${m.kind})`))].filter(Boolean).join('\n');

/** Path of Building names a jewel's slot after its place on the passive tree. Slots it does not have give ''. */
export const engineSlot = (build, slot) => (/^Jewel/.test(slot) ? (build.sockets?.[slot] ? `Jewel ${build.sockets[slot]}` : '') : / \(extra|Set 3$/.test(slot) ? '' : slot);

/** How much better `r` is than `base`: shares for damage and effective health, plain amounts for the rest. */
export function change(base, r) {
  const share = (k) => (base[k] > 0 && r[k] != null ? r[k] / base[k] - 1 : 0), plain = (k) => Math.round((r[k] ?? 0) - (base[k] ?? 0));
  return { dps: share('dps'), ehp: share('ehp'), move: share('move'), life: plain('life'), es: plain('es'), mana: plain('mana') };
}

/** `ask` sends a request to the engine, and `changed` is called when there is something new to show. */
export function realNumbers(ask, changed) {
  const R = { failed: '', base: null, skill: '' };
  let xml = '', turn = 0, queued = false;
  let have = new Map(), items = new Map(), sets = new Map();
  /** Forget everything and work with this build from now on. */
  R.open = (text) => { xml = text; turn++; queued = false; have = new Map(); items = new Map(); sets = new Map(); Object.assign(R, { failed: '', base: null, skill: '' }); };
  async function send() {
    const mine = turn, now = [...items], nowSets = [...sets];
    items = new Map(); sets = new Map();
    try {
      const a = await ask({ xml, items: now.map(([, w]) => w), sets: nowSets.map(([, w]) => w) });
      if (mine !== turn) return; // another build was opened meanwhile
      R.base = a.base; R.skill = a.skill;
      now.forEach(([k], i) => have.set(k, a.items[i])); nowSets.forEach(([k], i) => have.set(k, a.sets[i]));
    } catch (e) {
      if (mine !== turn) return;
      R.failed = String(e?.message || e);
    }
    queued = false;
    if (!R.failed && (items.size || sets.size)) later();
    changed();
  }
  const later = () => { if (!queued) { queued = true; const mine = turn; queueMicrotask(() => { if (mine === turn) send(); }); } };
  const get = (list, w) => {
    if (R.failed) return { error: R.failed };
    const k = JSON.stringify(w), r = have.get(k);
    if (!r) { list().set(k, w); later(); }
    return r;
  };
  /** The engine's answer, or undefined while it is still working on it. */
  R.item = (slot, raw) => (slot ? get(() => items, { slot, raw }) : { error: 'no such slot' });
  R.set = (list) => (list.every((w) => w.slot) ? get(() => sets, list) : { error: 'no such slot' });
  return R;
}
