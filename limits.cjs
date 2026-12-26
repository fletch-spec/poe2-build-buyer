// The trade site allows only so many searches in a given time, then refuses all of them for a while.
// It says how close that is in the headers of its own answers: "most:seconds:penalty" for each rule, and the same with the count so far.

const parts = (v) => String(v || '').split(',').map((x) => x.split(':').map(Number)).filter((x) => x.length === 3 && x.every(Number.isFinite));

/** Seconds to wait before the next search, and whether searches are refused already. */
exports.waitFor = (status, headers) => {
  const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), [v].flat().join(',')]));
  let wait = 0, refused = status === 429;
  if (refused) wait = Number(h['retry-after']) || 0;
  for (const rule of (h['x-rate-limit-rules'] || '').toLowerCase().split(',').map((r) => r.trim()).filter(Boolean)) {
    const most = parts(h[`x-rate-limit-${rule}`]), now = parts(h[`x-rate-limit-${rule}-state`]);
    now.forEach(([count, seconds, left], i) => {
      if (left > 0) { refused = true; wait = Math.max(wait, left); }
      // One short of the limit is where to stop: opening a search may count more than once.
      else if (most[i] && count >= Math.max(1, most[i][0] - 1)) wait = Math.max(wait, seconds);
    });
  }
  if (refused && !wait) wait = 60;
  return { wait, refused };
};
