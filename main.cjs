const { app, BrowserWindow, shell, ipcMain, Menu } = require('electron');
const path = require('node:path');

// Only the official trade site and the guide page may open, always in the normal browser.
const ALLOWED = new Set(['pathofexile2.com', 'www.pathofexile2.com', 'www.pathofexile.com', 'pathofexile.com', 'mobalytics.gg', 'poe.ninja']);
const open = (url) => {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && ALLOWED.has(u.hostname)) shell.openExternal(u.href);
  } catch { /* not a link */ }
};

let worker;
async function ocrWorker() {
  const { createWorker, PSM } = require('tesseract.js');
  worker ??= createWorker('eng', 1, {
    langPath: path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int'),
    gzip: true, cacheMethod: 'none',
  }).then(async (w) => {
    await w.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: PSM.SINGLE_LINE });
    return w;
  });
  return worker;
}
ipcMain.handle('read-number', async (_e, dataUrl) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) throw new Error('Not an image');
  const { data } = await (await ocrWorker()).recognize(Buffer.from(dataUrl.split(',')[1], 'base64'));
  return { text: data.text.trim(), confidence: data.confidence };
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
  ]));
  const win = new BrowserWindow({
    width: 1240, height: 840, minWidth: 760, minHeight: 560, backgroundColor: '#14171a', title: 'Build Buyer',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { open(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
