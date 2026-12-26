// The trade pane: one browser view beside the app. It is a plain page for the player to use, and the app never reads it.
// It only notes whether the site accepted a search, and how close its search limit is.
const { app, WebContentsView, ipcMain, safeStorage, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { waitFor } = require('./limits.cjs');

const SITES = new Set(['pathofexile2.com', 'www.pathofexile2.com', 'pathofexile.com', 'www.pathofexile.com']);
// Hides everything on a trade page except the results. If the page is ever rebuilt, nothing matches and it shows in full.
const only = (box) => `:has(${box}) > :not(:has(${box}), ${box}, script, style, [class*=toast], [id*=toast], [class*=modal])`;
const RESULTS_ONLY = `
.account-bar, .poe2-nav { display: none !important }
body:has(.results) ${only('.results')}, body:not(:has(.results)) ${only('.resultset')} { display: none !important }
:has(.results, .resultset) { margin-top: 0 !important; padding-top: 0 !important; min-height: 0 !important }
`;
const SCROLLBARS = `
* { scrollbar-width: auto !important; scrollbar-color: auto !important }
::-webkit-scrollbar { width: 8px !important; height: 0 !important; background: #0b0a09 !important }
::-webkit-scrollbar-thumb { background: #4a3d28 !important; border-radius: 4px !important }
::-webkit-scrollbar-thumb:hover { background: #7a6540 !important }
::-webkit-scrollbar-button { display: none !important }
`;
const FIT = 1100; // the narrowest page width at which two columns of results do not overlap
const parse = (url) => { try { return new URL(url); } catch { return null; } };
const isListings = (url) => isTrade(url) && parse(url).pathname.startsWith('/trade');
const isTrade = (url) => { const u = parse(url); return u?.protocol === 'https:' && SITES.has(u.hostname); };

/**
 * The site's sign-in cookie only lasts until the browser closes, so it is kept between runs here.
 * It is encrypted for this Windows account and only ever goes back to the site it came from.
 */
function keepSignIn(ses) {
  const file = path.join(app.getPath('userData'), 'trade-session');
  const ours = (c) => c.session && /(^|\.)pathofexile2?\.com$/.test(c.domain);
  let timer;
  const save = async () => {
    clearTimeout(timer);
    if (!safeStorage.isEncryptionAvailable()) return;
    const cookies = (await ses.cookies.get({})).filter(ours);
    fs.writeFileSync(file, safeStorage.encryptString(JSON.stringify(cookies)));
  };
  const restore = async () => {
    try {
      for (const c of JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))) {
        const { name, value, domain, hostOnly, path: at, secure, httpOnly, sameSite } = c;
        await ses.cookies.set({ url: `https://${domain.replace(/^\./, '')}${at}`, name, value, path: at, secure, httpOnly, sameSite, ...(hostOnly ? {} : { domain }) });
      }
    } catch { /* first run, or saved by another account: sign in again */ }
    ses.cookies.on('changed', (_e, c) => { if (ours(c)) { clearTimeout(timer); timer = setTimeout(() => save().catch(() => {}), 500); } });
  };
  return restore();
}

