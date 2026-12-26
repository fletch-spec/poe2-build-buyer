// Picks up a guide's build file from Downloads, so the player only has to download it.
// Looks while the Guides menu has been open in the last 15 minutes, at .zip and .build files no older than that.
const { app, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const WINDOW = 15 * 60e3, MAX = 20e6;
exports.attach = (win) => {
  const seen = new Map(); // each file is offered once per run
  let until = 0, running = false, last = new Map();
  const look = async () => {
    if (win.isDestroyed() || Date.now() > until) { running = false; return; }
    const dir = app.getPath('downloads'), now = new Map();
    for (const name of await fs.readdir(dir).catch(() => [])) {
      if (!/\.(zip|build)$/i.test(name)) continue;
      const s = await fs.stat(path.join(dir, name)).catch(() => null);
      if (!s?.isFile() || !s.size || s.size > MAX || Date.now() - s.mtimeMs > WINDOW) continue;
      const mark = `${s.size}/${s.mtimeMs}`;
      now.set(name, mark);
      if (seen.get(name) === mark || last.get(name) !== mark) continue; // done before, or still being written
      seen.set(name, mark);
      const bytes = await fs.readFile(path.join(dir, name)).catch(() => null);
      if (bytes && !win.isDestroyed()) win.webContents.send('build-file', { name, bytes: new Uint8Array(bytes) });
    }
    last = now;
    setTimeout(look, 1000);
  };
  ipcMain.on('await-build', () => { until = Date.now() + WINDOW; if (!running) { running = true; look(); } });
};
