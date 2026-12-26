// Pure logic: no DOM, no network. Tested in test/core.test.js
import stat from './statdata.js';
import { baseSlot, uniqueSlot } from './itemdata.js';
import { handCategory } from './handdata.js';

export const RES = ['Fire', 'Cold', 'Lightning', 'Chaos'];
export const ATTR = ['Strength', 'Dexterity', 'Intelligence'];
const ELE = ['Fire', 'Cold', 'Lightning'];
const P_ALL = 'pseudo.pseudo_total_all_elemental_resistances';
const P_ELE = 'pseudo.pseudo_total_elemental_resistance';

/* ---------- compression ---------- */
const b64 = (s) => {
  s = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};
const pipe = async (bytes, stream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function decodePob(text) {
  text = text.trim();
  if (text.startsWith('<')) return text;
  if (/^https?:\/\/\S+$/i.test(text)) throw new Error('The app can\'t read that link. Open it, copy its Path of Building code, then paste the code here.');
  const code = (text.match(/[A-Za-z0-9_\-+/=]{100,}/g) || []).sort((a, b) => b.length - a.length)[0];
  if (!code) throw new Error('No Path of Building code found in that text. Paste the long code, not a link.');
  let xml;
  try {
    xml = new TextDecoder().decode(await pipe(b64(code), new DecompressionStream('deflate')));
  } catch {
    throw new Error('That code is cut off or damaged. Copy it again and paste the whole thing.');
  }
  if (!xml.includes('<PathOfBuilding')) throw new Error('That decoded, but it is not a Path of Building export.');
  return xml;
}

export async function encodeSearch(query) {
  const z = await pipe(new TextEncoder().encode(JSON.stringify(query)), new CompressionStream('gzip'));
  let s = '';
  for (const b of z) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** Exalted and chaos per divine for one league, from poe2scout's league list. Null when the league has no usable rate. */
export function readRates(leagues, league) {
  const l = Array.isArray(leagues) && leagues.find((x) => x?.Value === league);
  if (!l || !(l.DivinePrice > 0)) return null;
  const tidy = (n) => (n >= 100 ? Math.round(n) : +n.toPrecision(3));
  // The service answers exactly 50 when it has no chaos price, so that one is not a real rate.
  return { ex: tidy(l.DivinePrice), chaos: l.ChaosDivinePrice > 0 && l.ChaosDivinePrice !== 50 ? tidy(l.ChaosDivinePrice) : 0 };
}

export const tradeUrl = async (query, league) =>
  `https://pathofexile2.com/trade/search/poe2/${encodeURIComponent(league)}/${await encodeSearch(query)}`;

export async function decodeTradeLinks(text) {
  const out = [];
  const seen = new Set();
  const re = /pathofexile2?\.com\/trade2?\/search\/poe2\/([^/\s"'<>]+)\/(H4sI[A-Za-z0-9_-]+)/g;
  for (const m of text.matchAll(re)) {
    if (seen.has(m[2])) continue;
    seen.add(m[2]);
    try {
      const query = JSON.parse(new TextDecoder().decode(await pipe(b64(m[2]), new DecompressionStream('gzip'))));
      out.push({ league: decodeURIComponent(m[1]), query });
    } catch { /* one damaged link should not lose the rest */ }
  }
  return out;
}

/* ---------- mods ---------- */
const NUM = /[+-]?\d+(?:\.\d+)?/g;

export function matchMod(line) {
  const nums = [...line.matchAll(NUM)];
  if (nums.length > 5) return null;
  // Try every number as a variable first, then keep some literal ("for 3 seconds").
  const masks = [...Array(1 << nums.length).keys()].sort((a, b) => bits(a) - bits(b));
  for (const mask of masks) {
    let i = 0;
    const vals = [];
    const key = line.replace(NUM, (n) => {
      if (mask & (1 << i++)) return n;
      vals.push(parseFloat(n));
      return '#';
    });
    const hit = Object.hasOwn(stat.by, key) ? stat.by[key] : null;
    if (hit) {
      let v = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : (hit.v ?? 1);
      if (hit.n) v = -v;
      return { ids: hit.i, value: v };
    }
  }
  return null;
}
const bits = (n) => { let c = 0; while (n) { c += n & 1; n >>= 1; } return c; };

const newTotals = () => ({ Fire: 0, Cold: 0, Lightning: 0, Chaos: 0, Strength: 0, Dexterity: 0, Intelligence: 0, Life: 0 });

function addTotals(t, line) {
  let m;
  if ((m = line.match(/^([+-]?\d+)% to (.+?) Resistances?$/)) && !/maximum/i.test(m[2])) {
    const v = +m[1];
    if (m[2] === 'all Elemental') ELE.forEach((e) => (t[e] += v));
    else if (m[2] === 'all') RES.forEach((e) => (t[e] += v));
    else RES.forEach((e) => { if (m[2].includes(e)) t[e] += v; });
  } else if ((m = line.match(/^([+-]?\d+) to (all Attributes|(?:Strength|Dexterity|Intelligence)(?:(?:,| and) .+)?)$/))) {
    ATTR.forEach((a) => { if (m[2] === 'all Attributes' || m[2].includes(a)) t[a] += +m[1]; });
  } else if ((m = line.match(/^([+-]?\d+) to maximum Life$/))) t.Life += +m[1];
}

function finishItem(item) {
  item.stats = {};
  item.totals = newTotals();   // everything on the item, runes included
  const bare = newTotals();    // runes excluded: that is what a guide target means
  for (const mod of item.mods) {
    if (/^Bonded:/.test(mod.text)) continue;
    addTotals(item.totals, mod.text);
    if (mod.kind === 'rune') continue;
    addTotals(bare, mod.text);
    const hit = matchMod(mod.text);
    mod.known = !!hit;
    if (hit) hit.ids.forEach((id) => (item.stats[id] = (item.stats[id] || 0) + hit.value));
  }
  item.stats[P_ELE] = bare.Fire + bare.Cold + bare.Lightning;
  item.stats[P_ALL] = Math.min(bare.Fire, bare.Cold, bare.Lightning);
  return item;
}

const roll = (s, r) => s.replace(/(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)(?=\))/g, (_, a, b) => {
  const dp = Math.max((a.split('.')[1] || '').length, (b.split('.')[1] || '').length);
  return (+a + r * (+b - +a)).toFixed(dp);
}).replace(/\((-?\d+(?:\.\d+)?)\)/g, '$1');

export function parsePobItem(raw) {
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  const rarity = (lines.shift() || '').replace('Rarity:', '').trim();
  const item = { rarity, name: lines.shift() || '?', base: '', mods: [] };
  if ((rarity === 'RARE' || rarity === 'UNIQUE') && lines[0] && !/^[\w ]+:/.test(lines[0])) item.base = lines.shift();
  const at = lines.findIndex((l) => l.startsWith('Implicits:'));
  const nImp = at < 0 ? 0 : +lines[at].split(':')[1];
  const variant = lines.find((l) => l.startsWith('Selected Variant:'))?.split(':')[1].trim();
  lines.slice(at + 1).forEach((l, i) => {
    if (/^(Corrupted|Mirrored|Sanctified)$/.test(l)) return;
    const tags = [...l.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]);
    const v = tags.find((t) => t.startsWith('variant:'));
    if (v && variant && !v.slice(8).split(',').includes(variant)) return;
    const r = tags.find((t) => t.startsWith('range:'));
    const text = roll(l.replace(/\{[^}]*\}/g, ''), r ? parseFloat(r.slice(6)) : 0.5);
    const kind = tags.includes('rune') ? 'rune' : i < nImp ? 'implicit' : 'explicit';
    item.mods.push({ text, kind });
  });
  return finishItem(item);
}

export function parseCopiedItem(raw) {
  const lines = raw.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const get = (k) => lines.find((l) => l.startsWith(k + ':'))?.slice(k.length + 1).trim();
  const rarity = (get('Rarity') || 'RARE').toUpperCase();
  const at = lines.findIndex((l) => l.startsWith('Rarity:'));
  const head = lines.slice(at + 1);
  const cut = head.findIndex((l) => /^-{3,}$/.test(l));
  const names = (cut < 0 ? head.slice(0, 2) : head.slice(0, cut));
  const item = { rarity, name: names[0] || 'Pasted item', base: names[1] || '', itemClass: get('Item Class') || '', mods: [] };
  for (const l of lines) {
    if (/^-{3,}$/.test(l) || /^\{.*\}$/.test(l) || names.includes(l)) continue;
    if (/^(Item Class|Rarity|Requires|Requirements|Level|Str|Dex|Int|Item Level|Sockets|Quality|Armour|Evasion Rating|Energy Shield|Note|Rune|Limited to|Radius)\b.*:/.test(l)) continue;
    const kind = /\((rune|augment)\)$/i.test(l) ? 'rune' : /\((implicit|enchant)\)$/i.test(l) ? 'implicit' : 'explicit';
    const text = l.replace(/\s*\((?:implicit|enchant|rune|augment|fractured|crafted|desecrated|mutated)\)/gi, '')
      .replace(/(\d)\(-?[\d.]+--?[\d.]+\)/g, '$1').replace(/\s+—.*$/, '');
    const probe = newTotals();
    addTotals(probe, text);
    if (matchMod(text) || Object.values(probe).some(Boolean)) item.mods.push({ text, kind });
  }
  finishItem(item);
  const note = get('Note')?.match(/([\d.]+)\s*(divine|div|exalted|exalt|ex|chaos)\b/i);
  if (note) item.price = { amount: +note[1], currency: /^d/i.test(note[2]) ? 'div' : /^e/i.test(note[2]) ? 'ex' : 'chaos' };
  return item;
}
const PRICE = /(?:~(?:b\/o|price)\s+|Asking Price:\s*)([\d.,]+)\s*[×x]?\s*(divine|div|exalted|exalt|ex|chaos)\b/i;
const SOCKETED = /^(Weapon|Helmet|Body Armour|Gloves|Boots)/;
const HEAD = /^(Item Level|Requires|Quality)\b/;
/** A listing starts with its name and base, which the copied text runs together: "Brood BrowKamasan Tiara". Magic items have one name around the base. */
const pageHead = (lines, i) => {
  const l = lines[i];
  // Only the class may come between the name and properties such as "Item Level: 80".
  const next = lines.slice(i + 1, i + 14), props = next[0]?.includes(':') ? next : next.slice(1), at = props.findIndex((x) => HEAD.test(x));
  if (l.length > 90 || /[\d:%~]/.test(l) || at < 0 || props.slice(0, at).some((x) => !x.includes(':'))) return null;
  const base = BASES.find((b) => l.includes(b));
  if (!base) return null;
  if (l === base) return { name: i && !/[\d:%~]/.test(lines[i - 1]) ? lines[i - 1] : '', base };
  return l.endsWith(base) && l.at(-base.length - 1) !== ' ' ? { name: l.slice(0, -base.length), base } : { name: '', base: l };
};
/**
 * Text selected on the trade page, rewritten the way the game copies items. Empty when it is not from there.
 * kinds: item line -> rune, enchant, implicit and so on, when the copied page says so.
 */
export function fromPage(text, kinds = new Map()) {
  if (/^(Item Class|Rarity):/m.test(text)) return [];
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  // The line after a head is the item's class, and some classes, such as Ring, are bases too.
  const starts = lines.map((_, i) => ({ i, ...pageHead(lines, i) })).filter((h) => h.base).filter((h, n, all) => all[n - 1]?.i !== h.i - 1);
  return starts.map(({ i, name, base }, n) => {
    const block = lines.slice(i + 1, starts[n + 1]?.i), end = block.findIndex((l) => /^Asking Price:/.test(l));
    const body = end < 0 ? block : block.slice(0, end + 1), top = body.findLastIndex((l) => HEAD.test(l));
    const props = body.slice(0, top + 1), cls = props[0] && !props[0].includes(':') ? props.shift() : '';
    const states = body.filter((l) => /^(Corrupted|Mirrored|Sanctified|Unidentified)$/.test(l)), price = body.map((l) => l.match(PRICE)).find(Boolean);
    const stop = body.findIndex((l, j) => j > top && (/^(Corrupted|Mirrored|Sanctified|Unidentified)$/.test(l) || PRICE.test(l) || /^(Asking Price:|~|(\w+ )?DPS[\d.])/.test(l)));
    const mods = body.slice(top + 1, stop < 0 ? undefined : stop).map((l) => l.replace(/^Grants Skill (?=Level)/, 'Grants Skill: '));
    // Runes are listed first. Where the page does not say, a line whose stat comes again further down must be one, and so is what stands before it.
    const shape = (l) => l.replace(NUM, '#');
    const runes = mods.findLastIndex((l, j) => /^Bonded:/.test(l) || mods.slice(j + 1).some((m) => shape(m) === shape(l)));
    const kind = (l, j) => kinds.get(l) || (j <= runes && SOCKETED.test(baseSlot[base] || '') ? 'rune' : '');
    const rarity = uniqueSlot[name] ? 'Unique' : name ? 'Rare' : 'Magic';
    return [cls && `Item Class: ${cls}`, `Rarity: ${rarity}`, name, base, '--------', ...props, '--------', ...mods.map((l, j) => l + (kind(l, j) && kind(l, j) !== 'explicit' ? ` (${kind(l, j)})` : '')), ...(states.length ? ['--------', ...states] : []), ...(price ? ['--------', `Note: ~b/o ${price[1].replace(/,/g, '')} ${price[2].toLowerCase()}`] : [])].filter(Boolean).join('\n');
  });
}
/** A listing pasted before trade page text was understood, read again. Its price is left as it was. */
export function reread(c) {
  const [raw] = c.raw ? fromPage(c.raw) : [];
  return raw ? { ...c, raw, item: parseCopiedItem(raw) } : c;
}
/** Where a pasted item goes: the open slot if it fits there, else the first slot it does fit. */
export function slotFor(item, open, slots) {
  const base = item.base || BASES.find((b) => item.name.includes(b)), kind = uniqueSlot[item.name] || baseSlot[base] || baseSlot[BASES.find((b) => (base || '').includes(b))];
  const group = { 'Life Flask': 'Flask 1', 'Mana Flask': 'Flask 2' }[kind] || kind;
  const fits = (s) => (/^Weapon/.test(group) && s === open ? /^Weapon/.test(s) : s.startsWith(group));
  return !group || fits(open) ? open : slots.find(fits) || open;
}
export const splitListings = (t) => {
  const key = /^Item Class:/m.test(t) ? /^(?=Item Class:)/m : /^(?=Rarity:)/m;
  return t.split(key).map((s) => s.trim()).filter((s) => s.length > 10);
};

/* ---------- build ---------- */
const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w]+)="([^"]*)"/g)].map((m) => [m[1], unesc(m[2])]));
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const activeSet = (xml) => attrs(xml.match(/<Items ([^>]*)>/)?.[1] || '').activeItemSet || '1';
const itemSets = (xml) => [...xml.matchAll(/<ItemSet ([^>]*)>([\s\S]*?)<\/ItemSet>/g)];

