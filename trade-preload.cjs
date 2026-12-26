// Runs beside the trade page, out of its reach. It reports where a Ctrl + right-click landed, and nothing from the page.
const { ipcRenderer } = require('electron');
window.addEventListener('contextmenu', (e) => {
  if (!e.ctrlKey || !e.isTrusted) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  ipcRenderer.send('trade-click', { x: e.clientX / innerWidth, y: e.clientY / innerHeight });
}, true);
