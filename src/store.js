// What the app remembers between runs: characters, guides, and each character's listings for each guide stage.

export const KEY = 'build-buyer-2';
export const OLD_KEY = 'build-buyer-1'; // versions up to 0.2 held one build and one guide here. Read once, never changed.
const LEAGUE = 'Conquerors of Wraeclast';
const NO_GUIDE = 'My guide';

const newId = () => crypto.randomUUID().slice(0, 8);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const read = (text) => { try { const x = JSON.parse(text); return isObj(x) ? x : null; } catch { return null; } };
const unique = (name, taken) => { let out = name; for (let n = 2; taken.includes(out); n++) out = `${name} ${n}`; return out; };

const character = (c = {}) => ({
  id: newId(), name: '', is: '', pob: '', guide: '', ...c,
  money: { div: 100, ex: 0, chaos: 0, ...c.money }, reserve: c.reserve ?? 0,
  stages: { ...c.stages }, // guide id -> the stage last open
  spots: { ...c.spots }, // "guide id/stage" -> listings, ticks and price limits
  weights: Object.fromEntries(Object.entries(isObj(c.weights) ? c.weights : {}).filter(([, w]) => w >= 0 && Number.isFinite(w))), // stat id -> how much it matters, 1 when missing
});

/** The saved state, with shortcuts to whatever is open now. The shortcuts are not enumerable, so they are never saved. */
export function openStore(text, oldText) {
  const S = { chars: [], char: '', guides: [], rates: { ex: 300, chaos: 0 }, boxes: {}, tab: 'gear', slot: '', split: 0.45, fullPage: false, notes: [], removed: [], synced: null, engine: true, goal: 'guide', limit: false, noHold: false };
  const saved = read(text), old = saved ? null : read(oldText);
  for (const from of [saved, old]) for (const k in S) if (from?.[k] != null && Array.isArray(from[k]) === Array.isArray(S[k])) S[k] = from[k];
  if (old) {
    const g = Object.keys(old.variants || {}).length ? { id: newId(), name: old.guideName || NO_GUIDE, title: old.guideName === NO_GUIDE ? '' : old.guideName, page: true, league: old.league || LEAGUE, variants: old.variants } : null;
    S.guides = g ? [g] : [];
    S.chars = [character({
      pob: old.pob || '', guide: g?.id || '', money: old.money, reserve: old.reserve,
      ...(g ? { stages: { [g.id]: old.variant }, spots: { [`${g.id}/${old.variant}`]: { cands: old.cands || [], keep: old.keep || {}, caps: old.caps || {} } } } : {}),
    })];
  }
  S.guides = S.guides.filter((g) => isObj(g) && isObj(g.variants));
  S.chars = S.chars.filter(isObj).map(character);
  if (!S.chars.length) S.chars = [character()];
  if (!['gear', 'plan'].includes(S.tab)) S.tab = 'gear';
  if (!['guide', 'dps', 'ehp'].includes(S.goal)) S.goal = 'guide';
  S.engine = S.engine !== false;
  S.limit = S.limit === true;
  // Up to 0.3.0-beta.7 every character started with 6 div held back. That is now 0, once, for those who never changed it.
  if (!S.noHold) { for (const c of S.chars) if (c.reserve === 6) c.reserve = 0; S.noHold = true; }

  const on = (name, get, set) => Object.defineProperty(S, name, { get, set });
  on('me', () => S.chars.find((c) => c.id === S.char) || S.chars[0]);
  on('guide', () => S.guides.find((g) => g.id === S.me.guide) || null);
  on('guideName', () => S.guide?.name || '');
  on('variants', () => S.guide?.variants || {});
  on('league', () => S.guide?.league || LEAGUE);
  on('variant', () => { const v = S.me.stages[S.me.guide]; return Object.hasOwn(S.variants, v) ? v : Object.keys(S.variants)[0] || ''; }, (v) => { S.me.stages[S.me.guide] = v; });
  on('spot', () => { const v = S.variant; return v ? (S.me.spots[`${S.me.guide}/${v}`] ??= { cands: [], keep: {}, caps: {} }) : { cands: [], keep: {}, caps: {} }; });
  for (const k of ['cands', 'keep', 'caps']) on(k, () => S.spot[k], (v) => { S.spot[k] = v; });
  for (const k of ['pob', 'money', 'reserve', 'weights']) on(k, () => S.me[k], (v) => { S.me[k] = v; });
  return S;
}

export const charName = (c) => c.name || c.is || 'New character';

