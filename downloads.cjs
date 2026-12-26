// After the player opens a guide in their browser, its build file is picked up from Downloads.
// Only for a while after that press, and only .zip and .build files that appear in that time.
const { app, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const WAIT = 15 * 60e3, MAX = 20e6;
exports.attach = (win) => {
  let turn = 0;
  const list = async (dir) => {
    const out = new Map();
    for (const name of await fs.readdir(dir).catch(() => [])) {
      if (!/\.(zip|build)$/i.test(name)) continue;
      const s = await fs.stat(path.join(dir, name)).catch(() => null);
      if (s?.isFile()) out.set(name, `${s.size}/${s.mtimeMs}`);
    }
    return out;
  };
  ipcMain.handle('await-build', async (_e, on) => {
    const mine = ++turn;
    if (!on) return;
    const dir = app.getPath('downloads'), done = await list(dir), until = Date.now() + WAIT;
    let last = new Map();
    const look = async () => {
      if (mine !== turn || win.isDestroyed()) return;
      if (Date.now() > until) return win.webContents.send('build-file', null);
      const now = await list(dir);
      for (const [name, mark] of now) {
        if (done.get(name) === mark || last.get(name) !== mark || mark.startsWith('0/')) continue; // old, or still being written
        done.set(name, mark);
        if (parseInt(mark, 10) > MAX) continue;
        const bytes = await fs.readFile(path.join(dir, name)).catch(() => null);
        if (bytes && mine === turn && !win.isDestroyed()) win.webContents.send('build-file', { name, bytes: new Uint8Array(bytes) });
      }
      last = now;
      setTimeout(look, 1000);
    };
    look();
  });
};