export function parseBuild(xml, setId) {
  const b = attrs(xml.match(/<Build ([^>]*)>/)?.[1] || '');
  const stats = {};
  for (const m of xml.matchAll(/<PlayerStat ([^>]*)\/>/g)) { const a = attrs(m[1]); stats[a.stat] = +a.value; }
  const items = {};
  for (const m of xml.matchAll(/<Item ([^>]*)>([\s\S]*?)<\/Item>/g))
    items[attrs(m[1]).id] = parsePobItem(unesc(m[2].replace(/<ModRange[^>]*\/>/g, '')));
  const active = setId ?? activeSet(xml);
  const sets = itemSets(xml);
  const set = sets.find((s) => attrs(s[1]).id === active) || sets[0];
  const slots = {};
  if (set) for (const m of set[2].matchAll(/<Slot ([^>]*)\/>/g)) {
    const a = attrs(m[1]);
    if (items[a.itemId]) slots[a.name] = items[a.itemId];
  }
  const treeAt = +(attrs(xml.match(/<Tree ([^>]*)>/)?.[1] || '').activeSpec || 1) - 1;
  const specs = [...xml.matchAll(/<Spec [\s\S]*?<\/Spec>/g)].map((m) => m[0]);
  // Another gear set brings its own tree when the two share a title or a {1} style link.
  const mark = (t = '') => t.match(/\{[^}]*\}/)?.[0] || t;
  const own = setId && set ? mark(attrs(set[1]).title) : '';
  const spec = (own && specs.find((s) => mark(attrs(s.slice(0, s.indexOf('>'))).title) === own)) || specs[treeAt] || '';
  const sockets = {}; // where each jewel sits on the tree
  let n = 0;
  for (const m of spec.matchAll(/<Socket ([^>]*)\/>/g)) {
    const a = attrs(m[1]), it = items[a.itemId];
    if (it) { slots[`Jewel ${++n}`] = it; sockets[`Jewel ${n}`] = a.nodeId; }
  }
  const gems = [...xml.matchAll(/<Skill ([^>]*)>([\s\S]*?)<\/Skill>/g)]
    .filter((m) => attrs(m[1]).enabled !== 'false')
    .map((m) => [...m[2].matchAll(/<Gem ([^>]*?)\/?>/g)].map((g) => attrs(g[1]).nameSpec).filter(Boolean)).filter((g) => g.length);
  const res = {};
  for (const r of RES) {
    const shown = stats[r + 'Resist'] ?? 0;
    res[r] = { total: shown + (stats[r + 'ResistOverCap'] || 0), cap: shown + (stats['Missing' + r + 'Resist'] || 0) };
    if (!stats[r + 'ResistOverCap'] && !stats['Missing' + r + 'Resist'] && shown < 75) res[r].cap = 75;
  }
  const attr = { Strength: [stats.Str, stats.ReqStr], Dexterity: [stats.Dex, stats.ReqDex], Intelligence: [stats.Int, stats.ReqInt] };
  return { cls: b.ascendClassName && b.ascendClassName !== 'None' ? b.ascendClassName : b.className, level: +b.level, stats, slots, sockets, gems, res, attr };
}

