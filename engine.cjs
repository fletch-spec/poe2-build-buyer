// Real damage and defence numbers from Path of Building's engine. It starts when first asked and stops when turned off or left alone.
const { app, ipcMain, utilityProcess } = require('electron');
const path = require('node:path');

const SLOW = 60e3, IDLE = 5 * 60e3;
const dir = () => path.join(app.isPackaged ? process.resourcesPath : __dirname, 'engine');
let proc = null, waiting = new Map(), next = 0, idleT;

function stop(why = 'stopped') {
  clearTimeout(idleT);
  const p = proc, lost = waiting;
  proc = null; waiting = new Map();
  p?.kill();
  for (const w of lost.values()) { clearTimeout(w.t); w.reject(new Error(why)); }
}
function start() {
  const p = utilityProcess.fork(path.join(__dirname, 'engine-host.cjs'), [], { serviceName: 'Build Buyer engine', stdio: 'ignore' });
  p.on('message', ({ id, answer, error }) => {
    const w = p === proc && waiting.get(id);
    if (!w) return;
    waiting.delete(id); clearTimeout(w.t);
    if (error) { w.reject(new Error(error)); stop(error); return; } // a build it cannot open may leave it broken, so the next one starts fresh
    w.resolve(answer);
    if (!waiting.size) { clearTimeout(idleT); idleT = setTimeout(stop, IDLE); }
  });
  p.on('exit', () => { if (p === proc) stop('The engine closed.'); });
  return p;
}
ipcMain.handle('engine', (_e, { xml, items, sets }) => new Promise((resolve, reject) => {
  proc ??= start();
  clearTimeout(idleT);
  const id = ++next;
  waiting.set(id, { resolve, reject, t: setTimeout(() => stop('The engine took too long.'), SLOW) });
  proc.postMessage({ id, dir: dir(), request: { xml, items, sets } });
}));
ipcMain.on('engine-stop', () => stop());
app.on('will-quit', () => stop());
