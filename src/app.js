import * as core from './core.js';
import * as store from './store.js';
import { unzip } from './zip.js';
import { iconFor } from './icons.js';
import { realNumbers, rawOf, engineSlot, change } from './real.js';
import { describe, refLabel, appendNotes } from './feedback.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n, d = 1) => (Number.isFinite(n) ? String(+n.toFixed(d)) : '?');
const pct = (n) => Math.round(n * 100) + '%';
const CUR = { div: 'Divine', ex: 'Exalted', chaos: 'Chaos' };
const SHARE = { Amulet: 0.25, Gloves: 0.15, 'Ring 1': 0.15, 'Body Armour': 0.15, 'Ring 2': 0.1, Boots: 0.1, Helmet: 0.1, 'Weapon 1': 0.1, 'Weapon 2': 0.1, Belt: 0.05 };

const S = store.openStore(localStorage.getItem(store.KEY), localStorage.getItem(store.OLD_KEY));
let saveFailed = false;
const save = () => { try { localStorage.setItem(store.KEY, JSON.stringify(S)); } catch { if (!saveFailed) toast('Could not save. Changes will be lost when you close the app.'); saveFailed = true; } };

window.desktop.onUpdate((version) => {
  $('#update').hidden = false;
  $('#update').title = `Version ${version} is ready. It also installs when you close the app.`;
});
$('#update').addEventListener('click', () => { $('#update').disabled = true; $('#update').textContent = 'Restarting'; window.desktop.updateNow(); });

let build = null;
let rows = [];
let search = {};      // per slot search settings, this session only
let shot = null;
let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 4000); }

const wallet = () => ['div', 'ex', 'chaos'].reduce((a, c) => a + (core.toDiv({ amount: +S.money[c] || 0, currency: c }, S.rates) || 0), 0);
const spend = () => Math.max(0, wallet() - (+S.reserve || 0));
const capFor = (slot) => S.caps[slot] ?? Math.max(1, Math.round(spend() * (SHARE[slot] ?? 0.03)));
/** Other tabs of the same guide that ask for the unique already worn. */
const usedIn = (item) => item?.rarity === 'UNIQUE' ? Object.keys(S.variants).filter((v) => S.variants[v].some((q) => (q.query ?? q).name === item.name)) : [];
const kept = (r) => S.keep[r.slot] ?? (r.score >= 0.999 || core.isMirror(r.item) || (r.score < 1 && usedIn(r.item).length > 0));
const live = () => rows.filter((r) => !kept(r));

/* ---------- real numbers ---------- */
let buildXml = '';
const real = realNumbers((q) => window.desktop.engine(q), showReal);
const realOn = () => S.engine && !real.failed;
const realOf = (c) => real.item(engineSlot(build, c.slot), rawOf(c));
/** Fill in what the engine has worked out. Only that part is redrawn, so nothing being typed is lost. */
function showReal() {
  if (!build || !S.engine) return;
  if (S.tab === 'plan') { const at = keyOf(document.activeElement); $('#view').innerHTML = planView(); if (at) $(at)?.focus({ preventScroll: true }); return; }
  document.querySelectorAll('[data-real]').forEach((e) => { const c = S.cands.find((x) => x.id === +e.dataset.real); if (c) e.innerHTML = realView(c); });
  if ($('#realnote')) $('#realnote').innerHTML = realNote();
}
const signed = (n, unit = '') => `${n > 0 ? '+' : ''}${n}${unit}`;
/** The changes worth reading, as text: shares to a tenth of a percent, plain numbers whole. */
function changeView(r) {
  const d = change(real.base, r), one = (v, name) => (Math.abs(v) >= 0.0005 ? [`<span class="${v > 0 ? 'ok' : 'bad'}">${signed(+(v * 100).toFixed(1), '%')} ${name}</span>`] : []);
  const plain = (v, name) => (v ? [`${signed(v)} ${name}`] : []);
  return [...one(d.dps, 'DPS'), ...one(d.ehp, 'effective health'), ...one(d.move, 'movement'), ...plain(d.life, 'life'), ...plain(d.es, 'energy shield'), ...plain(d.mana, 'mana')].join(', ') || 'No change to damage or defences';
}
const useless = (c, r) => /^Weapon/.test(c.slot) && !!real.skill && real.base.dps > 0 && r.dps === 0;
function realView(c) {
  if (!realOn()) return '';
  const r = realOf(c);
  if (!r) return '<span class="dim">Calculating</span>';
  if (r.error) return '<span class="dim">DPS and defences could not be calculated</span>';
  return (useless(c, r) ? `<span class="bad">${esc(real.skill)} cannot be used with it</span>` : changeView(r)) + (r.unread.length ? `<br><span class="warn">Not counted: ${esc(r.unread.join(', '))}</span>` : '');
}
const realNote = () => (!S.engine ? '' : real.failed ? '<span class="warn">Real numbers are not available for this build, so only guide match is shown.</span> <button class="link" data-act="retry">Try again</button>'
  : real.base ? `${real.skill ? `DPS is for ${esc(real.skill)}, the main skill in your build code. ` : ''}Your runes and anoint are moved to listings that have none.` : '');
const realSwitch = () => `<label class="row" title="Uses Path of Building's own calculations, on this PC"><input type="checkbox" id="engine" ${S.engine ? 'checked' : ''}> Real DPS and defences</label>`;

const labelOf = (b) => `Level ${b.level} ${b.cls}`;
let loads = 0;
async function load() {
  const turn = ++loads;
  let b = null, xml = '', bad = '';
  try { xml = S.pob ? await core.decodePob(S.pob) : ''; b = xml ? core.parseBuild(xml) : null; } catch (e) { bad = e.message; }
  if (turn !== loads) return; // a newer choice was made meanwhile
  build = b;
  if (xml !== buildXml) { buildXml = xml; real.open(xml); }
  if (b) S.me.is = labelOf(b);
  if (bad) toast(bad);
  rows = build ? core.weigh(core.assign(build, core.targetsFrom(S.variants[S.variant] || [])), S.weights) : [];
  if (!rows.some((r) => r.slot === S.slot)) S.slot = biggest()?.slot || rows[0]?.slot || '';
  search = {};
}
const biggest = () => live().filter((r) => SHARE[r.slot]).sort((a, b) => (1 - b.score) * (SHARE[b.slot] || 0) - (1 - a.score) * (SHARE[a.slot] || 0))[0];

/* ---------- frame ---------- */
function render() {
  const chip = (name, title, sub) => `<button class="chip" data-pop="${name}" aria-haspopup="dialog" aria-expanded="${pop === name}"><b>${esc(title)}</b><span>${esc(sub)}</span></button>`;
  $('#who').innerHTML = chip('build', build ? store.charName(S.me) : S.me.name || 'No build loaded', !build ? 'Add one here' : S.me.name ? S.me.is : S.chars.length > 1 ? 'Change character' : 'Change build') + (S.guide ? chip('guide', S.guideName, S.variant ? `Change guide, on ${S.variant}` : 'No stages yet') : chip('guide', 'No guide loaded', 'Add one here'));
  $('#tabs').innerHTML = [['gear', 'Gear'], ['plan', 'Buy list']].map(([k, t]) => `<button role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${t}</button>`).join('');
  $('#purse').innerHTML = `<label title="Your divine orbs. Click to change."><input id="balance" type="number" min="0" step="any" data-money="div" value="${esc(S.money.div)}" aria-label="Divine balance"> div</label>${chip('budget', `${fmt(spend())} to spend`, `${fmt(+S.reserve || 0)} held back`)}`;
  const top = $('.slots')?.scrollTop || 0;
  $('#view').innerHTML = S.tab === 'gear' ? gearView() : planView();
  if ($('.slots')) $('.slots').scrollTop = top;
  if (pop && pop !== 'feedback') renderPop(); // that one holds text being typed
  save();
}