/* ---------- guide targets ---------- */
const CAT = { 'accessory.ring': 'Ring', 'accessory.amulet': 'Amulet', 'accessory.belt': 'Belt', 'armour.helmet': 'Helmet', 'armour.chest': 'Body Armour', 'armour.gloves': 'Gloves', 'armour.boots': 'Boots', 'flask.life': 'Life Flask', 'flask.mana': 'Mana Flask', jewel: 'Jewel' };
/** Takes a trade query, or a { group, query, alt } entry made by guideFromPob. */
export function targetFromQuery(entry) {
  const query = entry.query ?? entry;
  const cat = query.filters?.type_filters?.filters?.category?.option || '';
  const type = typeof query.type === 'string' ? query.type : query.type?.option;
  const name = typeof query.name === 'string' ? query.name : query.name?.option;
  const group = (name && uniqueSlot[name]) || (type && baseSlot[type]) || CAT[cat]
    || (/^weapon/.test(cat) ? 'Weapon 1' : /^armour/.test(cat) ? 'Weapon 2' : /^jewel/.test(cat) ? 'Jewel' : 'Other');
  const stats = (query.stats || []).filter((g) => g.type === 'and').flatMap((g) => g.filters || []).filter((f) => !f.disabled)
    .map((f) => ({ id: f.id, label: label(f.id), min: f.value?.min ?? null, ...(entry.alt?.[f.id] ? { alt: entry.alt[f.id] } : {}) }));
  return { name: name || '', type: type || '', group: entry.group || group, stats, query, ...(entry.query ? { copied: true } : {}) };
}
export const label = (id) =>
  id === P_ELE ? '#% total Elemental Resistance' : id === P_ALL ? '#% to all Elemental Resistances' : stat.lab[id.split('stat_')[1]] || id;