/** A second character starts with the same budget, since the stash is usually shared. */
export function addChar(S) {
  const c = character({ money: { ...S.money }, reserve: S.reserve });
  S.chars.push(c); S.char = c.id;
  return c;
}
export function removeChar(S) {
  const gone = S.me.id;
  S.chars = S.chars.filter((c) => c.id !== gone);
  if (!S.chars.length) S.chars = [character()];
  S.char = S.chars[0].id;
}
/** New gear makes the old ticks wrong. Listings stay. */
export const clearTicks = (S) => Object.values(S.me.spots).forEach((s) => { s.keep = {}; });

export function setWeight(S, id, w) {
  if (w === 1) delete S.weights[id]; else S.weights[id] = w;
}

export const uniqueGuideName = (S, name, self) => unique(name.trim() || NO_GUIDE, S.guides.filter((g) => g !== self).map((g) => g.name));

/** Add a guide and open it. The same guide loaded twice is only kept once. Returns false if it was already there. */
export function addGuide(S, { name, variants, stage = '', ...rest }) {
  const same = Object.keys(variants).length && S.guides.find((g) => JSON.stringify(g.variants) === JSON.stringify(variants));
  const g = same || { id: newId(), name: uniqueGuideName(S, name), league: S.league, variants, ...rest };
  if (!same) S.guides.push(g);
  S.me.guide = g.id;
  if (!same && stage) S.variant = stage;
  return !same;
}
export function removeGuide(S) {
  const { id } = S.guide;
  S.guides = S.guides.filter((g) => g.id !== id);
  for (const c of S.chars) {
    if (c.guide === id) c.guide = '';
    delete c.stages[id];
    for (const k of Object.keys(c.spots)) if (k.startsWith(`${id}/`)) delete c.spots[k];
  }
}

/** The address of a Mobalytics guide, without tracking or tab details. Empty for anything else. */
export function guideUrl(text) {
  try {
    const u = new URL(String(text).trim());
    return u.protocol === 'https:' && /^(www\.)?mobalytics\.gg$/.test(u.hostname) && /^\/poe-2\/./.test(u.pathname) ? `https://mobalytics.gg${u.pathname.replace(/\/+$/, '')}` : '';
  } catch { return ''; }
}
export function addGuideUrl(S, url) {
  const have = S.guides.find((g) => g.url === url);
  if (have) { S.me.guide = have.id; return; }
  const name = url.split('/').pop().split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ').slice(0, 60);
  addGuide(S, { name, variants: {}, page: true, title: '', url, auto: true });
}

/** Add a guide downloaded whole. It fills in, or replaces the stages of, the guide with the same address. */
export function addWhole(S, { name, variants, url }) {
  const now = S.guide, g = (url && S.guides.find((x) => x.url === url)) || (now?.page && now.url && !Object.keys(now.variants).length ? now : null);
  if (!g) { addGuide(S, { name, variants, page: true, title: name, url, auto: true }); return; }
  Object.assign(g, { variants, title: name, url: url || g.url });
  if (g.auto) g.name = uniqueGuideName(S, name, g);
  for (const c of S.chars) for (const k in c.spots) if (k.startsWith(`${g.id}/`)) c.spots[k].keep = {};
  S.me.guide = g.id;
}

/** Add one stage copied from a guide page. Stages of the same page collect in one guide, and copying one again replaces it. */
export function addStage(S, queries, { title = '', stage = '', url = '', league = LEAGUE } = {}) {
  const now = S.guide, waiting = now?.page && now.url && !Object.keys(now.variants).length; // added by its link, no stage copied yet
  let g = (url && S.guides.find((x) => x.url === url))
    || (title && S.guides.find((x) => x.page && x.title === title && !(url && x.url)))
    || (now?.page && !now.title && (waiting || !(url && now.url)) ? now : null);
  if (g) S.me.guide = g.id;
  else { addGuide(S, { name: title || NO_GUIDE, variants: {}, page: true, title, auto: true }); g = S.guide; }
  if (title) { g.title = title; if (g.auto) g.name = uniqueGuideName(S, title, g); }
  if (url) g.url = url;
  for (let i = 1; !stage; i++) if (!Object.hasOwn(g.variants, `Stage ${i}`)) stage = `Stage ${i}`;
  g.variants[stage] = queries;
  g.league = league;
  for (const c of S.chars) if (c.spots[`${g.id}/${stage}`]) c.spots[`${g.id}/${stage}`].keep = {};
  S.variant = stage;
  return stage;
}