const BUILDS = 'https://mobalytics.gg/poe-2/builds';
const buildsLink = `<a href="${BUILDS}" target="_blank">${BUILDS.slice(8)}</a> <button class="link" data-act="copylink">Copy link</button>`;

/* ---------- dropdowns ---------- */
const POPS = {
  build: () => `<h2>${build || S.chars.length > 1 ? 'Characters' : 'Your build'}</h2>
${build || S.chars.length > 1 ? `<div class="picks">${S.chars.map((c) => pickView('char', c.id, c === S.me, store.charName(c), [c.name && c.is, S.guides.find((g) => g.id === c.guide)?.name || 'No guide'].filter(Boolean).join(', '))).join('')}</div>
<div class="row"><label>Name <input id="charname" maxlength="40" value="${esc(S.me.name)}" placeholder="${esc(S.me.is || 'New character')}"></label>${removeView('rmchar', 'Remove it and its listings?')}</div>
<h3>Load a build</h3>` : ''}<p>Paste a Path of Building code. On poe.ninja, open the character and use its Path of Building export.</p>
<textarea id="pob" aria-label="Path of Building code" placeholder="Paste the code here" spellcheck="false"></textarea>
<div class="row">${build ? `<button class="main" data-act="pob">Update this character</button><button data-act="newchar">Add as new character</button>` : '<button class="main" data-act="pob">Load build</button>'}</div>`,

  guide: () => {
    const g = S.guide, names = Object.keys(S.variants), others = g ? S.chars.filter((c) => c !== S.me && c.guide === g.id).length : 0;
    return `<h2>Guides</h2>
${S.guides.length ? `<div class="picks">${S.guides.map((x) => { const n = Object.keys(x.variants).length; return pickView('guide', x.id, x === g, x.name, `${n || 'No'} ${n === 1 ? 'stage' : 'stages'}${n ? '' : ' yet'}`); }).join('')}</div>` : ''}
${g ? `<div class="row"><label>Name <input id="guidename" maxlength="60" value="${esc(g.name)}"></label>${removeView('rmguide', others ? `Remove it from ${others + 1} characters?` : 'Remove it and its listings?')}</div>` : ''}
${names.length ? `<div class="row"><label>Stage <select id="variant">${names.map((v) => `<option ${v === S.variant ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
<span class="dim">${core.targetsFrom(S.variants[S.variant]).length} targets, ${esc(S.league)}</span></div>` : ''}
${g?.url ? `<div class="row"><button data-act="openguide">Open its page</button><button data-act="stage" title="For the guide's own search minimums: open a stage on its page, press Ctrl+A, then Ctrl+C, then press this.">Add copied stage</button></div>` : ''}
<h3>Add a guide</h3><p>Download a guide's build file from Mobalytics. The app finds it in your Downloads folder and adds every stage. You can also drop the file on the app.</p>
<div class="row"><button class="main" data-act="browse">Browse guides</button><button data-act="choose">Choose a file</button><input type="file" id="file" accept=".zip,.build" hidden></div>
<p class="links">Build list: ${buildsLink}</p>
<h3>Or paste a code</h3>
<textarea id="guidecode" aria-label="Guide's Path of Building code" placeholder="Paste a Path of Building code here" spellcheck="false"></textarea>
<div class="row"><button data-act="guide">Add from code</button></div>`;
  },

  budget: () => `<h2>Budget</h2><p>Rates change daily. Check them before a big purchase. Currency with no rate is not counted.</p>
<div class="fields">${['ex', 'chaos'].map((c) => `<label>${CUR[c]} <input id="money-${c}" type="number" min="0" step="any" data-money="${c}" value="${esc(S.money[c])}"></label>
<label>${CUR[c]} per divine <input id="rate-${c}" type="number" min="0" step="any" data-rate="${c}" value="${esc(S.rates[c] || '')}"></label>`).join('')}
<label>Hold back (div) <input type="number" min="0" step="any" id="reserve" value="${esc(S.reserve)}"></label><button data-act="rates" ${syncing ? 'disabled' : ''}>${syncing ? 'Syncing' : 'Sync rates'}</button></div>
${S.synced ? `<p>Rates for ${esc(S.synced.league)} from poe2scout.com, ${esc(new Date(S.synced.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}.</p>` : ''}
<h3>Read it from a screenshot</h3>
${shot ? `<p>Drag a tight box around each stack number. The boxes are remembered for next time.</p>
<div class="row"><label>Box for <select id="boxcur">${Object.keys(CUR).map((c) => `<option value="${c}" ${c === boxCur ? 'selected' : ''}>${CUR[c]}${S.boxes[c] ? ' (set)' : ''}</option>`).join('')}</select></label>
<button class="main" data-act="read" ${Object.keys(S.boxes).length ? '' : 'disabled'}>Read numbers</button><button data-act="noshot">Remove screenshot</button></div>
<div id="found">${foundView()}</div><canvas id="shot"></canvas>`
    : '<div class="drop">Copy your currency tab with Win+Shift+S, then press Ctrl+V</div>'}`,

  feedback: () => `<h2>Give feedback</h2>
${fb.ref ? `<p class="about">About: <b>${esc(refLabel(fb.ref))}</b> <button class="link" data-act="unref">Remove</button></p>` : '<p>Hold Ctrl and right-click anything in the app to point at it.</p>'}
<div class="row"><label>Type <select id="fbkind">${['Problem', 'Idea', 'Other'].map((k) => `<option ${k === fb.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></label></div>
<textarea id="fbtext" aria-label="Your note" placeholder="What happened, or what would you like?">${esc(fb.text)}</textarea>
<div class="row"><button data-act="note">Add note</button></div>
${S.notes.length ? `<div class="notes">${S.notes.map((n) => `<div><div><b>${esc(n.kind)}</b> ${esc(n.text)}${n.where ? `<small>${esc(refLabel(n.where))}</small>` : ''}</div><button class="link" data-note="${esc(n.id)}">Remove</button></div>`).join('')}</div>` : ''}
<div class="row"><button class="main" data-act="export">Export</button></div>
<p>Export adds new notes to build-buyer-feedback.json in Downloads, ready to send on. Nothing is sent for you. It holds your notes, what you pointed at, and which build and guide were open.</p>`,
};
const pickView = (kind, id, on, name, sub) => `<button data-${kind}="${esc(id)}" aria-current="${on}"><b>${esc(name)}</b><span>${esc(sub)}</span></button>`;
/** Removing takes a second press on the same button. */
let armed = '';
const removeView = (act, question) => `<button class="link${armed === act ? ' bad' : ''}" data-act="${act}">${esc(armed === act ? question : 'Remove')}</button>`;
const sure = (act) => { if (armed === act) { armed = ''; return false; } armed = act; renderPop(); $(`[data-act=${act}]`).focus({ preventScroll: true }); return true; };
const fb = { text: '', kind: 'Problem', ref: null };
let syncing = false;
let pop = '';
let popAt = null; // where a right-click opened it; otherwise it hangs from its button

function renderPop() {
  const box = $('#pop'), y = box.scrollTop, typed = $('#pob, #guidecode', box), text = typed?.value;
  box.innerHTML = POPS[pop]();
  if (text && $(`#${typed.id}`)) $(`#${typed.id}`).value = text;
  box.className = `${pop}${pop === 'budget' && shot ? ' wide' : ''}`;
  if (pop === 'budget' && shot) drawShot();
  const a = popAt || (() => { const r = $(`[data-pop=${pop}]`).getBoundingClientRect(); return { x: r.left, y: r.bottom + 6 }; })();
  box.style.maxHeight = `${innerHeight - 60}px`;
  box.style.left = `${Math.max(12, Math.min(a.x, innerWidth - box.offsetWidth - 12))}px`;
  box.style.top = `${Math.max(40, Math.min(a.y, innerHeight - box.offsetHeight - 12))}px`;
  box.scrollTop = y;
}
async function openPop(name, at = null) {
  pop = name; popAt = at; armed = '';
  if (name === 'guide') window.desktop.awaitBuild();
  $('#pop').hidden = false;
  $('#pop').scrollTop = 0;
  renderPop();
  document.querySelectorAll('[data-pop]').forEach((b) => b.setAttribute('aria-expanded', b.dataset.pop === pop));
  $('#pop').setAttribute('aria-label', $('#pop h2').textContent);
  ($('#pop textarea') || $('#pop select, #pop input') || $('#pop')).focus({ preventScroll: true });
  const still = await window.desktop.tradeCover();
  if (still) $('#tradebox').style.backgroundImage = `url(${still})`;
  placeTrade();
}
function closePop() {
  if (!pop) return;
  if ($('#pop').contains(document.activeElement)) document.activeElement.blur(); // commits a half-typed number
  const back = $(`[data-pop=${pop}]`);
  pop = ''; popAt = null;
  $('#pop').hidden = true;
  document.querySelector('.marked')?.classList.remove('marked');
  document.querySelectorAll('[data-pop]').forEach((b) => b.setAttribute('aria-expanded', false));
  if (document.activeElement === document.body) back?.focus({ preventScroll: true });
  placeTrade();
}

/* ---------- feedback ---------- */
function feedbackOn(ref, at) { fb.ref = ref; openPop('feedback', at); }
document.addEventListener('contextmenu', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  if (pop === 'feedback' && e.target.closest('#pop')) return;
  const screen = e.target.closest('#pop') ? `${$('#pop h2').textContent} dropdown` : e.target.closest('#titlebar, header') ? 'Top bar' : e.target.closest('#trade') ? 'Trade pane' : S.tab === 'gear' ? 'Gear' : 'Buy list';
  const ref = { ...describe(e.target, { screen, slot: S.slot }), x: Math.round(e.clientX), y: Math.round(e.clientY), window: `${innerWidth}x${innerHeight}` };
  document.querySelector('.marked')?.classList.remove('marked');
  e.target.classList.add('marked');
  feedbackOn(ref, { x: e.clientX, y: e.clientY });
});
window.desktop.onTradeFeedback(({ x, y, url }) => {
  const b = $('#tradebox').getBoundingClientRect(), at = { x: b.x + x * b.width, y: b.y + y * b.height };
  feedbackOn({ screen: 'Trade pane', slot: S.slot, text: 'Trade site page', page: url, x: Math.round(at.x), y: Math.round(at.y), window: `${innerWidth}x${innerHeight}` }, at);
});
document.addEventListener('input', (e) => { if (e.target.id === 'fbtext') fb.text = e.target.value; });

/* ---------- currency screenshot ---------- */
let boxCur = 'div';
let found = null;
const foundView = () => !found ? '' : `<div class="panel"><h3>Check these before using them</h3><div class="row">${Object.entries(found).map(([c, f]) => `<label>${CUR[c]} <input type="number" min="0" data-found="${c}" value="${esc(f.text)}"></label>${f.text === '' ? '<span class="bad">Not readable. Type it in.</span>' : f.unsure ? '<span class="warn">Unsure</span>' : ''}`).join('')}<button class="main" data-act="usefound">Use as budget</button></div></div>`;

function drawShot(live) {
  const c = $('#shot'); if (!c) return;
  c.width = shot.width; c.height = shot.height;
  const g = c.getContext('2d'); g.drawImage(shot, 0, 0);
  const lw = Math.max(2, shot.width / 500);
  for (const [k, b] of Object.entries({ ...S.boxes, ...(live ? { [boxCur]: live } : {}) })) {
    g.strokeStyle = '#ec8a4b'; g.lineWidth = lw; g.strokeRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height);
    g.font = `600 ${lw * 7}px sans-serif`; g.fillStyle = '#ec8a4b'; g.fillText(CUR[k], b.x * c.width, b.y * c.height - lw * 2);
  }
}
/** Cut out one box and clean it up for reading. */
function crop(b) {
  const w = Math.max(1, Math.round(b.w * shot.width)), h = Math.max(1, Math.round(b.h * shot.height));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(shot, Math.round(b.x * shot.width), Math.round(b.y * shot.height), w, h, 0, 0, w, h);
  const out = core.cleanDigits(g.getImageData(0, 0, w, h).data, w, h);
  c.width = out.width; c.height = out.height;
  const d = g.createImageData(out.width, out.height);
  out.gray.forEach((v, i) => { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; });
  g.putImageData(d, 0, 0);
  return { png: c.toDataURL('image/png'), digits: out.digits };
}

/* ---------- gear ---------- */
// Where the game's inventory screen puts each slot: left, top, width, height in game pixels, on a 646 x 471 board.
const BOARD = [646, 471];
const PLACE = {
  'Weapon 1 Swap': [5, 18, 54, 106], 'Weapon 1 Set 3': [5, 128, 54, 106], 'Weapon 1': [65, 18, 107, 212],
  Helmet: [270, 6, 108, 106], 'Body Armour': [270, 124, 108, 158], Belt: [270, 294, 108, 54],
  Amulet: [399, 111, 56, 56], 'Ring 1': [192, 176, 56, 56], 'Ring 2': [399, 176, 56, 56],
  'Weapon 2': [476, 18, 107, 212], 'Weapon 2 Swap': [589, 18, 54, 106], 'Weapon 2 Set 3': [589, 128, 54, 106],
  Gloves: [140, 241, 108, 106], Boots: [398, 241, 108, 106],
  'Flask 1': [168, 361, 53, 106], 'Flask 2': [428, 361, 53, 106],
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((n) => [`Charm ${n + 1}`, [246 + (n % 3) * 53, 361 + (n > 2 ? 53 : 0), 52, 52]])),
};
const at100 = (p) => `left:${p[0] / BOARD[0] * 100}%;top:${p[1] / BOARD[1] * 100}%;width:${p[2] / BOARD[0] * 100}%;height:${p[3] / BOARD[1] * 100}%`;
/** The item's picture. Without one, the slot and name stand in for it. */
function faceView(slot, item) {
  const src = iconFor(item);
  return src ? `<img src="${esc(src)}" alt="" draggable="false">` : `<span class="where">${esc(item || !/^Charm/.test(slot) ? slot.replace(/^Weapon \d (?=S)/, '') : '')}</span>${item ? `<span class="name ${esc(item.rarity)}">${esc(item.name)}</span>` : ''}`;
}
function slotView(slot, x, current) {
  const p = PLACE[slot], item = x ? x.item : build.slots[slot], name = item?.name || 'Empty';
  const cls = `slot${p && p[2] < 60 ? ' small' : ''}`, style = p ? `style="${at100(p)}"` : '';
  if (!x) return `<div class="${cls} none" title="${esc(`${slot}: ${name}. Not in this stage of the guide.`)}" ${style}>${faceView(slot, item)}</div>`;
  const n = S.cands.filter((c) => c.slot === slot).length, full = x.score >= 0.999, held = kept(x);
  const note = `${slot}: ${name}. ${pct(x.score)} match${held ? ', keeping' : ''}${n ? `, ${n} listed` : ''}`;
  return `<button class="${cls} ${held ? 'held' : 'todo'}" data-slot="${esc(slot)}" aria-current="${current}" aria-label="${esc(note)}" title="${esc(note)}" ${style}>${faceView(slot, item)}
<span class="match">${pct(x.score)}</span>${n ? `<span class="listed">${n}</span>` : ''}<span class="bar ${full ? 'full' : ''}"><i style="width:${pct(x.score)}"></i></span></button>`;
}
function gearView() {
  if (!build || !rows.length) return startView();
  const r = rows.find((x) => x.slot === S.slot) || rows[0], extra = rows.filter((x) => !PLACE[x.slot]).sort((a, b) => a.slot.localeCompare(b.slot, 'en', { numeric: true }));
  return `<div class="gear"><div class="slots"><div class="board">${Object.keys(PLACE).map((slot) => slotView(slot, rows.find((y) => y.slot === slot), slot === r.slot)).join('')}</div>
${extra.length ? `<div class="more">${extra.map((x) => slotView(x.slot, x, x === r)).join('')}</div>` : ''}
<p class="key"><span class="held"></span>Keep <span class="todo"></span>Upgrade <span class="listed">2</span>Listings added</p></div><div class="detail">${detailView(r)}</div></div>`;
}
const wants = (t) => t.name || t.type || `${/^(Gloves|Boots)$/.test(t.group) ? '' : 'a '}${/Flask/.test(t.group) ? 'magic' : 'rare'} ${/^Weapon/.test(t.group) ? (t.group === 'Weapon 1' ? 'weapon' : 'off-hand') : t.group.toLowerCase()}`;
const searchOf = (r) => (search[r.slot] ??= (() => { const stats = r.target.stats.map((s) => ({ ...s, on: s.w !== 0 })); return { stats, loosen: 1, need: startNeed(ticked(stats)) }; })());
const ticked = (stats) => stats.filter((x) => x.on).length;
/** A search starts by allowing one stat to be missing. With one or two stats that would match nearly anything, so those need all. */
const startNeed = (n) => (n > 2 ? n - 1 : n);
/** Tick or untick a stat. The number to match follows, unless the player picked their own. */
function tickStat(s, x, on) {
  const own = s.need !== startNeed(ticked(s.stats));
  x.on = on;
  const n = ticked(s.stats);
  s.need = own ? Math.max(1, Math.min(s.need, n)) : startNeed(n);
}
const LEVELS = [[2, 'High'], [1, 'Normal'], [0.5, 'Low'], [0, 'Ignore']];
/** A stat matters the same in every slot. One that is ignored is left out of searches too. */
function reweigh(ids) {
  rows = core.weigh(rows, S.weights);
  for (const s of Object.values(search)) for (const x of s.stats) if (ids.includes(x.id) && x.on !== (S.weights[x.id] !== 0)) tickStat(s, x, !x.on);
}

const weightView = (x, i) => { const w = S.weights[x.id] ?? 1; return `<select data-weight="${i}" class="${w === 1 ? 'even' : ''}" aria-label="Importance of ${esc(x.label)}">${LEVELS.map(([v, t]) => `<option value="${v}" ${v === w ? 'selected' : ''}>${t}</option>`).join('')}</select>`; };
function detailView(r) {
  const s = searchOf(r), on = s.stats.filter((x) => x.on).length, why = usedIn(r.item).filter((v) => v !== S.variant);
  const cands = S.cands.filter((c) => c.slot === r.slot);
  return `<div class="head">${iconFor(r.item) ? `<img src="${esc(iconFor(r.item))}" alt="">` : ''}<div><h2>${esc(r.slot)}: guide wants ${esc(wants(r.target))}</h2>
<p class="dim">Worn now: <span class="${esc(r.item?.rarity || '')}">${esc(r.item?.name || 'nothing')}</span>${r.mirrored && r.eff ? `, which copies ${esc(r.eff.name)}` : ''}</p>
${why.length && r.score < 1 ? `<p class="ok">This item is the target in ${esc(why.join(' and '))}, so replacing it would be a step back.</p>` : ''}
${r.target.guessed ? '<p class="warn">Slot guessed from the guide\'s order. This unique is not in the item data yet.</p>' : ''}</div>
<label class="row"><input type="checkbox" id="keep" ${kept(r) ? 'checked' : ''}> Keep what I have</label></div>
${r.target.stats.length ? `<div class="scroll"><table><thead><tr><th>Search</th><th>Stat</th>${r.target.name ? '' : '<th>Importance</th>'}<th class="r">Guide minimum</th><th class="r">Worn</th></tr></thead><tbody>${s.stats.map((x, i) => {
    const v = core.valueOf(r.eff, x.id), good = x.min == null ? !!v : v >= x.min;
    return `<tr><td><input type="checkbox" data-on="${i}" ${x.on ? 'checked' : ''} aria-label="Include ${esc(x.label)}"></td><td>${esc(x.label.replace(/#/g, 'X'))}</td>${r.target.name ? '' : `<td>${weightView(x, i)}</td>`}<td class="r">${x.min == null ? 'any' : `<input type="number" step="any" data-min="${i}" value="${x.min}" aria-label="Minimum ${esc(x.label)}">`}</td><td class="r ${good ? 'ok' : 'bad'}">${fmt(v)}</td></tr>`;
  }).join('')}</tbody></table></div>${r.target.name ? '' : `<p class="dim">Importance sets how much a stat counts, for this character in every slot.${Object.keys(S.weights).length ? ' <button class="link" data-act="evenly">Set all to Normal</button>' : ''}</p>`}` : ''}
<div class="panel"><div class="row"><label class="row" title="Off: the search shows matching items at any price"><input type="checkbox" id="limit" ${S.limit ? 'checked' : ''}> Limit price</label>${S.limit ? `<label>Most to pay (div) <input type="number" min="0" step="any" id="cap" value="${capFor(r.slot)}"></label>` : ''}
${r.target.stats.length > 1 ? `<label>Match <select id="need">${Array.from({ length: on }, (_, i) => on - i).map((n) => `<option value="${n}" ${n === Math.min(s.need, on) ? 'selected' : ''}>${n === on ? `all ${on}` : `any ${n} of ${on}`}</option>`).join('')}</select></label>
<label>Minimums at <input type="range" id="loosen" min="0.5" max="1" step="0.05" value="${s.loosen}"><output class="num">${pct(s.loosen)}</output></label>` : ''}</div>
<div class="row"><button class="main" data-act="search" ${held() ? 'disabled' : ''}>${searchLabel()}</button><span class="dim">Too few results? Match fewer stats or lower the minimums.</span></div></div>
<div class="panel"><div><div class="row between"><h3>Compare listings</h3>${realSwitch()}</div><p class="dim">On the trade site, drag over a listing from its name down to its price and press Ctrl+C. Press Ctrl+V here and it is added with its price.</p></div><textarea id="listing" aria-label="Copied item text" placeholder="Paste listings here" spellcheck="false" readonly></textarea></div>
${cands.length ? `${candTable(cands, r)}<p class="dim" id="realnote">${realNote()}</p>` : ''}`;
}
function candTable(cands, r) {
  const list = cands.map((c) => {
    const div = core.toDiv(c.price, S.rates), sc = core.score(c.item, r.target), gain = sc - r.score;
    return { c, div, sc, gain, per: gain > 0 ? gain / Math.max(div, 0.1) : gain, k: core.check(build, { [r.slot]: c.item }) };
  }).sort((a, b) => (b.k.breaks.length === 0) - (a.k.breaks.length === 0) || b.gain - a.gain);
  return `<div class="scroll"><table><thead><tr><th>Listing</th><th class="r">Price</th><th class="r">Guide match</th><th class="r">Gain per div</th><th>Effect if worn alone</th><th></th></tr></thead><tbody>${list.map(({ c, div, sc, gain, per, k }) => `<tr><td class="${esc(c.item.rarity)}">${esc(c.item.name)}</td>
<td class="r"><input type="number" min="0" step="any" data-price="${c.id}" value="${esc(c.price.amount ?? '')}" aria-label="Price"> <select data-cur="${c.id}" aria-label="Currency">${Object.keys(CUR).map((k) => `<option ${k === c.price.currency ? 'selected' : ''}>${k}</option>`).join('')}</select>${Number.isFinite(div) ? '' : `<br><span class="bad">${c.price.amount == null ? 'enter a price' : 'set its rate'}</span>`}</td>
<td class="r ${gain > 0 ? 'ok' : 'bad'}">${pct(sc)}</td><td class="r">${fmt(per * 100)}</td><td>${realOn() ? `<div data-real="${c.id}">${realView(c)}</div>` : ''}${effect(k, realOn())}</td><td><button class="link" data-del="${c.id}">Remove</button></td></tr>`).join('')}</tbody></table></div>`;
}
/** Without `life`, which the engine's own line already has. */
const effect = (k, noLife = false) => {
  const d = Object.entries(k.delta).filter(([n, v]) => v && !(noLife && n === 'Life')).map(([n, v]) => `${v > 0 ? '+' : ''}${v} ${core.RES.includes(n) ? n.toLowerCase() + ' res' : n}`).join(', ');
  return `${k.breaks.length ? `<span class="bad">Would leave ${esc(k.breaks.join(', '))}</span><br>` : ''}${k.warns.length ? `<span class="warn">${esc(k.warns.join(', '))}</span><br>` : ''}<span class="dim">${esc(d || (noLife ? '' : 'No change to resistances, attributes or life'))}</span>`;
};

/** Shown until there is both a build and a guide to compare it with. */
function startView() {
  const step = (name, title, text, done) => `<li class="${done ? 'done' : ''}"><div><h3>${title}</h3><p class="dim">${esc(done || text)}</p></div><button class="${done ? '' : 'main'}" data-pop="${name}">${done ? 'Change' : 'Load'}</button></li>`;
  return `<div class="empty"><h2>Load your build and a guide</h2><ol class="start">${step('build', 'Your build', 'What you wear now, from a Path of Building code.', build && store.charName(S.me))}
${step('guide', 'A guide', S.guide ? `${S.guideName} has no stages yet.` : 'What you are working towards, from a Mobalytics build file or a Path of Building code.', S.variant && S.guideName)}</ol>${S.variant ? '' : `<p class="links">Find a guide: ${buildsLink}</p>`}</div>`;
}

/* ---------- plan ---------- */
const GOALS = { guide: 'Guide match', dps: 'DPS', ehp: 'Effective health' };
/** The set to buy. With a real goal, single listings give the best few sets, and the engine then compares those worn together. */
function choose() {
  const goal = realOn() ? S.goal : 'guide', rows = live(), budget = spend();
  const ask = (set) => (realOn() && set.picks.length ? real.set(set.picks.map((x) => ({ slot: engineSlot(build, x.slot), raw: rawOf(x.c) }))) : null);
  const value = (r) => (r && !r.error && real.base ? change(real.base, r)[goal] : 0);
  // When no set keeps every resistance, the best one that lowers some is better than nothing. It is shown with a warning.
  const bestOf = (o) => { const p = core.plan(build, rows, S.cands, budget, S.rates, o); return p.picks.length ? p : core.plan(build, rows, S.cands, budget, S.rates, { ...o, lax: true }); };
  if (goal === 'guide') { const p = bestOf({}); return { p, goal, r: ask(p) }; }
  const open = new Set(rows.map((r) => r.slot)), waiting = S.cands.filter((c) => open.has(c.slot)).filter((c) => !realOf(c)).length; // asks for all of them at once
  const p = bestOf({ few: 6, gainOf: (c) => Math.log1p(Math.max(0, value(realOf(c)))) });
  if (waiting) return { p: { ...p, ...core.checked(build, { gain: 0, cost: 0, picks: [] }) }, goal, busy: true };
  const tried = p.sets.filter((x) => x.picks.length).map((set) => ({ set, r: ask(set) }));
  const best = tried.filter((t) => t.r && !t.r.error).sort((x, y) => value(y.r) - value(x.r) || x.set.cost - y.set.cost)[0];
  const busy = tried.some((t) => !t.r), use = best && value(best.r) > 0 ? best : busy ? tried[0] : null;
  return { p: { ...p, ...core.checked(build, use ? use.set : { gain: 0, cost: 0, picks: [] }) }, goal, r: use?.r, busy };
}
/** Why a listing is not in the set, in a few words. */
function leftOut(c, goal) {
  const r = rows.find((x) => x.slot === c.slot), div = core.toDiv(c.price, S.rates), got = goal !== 'guide' && realOf(c);
  if (!r) return 'This guide stage does not use the slot';
  if (kept(r)) return 'You chose to keep what you wear in this slot';
  if (!Number.isFinite(div)) return c.price.amount == null ? 'It has no price yet' : `Set the ${CUR[c.price.currency]} rate`;
  if (div > spend()) return `Over budget by ${fmt(div - spend())} div`;
  if (got?.error) return 'DPS and defences could not be calculated';
  if (got && useless(c, got)) return `${real.skill} cannot be used with it`;
  if (got && change(real.base, got)[goal] <= 0) return `${signed(+(change(real.base, got)[goal] * 100).toFixed(1), '%')} ${GOALS[goal] === 'DPS' ? 'DPS' : 'effective health'}`;
  if (goal === 'guide' && core.score(c.item, r.target) <= r.score) return `Guide match ${pct(core.score(c.item, r.target))}, and what you wear has ${pct(r.score)}`;
  const { breaks } = core.check(build, { [c.slot]: c.item });
  return breaks.length ? `Would leave ${breaks.join(', ')}` : 'The set above is better';
}
function planView() {
  if (!build || !rows.length) return startView();
  const { p, goal, r, busy } = choose(), todo = live().filter((x) => !S.cands.some((c) => c.slot === x.slot)).sort((a, b) => (SHARE[b.slot] || 0) * (1 - b.score) - (SHARE[a.slot] || 0) * (1 - a.score));
  const d = r && !r.error && real.base ? change(real.base, r) : null, box = (text, name, v = 0) => `<div><b class="num ${v > 0 ? 'ok' : v < 0 ? 'bad' : ''}">${text}</b><span>${name}</span></div>`;
  const share = (v) => signed(+(v * 100).toFixed(1), '%'), picks = [...p.picks].sort((a, b) => b.gain - a.gain), rowOf = (slot) => rows.find((x) => x.slot === slot);
  const out = busy ? [] : S.cands.filter((c) => !p.picks.some((x) => x.c.id === c.id)), low = p.check.breaks.length > 0;
  const why = goal === 'guide' ? 'The closest match to the guide from your listings' : `The most ${goal === 'dps' ? 'DPS' : 'effective health'} from your listings`;
  return `<div class="plan"><div class="row between">${realSwitch()}${realOn() ? `<label>Choose by <select id="goal">${Object.entries(GOALS).map(([k, t]) => `<option value="${k}" ${k === S.goal ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}</div>
${picks.length ? `<div><h2>${picks.length === 1 ? 'Buy this item' : `Buy these ${picks.length} items`}</h2><p class="dim">${why}, inside the budget${low ? '' : ', with resistances and attributes still met'}.${busy ? ' Still comparing the best sets.' : ''}</p>${low ? `<p class="warn">Nothing here keeps all your resistances. This would leave ${esc(p.check.breaks.join(', '))}, so plan to make that up elsewhere.</p>` : ''}</div>
<div class="sum">${box(`${fmt(p.cost)} div`, 'total cost')}${box(`${fmt(spend() - p.cost)} div`, 'left to spend')}${d ? box(share(d.dps), 'DPS', d.dps) + box(share(d.ehp), 'effective health', d.ehp) + box(signed(d.life), 'life') : box(signed(p.check.delta.Life), 'flat life')}</div>
<div class="scroll"><table><thead><tr><th>Slot</th><th>Buy</th><th class="r">Cost</th><th class="r">Guide match</th></tr></thead><tbody>${picks.map((x) => `<tr><td><button class="link" data-slot="${esc(x.slot)}">${esc(x.slot)}</button></td><td class="${esc(x.c.item.rarity)}">${esc(x.c.item.name)}</td><td class="r">${fmt(x.div)} div</td><td class="r">${pct(rowOf(x.slot).score)} to <b>${pct(core.score(x.c.item, rowOf(x.slot).target))}</b></td></tr>`).join('')}</tbody></table></div>
<p>${effect({ ...p.check, breaks: [] }, !!d)}</p>${p.complete ? '' : '<p class="warn">There were too many combinations to try them all, so a better set may exist. Remove weak listings.</p>'}`
    : busy ? '<div class="empty"><h2>Calculating</h2><p>Working out what each listing changes.</p></div>'
    : `<div class="empty"><h2>${S.cands.length ? 'Nothing worth buying yet' : 'No listings yet'}</h2><p>${S.cands.length ? 'The reason for each listing is below.' : 'Search a slot, then paste a few listings back in.'}</p></div>`}
${S.cands.length && realNote() ? `<p class="dim">${realNote()}</p>` : ''}
${out.length ? `<div><h2>Left out</h2><div class="scroll"><table><thead><tr><th>Slot</th><th>Listing</th><th>Why</th></tr></thead><tbody>${out.map((c) => `<tr><td><button class="link" data-slot="${esc(c.slot)}">${esc(c.slot)}</button></td><td class="${esc(c.item.rarity)}">${esc(c.item.name)}</td><td>${esc(leftOut(c, goal))}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
${todo.length ? `<div><h2>Slots with no listings</h2><div class="scroll"><table><thead><tr><th>Slot</th><th>Guide wants</th><th class="r">Match now</th><th class="r">Share of budget</th></tr></thead><tbody>${todo.map((x) => `<tr><td><button class="link" data-slot="${esc(x.slot)}">${esc(x.slot)}</button></td><td>${esc(wants(x.target))}</td><td class="r">${pct(x.score)}</td><td class="r">${capFor(x.slot)} div</td></tr>`).join('')}</tbody></table></div></div>` : ''}
<p class="dim">Match counts how many guide stats an item meets, by the importance you set. ${realOn() ? 'DPS and defences are worked out by Path of Building\'s engine, with the skill and settings saved in your build code.' : 'It does not calculate damage. Percentage bonuses, runes you would add and set effects are not simulated.'} Not affiliated with or endorsed by Grinding Gear Games.</p></div>`;
}

/* ---------- trade pane ---------- */
// The page itself is drawn by the main process on top of #tradebox, so its position is sent over whenever it moves.
const setSplit = (v) => { S.split = Math.min(0.7, Math.max(0.25, v)); document.documentElement.style.setProperty('--split', S.split * 100 + 'vw'); };
let dragging = false; // hidden while dragging, so it cannot swallow the pointer
const placeTrade = () => {
  const { x, y, width, height } = $('#tradebox').getBoundingClientRect();
  const p = pop && $('#pop').getBoundingClientRect();
  const under = p && p.right > x && p.bottom > y;
  if (!under) $('#tradebox').style.backgroundImage = '';
  window.desktop.tradeBounds(dragging || under ? null : { x, y, width, height });
};
new ResizeObserver(placeTrade).observe($('#tradebox'));
addEventListener('resize', placeTrade);
const tradeView = () => {
  $('[data-trade=view]').textContent = S.fullPage ? 'Results only' : 'Full page';
  window.desktop.tradeDo(S.fullPage ? 'full' : 'results');
};
// The site refuses every search for a while after too many. Holding back until it is ready avoids a longer wait.
let holdUntil = 0, holdT, refusedNow = false;
const held = () => Math.max(0, Math.ceil((holdUntil - Date.now()) / 1000));
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const searchLabel = () => (held() ? `Ready in ${clock(held())}` : 'Search trade site');
function tick() {
  clearTimeout(holdT);
  const b = $('[data-act=search]'), left = held();
  if (b) { b.disabled = left > 0; b.textContent = searchLabel(); }
  $('#limit').hidden = !left;
  $('#limit').textContent = left ? `${refusedNow ? 'The trade site is refusing searches because there were too many.' : 'Close to the trade site\'s search limit.'} Ready in ${clock(left)}.` : '';
  if (left) holdT = setTimeout(tick, 1000); else refusedNow = false;
}
window.desktop.onTradeLimit(({ wait, refused, status }) => {
  if (!wait) return toast(status === 401 || status === 403 ? 'The trade site wants you to sign in.' : `The trade site did not accept that search (${status}).`);
  if (refused) refusedNow = true;
  holdUntil = Math.max(holdUntil, Date.now() + wait * 1000);
  tick();
});
async function openTrade(url) {
  tradeView();
  document.querySelectorAll('#tradebar button').forEach((b) => (b.disabled = false));
  $('#tradehost').textContent = 'Loading';
  await window.desktop.tradeOpen(url);
  placeTrade();
  $('#listing')?.closest('.panel').scrollIntoView({ block: 'nearest' });
}
document.querySelectorAll('#tradebar button').forEach((b) => (b.disabled = true)); // until the first search
$('#tradehost').textContent = 'No search yet';
$('[data-trade=view]').textContent = S.fullPage ? 'Results only' : 'Full page';
window.desktop.onTradeState((s) => {
  $('#tradehost').textContent = s.loading ? `Loading ${s.host}` : s.host;
  $('#tradehost').title = s.title;
  $('[data-trade=back]').disabled = !s.back; $('[data-trade=forward]').disabled = !s.forward;
});
$('#split').addEventListener('pointerdown', (e) => { e.target.setPointerCapture(e.pointerId); dragging = true; placeTrade(); });
$('#split').addEventListener('pointermove', (e) => { if (dragging) setSplit(e.clientX / innerWidth); });
$('#split').addEventListener('lostpointercapture', () => { dragging = false; placeTrade(); save(); });
$('#split').addEventListener('keydown', (e) => { const step = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key]; if (step) { setSplit(S.split + step); save(); } });
setSplit(S.split);

/* ---------- actions ---------- */
const row = () => rows.find((r) => r.slot === S.slot) || rows[0];
/** Read a pasted code first, so a bad one changes nothing. */
async function loadBuild(asNew) {
  const code = $('#pob').value.trim();
  if (!code) return toast('Paste a Path of Building code first.');
  if (store.guideUrl(code)) return toast('That is a guide link. Click the guide in the top bar and paste it there.');
  try { core.parseBuild(await core.decodePob(code)); } catch (e) { return toast(e.message); }
  if (asNew) store.addChar(S); else store.clearTicks(S);
  S.pob = code; S.tab = 'gear';
  $('#pob').value = '';
  closePop(); await load(); render();
  toast(asNew ? 'Character added' : 'Build loaded');
}
/** What a copied guide page says about itself: its title, and the stage tab that was open. */
function aboutPage(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), text = (q) => doc.querySelector(q)?.textContent.replace(/\s+/g, ' ').trim() || '';
  return { name: core.guideTitle(text('h1')), stage: text('[role="tab"][aria-selected="true"]').slice(0, 60) };
}
/** Read one stage from a copied guide page. Its address, when the clipboard has it, says which guide it belongs to. */
async function addPage(html, url) {
  const links = await core.decodeTradeLinks(html);
  if (!links.length) return toast(/\/trade2?\/search\/poe2\//.test(html) ? 'Those trade links are damaged. Copy the guide page again.' : 'No guide stage is copied. On the guide\'s page, press Ctrl+A, then Ctrl+C, then try again.');
  const { name, stage } = aboutPage(html);
  const added = store.addStage(S, links.map((l) => l.query), { title: name, stage, url: store.guideUrl(url), league: links[0].league });
  await load(); render();
  toast(`${added}: ${links.length} targets read from the guide`);
}

/** A build file from a guide page: one stage as .build, or all of them in a .zip. */
async function addFile(name, bytes, quiet = false) {
  let g = null;
  try {
    const files = /\.zip$/i.test(name) ? (await unzip(bytes)).filter((f) => /\.build$/i.test(f.name)) : [{ name, text: async () => new TextDecoder().decode(bytes) }];
    g = core.guideFromFiles(await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() }))), name);
  } catch { /* not a guide */ }
  if (!g) return quiet || toast('No guide found in that file. Download the build file from the guide\'s page.');
  g.url = store.guideUrl(g.url);
  const have = quiet && S.guides.find((x) => x.url === g.url && JSON.stringify(x.variants) === JSON.stringify(g.variants));
  if (have) return have === S.guide || toast(`You already have this guide, as ${have.name}.`);
  store.addWhole(S, g);
  await load(); render();
  const n = Object.keys(g.variants).length;
  toast(n === 1 ? 'Guide added with one stage' : `Guide added with ${n} stages. Pick one from the list.`);
  if (n > 1 && pop !== 'guide') openPop('guide');
}
window.desktop.onBuildFile((f) => addFile(f.name, f.bytes, true));
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', async (e) => {
  const f = e.dataTransfer.files[0];
  if (!f) return;
  e.preventDefault();
  addFile(f.name, new Uint8Array(await f.arrayBuffer()));
});