export const valueOf = (item, id) => item?.stats[id.startsWith('pseudo') ? id : id.split('stat_')[1]] || 0;

const statScore = (item, s) => {
  const v = valueOf(item, s.id);
  if (s.min == null) return v ? 1 : 0;
  if (s.min <= 0) return v >= s.min ? 1 : 0;
  return Math.max(0, Math.min(1, v / s.min));
};
/** 0..1: how much of the guide's target this item meets. */
export function score(item, target) {
  if (!item) return 0;
  if (target.name) return item.name === target.name ? 1 : 0;
  if (target.group === 'Charm' && target.type && !isType(item, target)) return 0;
  const total = target.stats.reduce((a, s) => a + (s.w ?? 1), 0);
  if (!total) return target.copied && target.type ? +isType(item, target) : 1;
  return target.stats.reduce((a, s) => a + (s.w ?? 1) * statScore(item, s), 0) / total;
}
const rowScore = ({ item, eff, target }) => score(target.name && item?.name === target.name ? item : eff, target);
/** Score rows by how much each stat matters to the player: { stat id: weight }, 1 when not set. Slots are paired before this, so they never move. */
export const weigh = (rows, weights) => rows.map((r) => {
  if (r.target.name) return r; // a unique is either the right one or not
  const target = { ...r.target, stats: r.target.stats.map((s) => ({ ...s, w: weights[s.id] ?? 1 })) };
  return { ...r, target, score: rowScore({ ...r, target }) };
});

