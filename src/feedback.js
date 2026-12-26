// Notes for the person who made the app. Nothing here is sent anywhere: the player saves a file and passes it on.

const short = (s, n = 80) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/** A CSS path to the element, starting from the nearest id. */
function pathTo(el) {
  const out = [];
  for (let e = el; e && e.nodeType === 1 && e.tagName !== 'BODY'; e = e.parentElement) {
    if (e.id) { out.unshift('#' + e.id); break; }
    const same = [...(e.parentElement?.children || [])].filter((x) => x.tagName === e.tagName);
    out.unshift(e.tagName.toLowerCase() + (e.classList[0] ? '.' + e.classList[0] : '') + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ''));
  }
  return out.join(' > ');
}

/** Say what was clicked, in words and precisely enough to find it in the code. */
export function describe(el, { screen, slot }) {
  const hit = el.closest('button, label') || el.closest('input, select, textarea, td, th, h2, h3, p, img') || el;
  const area = el.closest('.panel, #pop, .detail, .plan > div')?.querySelector('h2, h3')?.textContent;
  const text = hit.getAttribute('aria-label') || hit.placeholder || hit.innerText || hit.alt || hit.tagName.toLowerCase();
  return { screen, slot: el.closest('[data-slot]')?.dataset.slot || (el.closest('.detail') ? slot : undefined), area: short(area) || undefined, text: short(text), path: pathTo(el) };
}
export const refLabel = (r) => [...new Set([r.screen, r.slot, r.area, r.text].filter(Boolean))].join(' › ');

export const feedbackFile = ({ version, from, notes, now = new Date() }) => ({
  app: 'Build Buyer', format: 1, version, from: from.trim(), savedAt: now.toISOString(), notes,
});
/** Local date, so the name matches the player's day. */
export const feedbackName = (from, now = new Date()) => {
  const who = from.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  return `build-buyer-feedback-${who ? who + '-' : ''}${day}.json`;
};