const acts = {
  pob: () => loadBuild(false),
  newchar: () => loadBuild(true),
  async rmchar() {
    if (sure('rmchar')) return;
    store.removeChar(S); closePop(); await load(); render(); toast('Character removed');
  },
  async guide() {
    const text = $('#guidecode').value.trim(), url = store.guideUrl(text);
    if (!text) return toast('Paste a code first.');
    if (/H4sI/.test(text)) return addPage(text, '');
    if (url) {
      store.addGuideUrl(S, url);
      $('#guidecode').value = '';
      await load(); render();
      return toast(S.variant ? 'You already have this guide.' : 'Now download the build file from that page. The app adds it from Downloads.');
    }
    let g;
    try { g = core.guideFromPob(await core.decodePob(text)); } catch (e) { return toast(e.message); }
    const isNew = store.addGuide(S, g), n = Object.keys(g.variants).length;
    $('#guidecode').value = '';
    await load(); render();
    toast(!isNew ? `You already have this guide, as ${S.guideName}.` : n === 1 ? 'Guide added. That code holds one gear set, so there is one stage.' : `Guide added with ${n} stages. Pick one from the list.`);
  },
  openguide() { window.open(S.guide.url); },
  browse() { window.open(BUILDS); },
  copylink: () => navigator.clipboard.writeText(BUILDS).then(() => toast('Link copied'), () => toast('The link could not be copied.')),
  choose() { $('#file').click(); },
  async stage() {
    const c = await window.desktop.copied().catch(() => null);
    return c ? addPage(`${c.html}\n${c.text}`, c.url) : toast('The clipboard could not be read. Press Ctrl+V here instead.');
  },
  async rmguide() {
    if (sure('rmguide')) return;
    store.removeGuide(S); await load(); render(); toast('Guide removed');
  },
  async search() {
    if (held()) return;
    const r = row(), s = searchOf(r);
    await openTrade(await core.tradeUrl(core.buildSearch(r.target, { stats: s.stats, loosen: s.loosen, need: s.need, cap: S.limit ? capFor(r.slot) : null }), S.league));
  },
  async rates() {
    if (syncing) return;
    syncing = true; renderPop();
    const league = S.league, all = await window.desktop.rates().catch(() => null), got = core.readRates(all, league);
    syncing = false;
    if (got) {
      S.rates.ex = got.ex;
      if (got.chaos) S.rates.chaos = got.chaos;
      S.synced = { at: Date.now(), league };
    }
    save(); render();
    if (pop === 'budget') $('[data-act=rates]').focus({ preventScroll: true });
    toast(!all ? 'Could not reach poe2scout.com. Your rates are unchanged.' : !got ? `poe2scout.com has no rates for ${league}. Your rates are unchanged.` : got.chaos ? 'Rates updated' : 'Exalted rate updated. There is no chaos rate for this league yet.');
  },
  unref() { fb.ref = null; document.querySelector('.marked')?.classList.remove('marked'); renderPop(); },
  async note() {
    const version = await window.desktop.version(); // before the check, so a double press cannot add a blank note
    if (!fb.text.trim()) return toast('Write a note first.');
    S.notes.push({ id: crypto.randomUUID().slice(0, 8), version, at: new Date().toISOString(), kind: fb.kind, text: fb.text.trim(), ...(fb.ref ? { where: fb.ref } : {}), using: { build: build ? labelOf(build) : '', guide: S.guideName, stage: S.variant, league: S.league } });
    fb.text = ''; fb.ref = null;
    save(); renderPop(); $('#fbtext').focus();
  },
  async export() {
    if (fb.text.trim()) await acts.note();
    if (!S.notes.length && !S.removed.length) return toast('Write a note first.');
    let text;
    try { text = appendNotes(await window.desktop.feedbackRead(), S.notes, S.removed); } catch { return toast('build-buyer-feedback.json in Downloads could not be read. Move or rename it, then export again.'); }
    try { await window.desktop.feedbackWrite(text); } catch { return toast('The file could not be saved. Close it if it is open, then export again.'); }
    toast('Saved to build-buyer-feedback.json in Downloads');
  },
  retry() { real.open(buildXml); render(); },
  evenly() { const ids = Object.keys(S.weights); S.weights = {}; reweigh(ids); render(); toast('Every stat counts the same again'); },
  noshot() { shot = null; found = null; render(); },
  async read() {
    found = {};
    try { for (const c of Object.keys(S.boxes)) { const { png, digits } = crop(S.boxes[c]), r = await window.desktop.readNumber(png); found[c] = { ...r, unsure: r.confidence < 75 || r.text.length !== digits }; } } catch { found = null; toast('Reading failed. Type the amounts in the budget boxes instead.'); }
    render();
  },
  usefound() { document.querySelectorAll('[data-found]').forEach((i) => { if (i.value !== '') S.money[i.dataset.found] = +i.value; }); found = null; render(); toast('Budget updated'); },
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.act !== armed) armed = '';
  if (d.trade) { if (d.trade === 'view') { S.fullPage = !S.fullPage; tradeView(); save(); } else window.desktop.tradeDo(d.trade); return; }
  if (d.pop) { if (pop === d.pop) closePop(); else openPop(d.pop); return; }
  if (d.note) { S.notes = S.notes.filter((n) => n.id !== d.note); S.removed.push(d.note); save(); renderPop(); return; }
  if (d.tab) { S.tab = d.tab; render(); $('main').scrollTop = 0; }
  else if (d.slot) { S.slot = d.slot; S.tab = 'gear'; render(); $('.detail').scrollTop = 0; }
  else if (d.del) { S.cands = S.cands.filter((c) => c.id !== +d.del); render(); }
  else if (d.guide) { S.me.guide = d.guide; await load(); render(); }
  else if (d.char) { S.char = d.char; closePop(); await load(); render(); }
  else if (d.act) await acts[d.act]();
});
document.addEventListener('change', async (e) => {
  const t = e.target, d = t.dataset;
  if (t.id === 'file') { const f = t.files[0]; if (f) addFile(f.name, new Uint8Array(await f.arrayBuffer())); return; }
  if (t.id === 'fbkind') { fb.kind = t.value; return; }
  const n = Math.max(0, +t.value || 0);
  if (t.id === 'variant') { S.variant = t.value; await load(); }
  else if (t.id === 'charname') S.me.name = t.value.trim();
  else if (t.id === 'guidename') { S.guide.name = store.uniqueGuideName(S, t.value, S.guide); S.guide.auto = false; }
  else if (d.money) S.money[d.money] = n;
  else if (d.rate) { S.rates[d.rate] = n; S.synced = null; }
  else if (t.id === 'reserve') S.reserve = n;
  else if (t.id === 'engine') { S.engine = t.checked; if (!S.engine) window.desktop.engineStop(); real.open(buildXml); }
  else if (t.id === 'goal') S.goal = t.value;
  else if (t.id === 'keep') S.keep[row().slot] = t.checked;
  else if (t.id === 'limit') S.limit = t.checked;
  else if (t.id === 'cap') S.caps[row().slot] = n;
  else if (d.price) S.cands.find((c) => c.id === +d.price).price.amount = t.value === '' ? null : n;
  else if (d.cur) S.cands.find((c) => c.id === +d.cur).price.currency = t.value;
  else if (d.on) { const s = searchOf(row()); tickStat(s, s.stats[d.on], t.checked); }
  else if (d.weight) { const { id } = row().target.stats[d.weight]; store.setWeight(S, id, +t.value); reweigh([id]); }
  else if (d.min) searchOf(row()).stats[d.min].min = +t.value || 0;
  else if (t.id === 'need') searchOf(row()).need = +t.value;
  else if (t.id === 'loosen') searchOf(row()).loosen = +t.value;
  else if (t.id === 'boxcur') { boxCur = t.value; return; }
  else return;
  await settled();
  const y = $('.detail')?.scrollTop, my = $('main').scrollTop, at = keyOf(document.activeElement);
  render();
  if ($('.detail') && y != null) $('.detail').scrollTop = y;
  $('main').scrollTop = my;
  if (at) $(at)?.focus({ preventScroll: true });
});
// A number commits as the next control is pressed or tabbed to. Redrawing straight away would swallow that press.
let pressing = false;
document.addEventListener('pointerdown', (e) => {
  pressing = true;
  if (pop && !e.target.closest('#pop, [data-pop]')) closePop();
}, true);
addEventListener('pointerup', () => { pressing = false; }, true);
addEventListener('pointercancel', () => { pressing = false; }, true);
const settled = async () => {
  if (pressing) await new Promise((r) => { addEventListener('pointerup', r, { once: true }); addEventListener('pointercancel', r, { once: true }); });
  await new Promise((r) => setTimeout(r));
};
const keyOf = (el) => (el?.id ? `#${el.id}` : Object.entries(el?.dataset || {}).slice(0, 1).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`)[0]);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) closePop(); });
addEventListener('resize', () => { if (pop) renderPop(); });

/** Which lines of a copied listing are runes, implicits and so on. The page marks them, and only the rich text keeps that. */
function kindsIn(html) {
  const out = new Map();
  for (const e of new DOMParser().parseFromString(html, 'text/html').querySelectorAll('[class*="Mod"]')) {
    const kind = e.className.match(/\b(rune|enchant|implicit|fractured|crafted|desecrated|explicit)Mod\b/)?.[1];
    if (kind) for (const x of [e, ...e.querySelectorAll('span')]) out.set(x.textContent.replace(/\s+/g, ' ').trim(), kind);
  }
  return out;
}
/** Add pasted listings, each to the slot it belongs in. `say` is false when the paste may not have been meant as a listing. */
function addListings(text, kinds, say) {
  const page = core.fromPage(text, kinds);
  const items = (page.length ? page : core.splitListings(text)).map((raw) => ({ ...core.parseCopiedItem(raw), raw })).filter((i) => i.mods.length || i.rarity === 'UNIQUE');
  if (!items.length || !/^(Item Class|Rarity):/m.test(items[0].raw)) { if (say) toast('No listing found. Copy from the item name down to its price.'); return; }
  if (!build || !rows.length) return toast('Load your build and a guide first.');
  const open = row().slot, added = [];
  let id = Math.max(0, ...S.cands.map((c) => c.id));
  for (const { raw, ...item } of items) {
    const slot = core.slotFor(item, open, rows.map((r) => r.slot));
    if (S.cands.some((c) => c.slot === slot && c.raw === raw)) continue;
    added.push({ id: ++id, slot, item, raw, price: item.price || { amount: null, currency: 'div' } });
  }
  if (!added.length) return toast('That listing is already here.');
  S.cands.push(...added);
  if (S.tab === 'gear' && !added.some((c) => c.slot === open)) S.slot = added[0].slot;
  render();
  const [c] = added, bare = added.find((x) => x.price.amount == null);
  if (bare) $(`[data-price="${bare.id}"]`)?.focus(); else $('#listing')?.focus({ preventScroll: true });
  toast(bare ? 'Added. Enter its price.' : added.length > 1 ? `${added.length} listings added` : `${c.item.name} added to ${c.slot} for ${fmt(c.price.amount)} ${c.price.currency}`);
}
document.addEventListener('paste', async (e) => {
  const img = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
  const typing = /^(TEXTAREA|INPUT)$/.test(e.target.tagName);
  const html = e.clipboardData.getData('text/html') + '\n' + e.clipboardData.getData('text/plain');
  if (img && !/trade/.test(html)) { e.preventDefault(); shot = await createImageBitmap(img.getAsFile()); found = null; if (pop === 'budget') renderPop(); else openPop('budget'); return; }
  // A copied page keeps its links only in the rich text, which a text box would drop.
  if (pop === 'guide' && (!typing || e.target.id === 'guidecode')) {
    if (/\/trade2?\/search\/poe2\/[^/\s"'<>]+\/H4sI/.test(html)) {
      e.preventDefault();
      return addPage(html, (await window.desktop.copied().catch(() => null))?.url);
    }
  }
  if (!pop && (!typing || e.target.id === 'listing')) { e.preventDefault(); return addListings(e.clipboardData.getData('text/plain'), kindsIn(e.clipboardData.getData('text/html')), typing); }
  if (typing || (pop !== 'guide' && pop !== 'build')) return;
  e.preventDefault();
  const box = $(pop === 'guide' ? '#guidecode' : '#pob');
  box.value = e.clipboardData.getData('text/plain'); box.focus();
});
let drag = null;
const at = (e) => { const b = $('#shot').getBoundingClientRect(), f = (v) => Math.min(1, Math.max(0, v)); return { x: f((e.clientX - b.left) / b.width), y: f((e.clientY - b.top) / b.height) }; };
const rect = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
document.addEventListener('pointerdown', (e) => { if (e.target.id === 'shot') { drag = at(e); e.preventDefault(); } });
document.addEventListener('pointermove', (e) => { if (drag) drawShot(rect(drag, at(e))); });
document.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const r = rect(drag, at(e)); drag = null;
  if (r.w * shot.width < 4 || r.h * shot.height < 4) return drawShot();
  S.boxes[boxCur] = r; boxCur = Object.keys(CUR).find((c) => !S.boxes[c]) || boxCur;
  save(); renderPop();
});

for (const c of S.chars) for (const s of Object.values(c.spots)) if (Array.isArray(s.cands)) s.cands = s.cands.map(core.reread);
await load();
render();