const isType = (item, t) => !!item && !!t.type && (item.base === t.type || item.name.includes(t.type));
export const isMirror = (it) => it?.name === "Kalandra's Touch";
/** Kalandra's Touch reads as whatever is in the other ring slot. */
export const effective = (slots, slot) => {
  const it = slots[slot];
  if (!isMirror(it)) return it;
  const other = slots[slot === 'Ring 1' ? 'Ring 2' : 'Ring 1'];
  return isMirror(other) ? undefined : other;
};

const FAMILY = { Ring: ['Ring 1', 'Ring 2'], Jewel: 'Jewel', Charm: 'Charm', 'Life Flask': ['Flask 1'], 'Mana Flask': ['Flask 2'], 'Weapon 1': ['Weapon 1', 'Weapon 1 Swap', 'Weapon 1 Set 3'], 'Weapon 2': ['Weapon 2', 'Weapon 2 Swap'] };
// Guides list gear in this order, which places uniques newer than our item data.
const ORDER = ['Weapon 1', 'Ring', 'Helmet', 'Body Armour', 'Amulet', 'Ring', 'Weapon 2', 'Gloves', 'Belt', 'Boots'];
export const targetsFrom = (queries) => queries.map(targetFromQuery)
  .map((t, i, all) => t.group === 'Other' && ORDER[i] && !all.some((x) => x.group === ORDER[i]) ? { ...t, group: ORDER[i], guessed: true } : t);

const GEAR = /^(Weapon [12]( Swap| Set 3)?|Helmet|Body Armour|Gloves|Boots|Amulet|Ring \d|Belt|Charm \d|Flask \d|Jewel \d+)$/;
const SLOT_GROUP = { 'Flask 1': 'Life Flask', 'Flask 2': 'Mana Flask' };
const SLOT_CAT = Object.fromEntries(Object.entries(CAT).map(([cat, group]) => [group, cat]));
const PURE_ELE = /to (?:all Elemental|(?:Fire|Cold|Lightning)(?: and (?:Fire|Cold|Lightning))?) Resistances?$/;
const BASES = Object.keys(baseSlot).sort((a, b) => b.length - a.length);

/** One worn item as something to look for: a unique by name, anything else by its type and rolls. */
function entryFromItem(slot, item) {
  const group = SLOT_GROUP[slot] || slot.replace(/^(Ring|Charm|Jewel) \d+$/, '$1').replace(/ (Swap|Set 3)$/, '');
  const query = { status: { option: 'securable' }, stats: [{ type: 'and', filters: [] }] };
  if (item.rarity === 'UNIQUE') return { group, query: { ...query, name: item.name, filters: { type_filters: { filters: { rarity: { option: 'unique' } } } } } };
  const base = item.base || BASES.find((b) => item.name.includes(b)) || '';
  const cat = SLOT_CAT[group] || handCategory[base];
  if (cat) query.filters = { type_filters: { filters: { category: { option: cat } } } };
  else if (base) query.type = base;
  const mins = new Map(), alt = {};
  for (const m of item.mods) {
    // Runes and implicits are left out: the first are added after buying, the second come with the base.
    if (m.kind !== 'explicit' || PURE_ELE.test(m.text) && !/maximum/i.test(m.text)) continue;
    const hit = matchMod(m.text);
    if (!hit) continue;
    const onMap = (i) => /\b(Map|Area)\b/.test(stat.lab[i] || '');
    const [id, ...rest] = [...hit.ids].sort((x, y) => onMap(x) - onMap(y)).map((i) => `explicit.stat_${i}`);
    mins.set(id, (mins.get(id) || 0) + hit.value);
    if (rest.length) alt[id] = rest;
  }
  if (item.stats[P_ELE] > 0 && !/^(Charm|Jewel|.*Flask)$/.test(group)) mins.set(P_ELE, item.stats[P_ELE]);
  query.stats[0].filters = [...mins].map(([id, v]) => ({ id, value: v > 0 ? { min: Math.round(v * 10) / 10 } : {} }));
  if (!mins.size && base) query.type = base; // nothing else to tell it apart by
  return { group, query, ...(Object.keys(alt).length ? { alt } : {}) };
}

