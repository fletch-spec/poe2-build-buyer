const { app, BrowserWindow, dialog, shell, ipcMain, Menu, screen } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { readNumber } = require('./ocr.cjs');
const trade = require('./trade.cjs');

// Links that may open in the normal browser.
const ALLOWED = new Set(['pathofexile2.com', 'www.pathofexile2.com', 'www.pathofexile.com', 'pathofexile.com', 'mobalytics.gg', 'poe.ninja']);
const open = (url) => {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && ALLOWED.has(u.hostname)) shell.openExternal(u.href);
  } catch { /* not a link */ }
};

ipcMain.handle('read-number', (_e, dataUrl) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) throw new Error('Not an image');
  return readNumber(Buffer.from(dataUrl.split(',')[1], 'base64'));
});

// Exchange rates from poe2scout.com, which offers its API to other apps. Asked for only when Sync rates is pressed.
let rates = { at: 0, leagues: null };
ipcMain.handle('rates', async () => {
  if (rates.leagues && Date.now() - rates.at < 5 * 60e3) return rates.leagues;
  const r = await fetch('https://api.poe2scout.com/poe2/Leagues', { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10e3) });
  if (!r.ok) throw new Error(`Rates: ${r.status}`);
  rates = { at: Date.now(), leagues: await r.json() };
  return rates.leagues;
});

ipcMain.handle('version', () => app.getVersion());
ipcMain.handle('save-feedback', async (e, name, text) => {
  const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
    title: 'Save feedback', defaultPath: path.join(app.getPath('downloads'), path.basename(String(name))), filters: [{ name: 'Feedback', extensions: ['json'] }],
  });
  if (canceled || !filePath) return '';
  await fs.writeFile(filePath, String(text));
  shell.showItemInFolder(filePath);
  return path.basename(filePath);
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
  ]));
  const room = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1640, room.width), height: Math.min(960, room.height), minWidth: 1100, minHeight: 560, backgroundColor: '#080706', title: 'Build Buyer',
    autoHideMenuBar: true, titleBarStyle: 'hidden', titleBarOverlay: { color: '#14110e', symbolColor: '#d9bd7a', height: 34 },
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { open(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  trade.attach(win, open);
  win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