exports.attach = (win, openExternal) => {
  const ses = session.fromPartition('persist:trade'); // keeps the sign-in between runs
  // The site's copy button needs the clipboard. Nothing else is granted.
  const allow = (permission, url) => permission === 'clipboard-sanitized-write' && isTrade(url);
  ses.setPermissionRequestHandler((_wc, permission, done, d) => done(allow(permission, d.requestingUrl)));
  ses.setPermissionCheckHandler((_wc, permission, origin) => allow(permission, origin));

  ses.webRequest.onCompleted({ urls: ['https://*.pathofexile2.com/*', 'https://*.pathofexile.com/*'] }, (d) => {
    if (win.isDestroyed()) return;
    const at = parse(d.url)?.pathname || '', { wait, refused } = waitFor(d.statusCode, d.responseHeaders);
    if (refused || (wait && /\/search\b/.test(at))) win.webContents.send('trade-limit', { wait, refused });
    else if (d.statusCode >= 400 && d.resourceType === 'xhr' && /trade/.test(at)) win.webContents.send('trade-limit', { wait: 0, status: d.statusCode });
  });

  const ready = keepSignIn(ses);
  let view = null;
  let search = '';
  let last = '';
  let compact = true;
  let style = null;
  let zoom = 1; // the player's own choice, on top of fitting the pane
  const fit = () => {
    const wc = view?.webContents;
    if (wc) wc.setZoomFactor(Math.max(0.3, zoom * (isListings(wc.getURL()) ? Math.min(1, view.getBounds().width / FIT) : 1)));
  };
  const restyle = async () => {
    const wc = view?.webContents;
    if (!wc) return;
    const on = compact && isListings(wc.getURL());
    const old = style; style = null;
    if (old) await old.then((key) => wc.removeInsertedCSS(key)).catch(() => {});
    if (on) style = wc.insertCSS(RESULTS_ONLY, { cssOrigin: 'user' });
  };
  const send = () => {
    if (!view || win.isDestroyed()) return;
    const wc = view.webContents, h = wc.navigationHistory;
    win.webContents.send('trade-state', { host: parse(wc.getURL())?.host || '', title: wc.getTitle(), loading: wc.isLoading(), back: h.canGoBack(), forward: h.canGoForward() });
  };
  const create = () => {
    view = new WebContentsView({ webPreferences: { session: ses, preload: path.join(__dirname, 'trade-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
    view.setBackgroundColor('#080706');
    style = null;
    view.setVisible(false); // until the app says where it goes
    const wc = view.webContents;
    for (const e of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'page-title-updated']) wc.on(e, send);
    wc.on('did-navigate', fit);
    wc.on('dom-ready', () => { style = null; restyle(); fit(); if (isTrade(wc.getURL())) wc.insertCSS(SCROLLBARS, { cssOrigin: 'user' }); });
    // Sign-in providers live on other sites, so any https page may load here. The toolbar shows whose page it is.
    wc.on('will-navigate', (e) => { if (parse(e.url)?.protocol !== 'https:') e.preventDefault(); });
    wc.setWindowOpenHandler(({ url }) => { if (isTrade(url)) wc.loadURL(url).catch(() => {}); else openExternal(url); return { action: 'deny' }; });
    win.contentView.addChildView(view);
  };

  ipcMain.handle('trade-open', async (_e, url) => {
    if (!isTrade(url)) throw new Error('Not a trade link');
    search = url;
    await ready;
    if (!view) create();
    if (view.webContents.isLoading() && url === last) return; // a double press is one search
    last = url;
    view.webContents.loadURL(url).catch(() => {}); // a newer search cancels the older one
  });
  ipcMain.on('trade-bounds', (_e, b) => {
    if (!view) return;
    const ok = b && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k])) && b.width > 0 && b.height > 0;
    if (ok) { const z = win.webContents.getZoomFactor(); view.setBounds({ x: Math.round(b.x * z), y: Math.round(b.y * z), width: Math.round(b.width * z), height: Math.round(b.height * z) }); fit(); }
    view.setVisible(!!ok);
  });
  // The page always draws above the app, so a dropdown needs it out of the way. A still picture stands in for it.
  ipcMain.handle('trade-cover', async () => {
    if (!view?.getVisible()) return '';
    const still = await Promise.race([view.webContents.capturePage().then((i) => i.toDataURL(), () => ''), new Promise((r) => setTimeout(r, 400, ''))]);
    return still;
  });
  // Ctrl + right-click starts a feedback note, here as in the rest of the app. Only the page address goes with it.
  ipcMain.on('trade-click', (e, at) => {
    if (e.sender !== view?.webContents || !Number.isFinite(at?.x) || !Number.isFinite(at?.y)) return;
    win.webContents.send('trade-feedback', { ...at, url: view.webContents.getURL() });
  });
  ipcMain.on('trade-do', (_e, what) => {
    if (what === 'results' || what === 'full') { compact = what === 'results'; return restyle(); }
    const wc = view?.webContents;
    if (!wc) return;
    if (what === 'back') wc.navigationHistory.goBack();
    else if (what === 'forward') wc.navigationHistory.goForward();
    else if (what === 'reload') wc.reload();
    else if (what === 'smaller') { zoom = Math.max(0.5, zoom - 0.1); fit(); }
    else if (what === 'larger') { zoom = Math.min(2, zoom + 0.1); fit(); }
    else if (what === 'external') shell.openExternal(isListings(wc.getURL()) ? wc.getURL() : search);
  });
  win.on('close', () => { ses.flushStorageData(); ses.cookies.flushStore().catch(() => {}); });
};