/** A guide page's heading, without the game name, patch tags and tagline. */
export const guideTitle = (h) => h.replace(/^\s*PoE ?2\b/i, '').replace(/\[[^\]]*\]/g, '').split(' - ')[0].replace(/\s+/g, ' ').trim().slice(0, 60);

/** Read a Path of Building export as a guide. Each gear set in it becomes a stage. */
export function guideFromPob(xml) {
  const variants = {}, active = activeSet(xml);
  let stage = '', build;
  for (const s of itemSets(xml)) {
    const a = attrs(s[1]);
    build = parseBuild(xml, a.id);
    const entries = Object.entries(build.slots).filter(([slot]) => GEAR.test(slot)).map(([slot, item]) => entryFromItem(slot, item));
    if (!entries.length) continue;
    const title = (a.title || '').replace(/\^(?:x[0-9a-f]{6}|\d)/gi, '').replace(/\{[^}]*\}/g, '').trim() || 'Default';
    let name = title;
    for (let n = 2; Object.hasOwn(variants, name); n++) name = `${title} ${n}`;
    variants[name] = entries;
    if (a.id === active || !stage) stage = name;
  }
  if (!stage) throw new Error('That build has no gear in it, so there is nothing to compare with.');
  return { name: `${build.cls} guide`, variants, stage };
}

const FILE_SLOT = { Helm: 'Helmet', BodyArmour: 'Body Armour', Gloves: 'Gloves', Boots: 'Boots', Amulet: 'Amulet', Belt: 'Belt' };
const SETS = ['', ' Swap', ' Set 3'];
function fileSlot({ inventory_id: id = '', slot_x: x = 0 }, item) {
  const [, kind, n] = String(id).match(/^([A-Za-z]+)(\d*)$/) || [];
  if (kind === 'Weapon' || kind === 'Offhand') return SETS[n - 1] == null ? '' : `Weapon ${kind === 'Weapon' ? 1 : 2}${SETS[n - 1]}`;
  if (kind === 'Ring') return `Ring ${n}`;
  if (kind === 'Charm') return `Charm ${x + 1}`;
  if (kind === 'Flask') return `Flask ${/Life Flask/.test(item.base) ? 1 : /Mana Flask/.test(item.base) ? 2 : x + 1}`;
  return FILE_SLOT[kind] || '';
}
/** Read the build files a guide page offers for download. Each file is one stage. Null when none of them is a guide. */
export function guideFromFiles(files, fileName = '') {
  const variants = {};
  // The zip is named after the guide. A single file is named after its stage as well, so its title comes from inside.
  let title = /\.zip$/i.test(fileName) ? fileName.slice(0, -4).replace(/ \(\d+\)$/, '').trim() : '', url = '';
  for (const { name, text } of files) {
    let d;
    try { d = JSON.parse(text); } catch { continue; }
    if (!Array.isArray(d?.inventory_slots)) continue;
    const entries = [];
    for (const s of d.inventory_slots) {
      const [base = '', ...lines] = String(s?.additional_text || '').split('\n').map((l) => l.trim()).filter(Boolean);
      const item = finishItem({ rarity: s?.unique_name ? 'UNIQUE' : 'RARE', name: s?.unique_name || base, base, mods: lines.map((l) => ({ text: l.replace(/^\d+\.\s+/, ''), kind: 'explicit' })) });
      const slot = item.name && fileSlot(s, item);
      if (slot) entries.push(entryFromItem(slot, item));
    }
    if (!entries.length) continue;
    // Files are named "stage - guide title", with the title cut short.
    const full = String(d.name || name.replace(/\.build$/i, '')), cuts = [...full.matchAll(/ - /g)].map((m) => m.index);
    const cut = cuts.find((i) => title.startsWith(full.slice(i + 3))) ?? (title.startsWith(full) ? -1 : cuts[0] ?? -1);
    if (!title) title = full.slice(cut < 0 ? 0 : cut + 3);
    const stage = cut < 0 ? 'Default' : full.slice(0, cut).trim().slice(0, 60);
    let label = stage;
    for (let n = 2; Object.hasOwn(variants, label); n++) label = `${stage} ${n}`;
    variants[label] = entries;
    url ||= String(d.link || '');
  }
  return Object.keys(variants).length ? { name: guideTitle(title) || 'My guide', variants, url } : null;
}

