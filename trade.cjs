// The trade pane: one browser view beside the app. It is a plain page for the player to use, and the app never reads it.
const { app, WebContentsView, ipcMain, safeStorage, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const SITES = new Set(['pathofexile2.com', 'www.pathofexile2.com', 'pathofexile.com', 'www.pathofexile.com']);
const parse = (url) => { try { return new URL(url); } catch { return null; } };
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

  const ready = keepSignIn(ses);
  let view = null;
  let search = '';
  const send = () => {
    if (!view || win.isDestroyed()) return;
    const wc = view.webContents, h = wc.navigationHistory;
    win.webContents.send('trade-state', { host: parse(wc.getURL())?.host || '', title: wc.getTitle(), loading: wc.isLoading(), back: h.canGoBack(), forward: h.canGoForward() });
  };
  const close = () => {
    if (!view) return;
    const old = view; view = null;
    win.contentView.removeChildView(old);
    old.webContents.close();
  };
  const create = () => {
    view = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    view.setBackgroundColor('#080706');
    view.setVisible(false); // until the app says where it goes
    const wc = view.webContents;
    for (const e of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'page-title-updated']) wc.on(e, send);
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
    view.webContents.loadURL(url).catch(() => {}); // a newer search cancels the older one
  });
  ipcMain.on('trade-bounds', (_e, b) => {
    if (!view) return;
    const ok = b && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k])) && b.width > 0 && b.height > 0;
    if (ok) { const z = win.webContents.getZoomFactor(); view.setBounds({ x: Math.round(b.x * z), y: Math.round(b.y * z), width: Math.round(b.width * z), height: Math.round(b.height * z) }); }
    view.setVisible(!!ok);
  });
  ipcMain.on('trade-do', (_e, what) => {
    if (what === 'close') return close();
    const wc = view?.webContents;
    if (!wc) return;
    if (what === 'back') wc.navigationHistory.goBack();
    else if (what === 'forward') wc.navigationHistory.goForward();
    else if (what === 'reload') wc.reload();
    else if (what === 'smaller') wc.setZoomFactor(Math.max(0.5, wc.getZoomFactor() - 0.1));
    else if (what === 'larger') wc.setZoomFactor(Math.min(1.5, wc.getZoomFactor() + 0.1));
    else if (what === 'external') shell.openExternal(isTrade(wc.getURL()) && parse(wc.getURL()).pathname.startsWith('/trade') ? wc.getURL() : search);
  });
  win.on('close', () => { ses.flushStorageData(); ses.cookies.flushStore().catch(() => {}); });
};
