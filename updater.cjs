// Updates come from this project's GitHub releases. The app looks once per start and downloads in the background.
const { app, ipcMain } = require('electron');

exports.attach = (win) => {
  if (!app.isPackaged) return; // running from the code: update with git instead
  const { autoUpdater } = require('electron-updater');
  autoUpdater.logger = null;
  autoUpdater.on('error', () => { /* offline, or GitHub is down: the next start tries again */ });
  autoUpdater.on('update-downloaded', ({ version }) => { if (!win.isDestroyed()) win.webContents.send('update-ready', version); });
  // Closing the app installs a downloaded update too, so the button is only for having it now.
  ipcMain.on('update-now', () => autoUpdater.quitAndInstall(true, true));
  win.webContents.once('did-finish-load', () => autoUpdater.checkForUpdates().catch(() => {}));
};