/** Pair every guide target with one slot. Exact uniques first, then best match. */
export function assign(build, targets) {
  const used = new Set();
  const rows = targets.map((t) => ({ t, slot: null }));
  const options = (t) => {
    const f = FAMILY[t.group] ?? [t.group];
    if (Array.isArray(f)) return f;
    const count = targets.filter((x) => x.group === t.group).length;
    const have = Object.keys(build.slots).filter((s) => s.startsWith(f + ' '));
    const out = [...have];
    for (let i = 1; out.length < Math.max(count, have.length); i++) if (!out.includes(`${f} ${i}`)) out.push(`${f} ${i}`);
    return out;
  };
  for (const r of rows) if (r.t.name) {
    const s = options(r.t).find((o) => !used.has(o) && build.slots[o]?.name === r.t.name);
    if (s) { r.slot = s; used.add(s); }
  }
  for (const group of new Set(targets.map((t) => t.group))) {
    const open = rows.filter((r) => !r.slot && r.t.group === group);
    if (group.startsWith('Weapon')) {
      for (const r of open) { const s = options(r.t).find((o) => !used.has(o)); if (s) { r.slot = s; used.add(s); } }
      continue;
    }
    const pairs = open.flatMap((r) => options(r.t).map((s) => ({ r, s, v: score(effective(build.slots, s), r.t) + (isType(build.slots[s], r.t) ? 0.01 : 0) }))).sort((a, b) => b.v - a.v);
    for (const p of pairs) if (!p.r.slot && !used.has(p.s)) { p.r.slot = p.s; used.add(p.s); }
  }
  let extra = 1;
  return rows.map((r) => {
    const slot = r.slot || `${r.t.group} (extra ${extra++})`;
    const item = build.slots[slot];
    const eff = effective(build.slots, slot);
    return { slot, target: r.t, item, eff, score: rowScore({ item, eff, target: r.t }), mirrored: isMirror(item) };
  });
}

/* ---------- search ---------- */
/** opts: { stats:[{id,min,on}], loosen:0.5..1, need:number|null, cap:number|null } */
export function buildSearch(target, { stats = target.stats.map((s) => ({ ...s, on: true })), loosen = 1, need = null, cap = null } = {}) {
  const q = structuredClone(target.query);
  const on = stats.filter((s) => s.on);
  const filters = on.flatMap((s) => [s.id, ...(s.alt || [])].map((id) => ({
    id, value: s.min == null ? {} : { min: s.min * loosen >= 10 ? Math.floor(s.min * loosen) : Math.round(s.min * loosen * 10) / 10 },
  })));
  // The site lists some stats twice, for the item itself and for the character. An item only ever has one of the two,
  // so asking for both and counting matches finds either.
  if (filters.length > on.length) need = Math.min(need || on.length, on.length);
  q.stats = need && need < filters.length ? [{ type: 'count', value: { min: need }, filters }] : [{ type: 'and', filters }];
  if (cap > 0) {
    q.filters ??= {};
    q.filters.trade_filters = { filters: { price: { option: 'divine', max: cap } } };
  }
  return q;
}

/* ---------- money and plan ---------- */
export const toDiv = (p, rates) => p?.amount == null ? NaN : p.currency === 'div' ? p.amount : rates[p.currency] > 0 ? p.amount / rates[p.currency] : NaN;

const NON_ACTIVE = /Swap|Set 3|extra/;
export function totalsOf(slots) {
  const t = newTotals();
  for (const s of Object.keys(slots)) {
    if (NON_ACTIVE.test(s)) continue;
    const it = effective(slots, s);
    if (it) for (const k in t) t[k] += it.totals[k];
  }
  return t;
}
/** What changes, and which limits break, if `swaps` {slot:item} are worn. */
export function check(build, swaps) {
  const before = totalsOf(build.slots);
  const after = totalsOf({ ...build.slots, ...swaps });
  const delta = {};
  for (const k in before) delta[k] = after[k] - before[k];
  const unmet = [];
  const breaks = [];
  const warns = [];
  for (const r of RES) {
    const { total, cap } = build.res[r];
    const now = total + delta[r];
    if (now < Math.min(cap, total)) (r === 'Chaos' ? warns : breaks).push(`${r} res ${now}%${r === 'Chaos' ? '' : ` (needs ${Math.min(cap, total)}%)`}`);
  }
  for (const a of ATTR) {
    const [have, req] = build.attr[a];
    if (delta[a] < 0 && have >= req && have + delta[a] < req) unmet.push(`${a} ${have + delta[a]} (needs ${req})`);
  }
  return { delta, breaks: [...breaks, ...unmet], warns, unmet };
}

/** A planned set with what it changes when worn. */
export const checked = (build, set) => ({ ...set, check: check(build, Object.fromEntries(set.picks.map((p) => [p.slot, p.c.item]))) });

// A full flask, charm or jewel match is worth a quarter of a main gear slot.
export const weight = (slot) => (/^(Flask|Charm|Jewel)/.test(slot) ? 0.25 : 1);

/**
 * Best set of candidates within budget that keeps resistances and attributes legal. `sets` holds the best few, best first.
 * gainOf(candidate, row) says what one item is worth. Without it, that is how much closer to the guide it is.
 */
