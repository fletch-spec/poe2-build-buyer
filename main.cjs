const { app, BrowserWindow, shell, ipcMain, Menu } = require('electron');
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

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
  ]));
  const win = new BrowserWindow({
    width: 1240, height: 840, minWidth: 760, minHeight: 560, backgroundColor: '#080706', title: 'Build Buyer',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { open(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  trade.attach(win, open);
  win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