export function plan(build, rows, candidates, budget, rates, { maxNodes = 400000, few = 1, lax = false, gainOf = (c, row) => (score(c.item, row.target) - row.score) * weight(row.slot) } = {}) {
  const groups = rows.map((row) => ({
    row,
    opts: candidates.filter((c) => c.slot === row.slot).map((c) => ({ c, div: toDiv(c.price, rates), gain: gainOf(c, row) }))
      .filter((o) => o.div >= 0 && o.div <= budget && o.gain > 0.0001),
  })).filter((g) => g.opts.length).sort((a, b) => best(b) - best(a));
  function best(g) { return Math.max(...g.opts.map((o) => o.gain)); }
  const rest = groups.map((_, i) => groups.slice(i).reduce((a, g) => a + best(g), 0)).concat(0);
  const sets = [{ gain: 0, cost: 0, picks: [] }];
  const better = (gain, cost, t) => !t || gain > t.gain + 1e-9 || (Math.abs(gain - t.gain) < 1e-9 && cost < t.cost);
  let nodes = 0;
  const swaps = {};
  const picks = [];
  (function go(i, gain, cost, added) {
    if (++nodes > maxNodes) return;
    if (added && better(gain, cost, sets[few - 1]) && !check(build, swaps)[lax ? 'unmet' : 'breaks'].length) {
      const at = sets.findIndex((t) => better(gain, cost, t));
      sets.splice(at < 0 ? sets.length : at, 0, { gain, cost, picks: [...picks] });
      sets.length = Math.min(sets.length, few);
    }
    if (i >= groups.length || (sets[few - 1] && gain + rest[i] < sets[few - 1].gain - 1e-9)) return;
    const g = groups[i];
    for (const o of [...g.opts].sort((a, b) => b.gain - a.gain)) {
      if (cost + o.div > budget + 1e-9) continue;
      swaps[g.row.slot] = o.c.item; picks.push({ ...o, slot: g.row.slot });
      go(i + 1, gain + o.gain, cost + o.div, true);
      delete swaps[g.row.slot]; picks.pop();
    }
    go(i + 1, gain, cost, false);
  })(0, 0, 0, false);
  return { ...checked(build, sets[0]), complete: nodes <= maxNodes, sets };
}

/* ---------- screenshot numbers ---------- */
/**
 * Turn a small RGBA crop into black digits on white. Stack numbers are white, so colour counts against a pixel.
 * Short specks of item art are dropped, and digits are spaced out because "11" otherwise reads as "1".
 */
export function cleanDigits(rgba, w, h, { height = 64, pad = 24, gap = 14 } = {}) {
  const white = new Float32Array(w * h);
  for (let i = 0; i < white.length; i++) {
    const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
    const lo = Math.min(r, g, b);
    white[i] = Math.max(0, 2 * lo - Math.max(r, g, b));
  }
  const k = Math.max(1, height / h), W = Math.round(w * k), H = Math.round(h * k);
  const big = new Float32Array(W * H);
  let max = 0;
  const src = (v, n) => { const p = Math.min(n - 1, Math.max(0, (v + 0.5) / k - 0.5)), a = Math.floor(p); return [a, Math.min(n - 1, a + 1), p - a]; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [x0, x1, fx] = src(x, w), [y0, y1, fy] = src(y, h);
    const v = (white[y0 * w + x0] * (1 - fx) + white[y0 * w + x1] * fx) * (1 - fy) + (white[y1 * w + x0] * (1 - fx) + white[y1 * w + x1] * fx) * fy;
    big[y * W + x] = v;
    max = Math.max(max, v);
  }
  const seen = new Uint8Array(W * H);
  const blobs = [];
  const lit = (i) => big[i] > max * 0.62 && !seen[i];
  for (let i = 0; i < big.length; i++) if (lit(i)) {
    const px = [i];
    seen[i] = 1;
    let left = W, top = H, bottom = 0;
    for (let n = 0; n < px.length; n++) {
      const x = px[n] % W, y = Math.floor(px[n] / W);
      left = Math.min(left, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      for (let Y = Math.max(0, y - 1); Y <= Math.min(H - 1, y + 1); Y++) for (let X = Math.max(0, x - 1); X <= Math.min(W - 1, x + 1); X++) {
        const j = Y * W + X;
        if (lit(j)) { seen[j] = 1; px.push(j); }
      }
    }
    blobs.push({ px, left, tall: bottom - top + 1 });
  }
  const tallest = Math.max(0, ...blobs.map((b) => b.tall));
  const digits = blobs.filter((b) => b.tall >= tallest / 2).sort((a, b) => a.left - b.left);
  const width = W + pad * 2 + gap * Math.max(0, digits.length - 1), out = H + pad * 2;
  const gray = new Uint8Array(width * out).fill(255);
  digits.forEach((b, n) => b.px.forEach((i) => { gray[(Math.floor(i / W) + pad) * width + pad + n * gap + (i % W)] = 0; }));
  return { gray, width, height: out, digits: digits.length };
}
