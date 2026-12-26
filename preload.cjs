const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  readNumber: (png) => ipcRenderer.invoke('read-number', png),
  tradeOpen: (url) => ipcRenderer.invoke('trade-open', url),
  tradeBounds: (rect) => ipcRenderer.send('trade-bounds', rect),
  tradeDo: (what) => ipcRenderer.send('trade-do', what),
  onTradeState: (fn) => ipcRenderer.on('trade-state', (_e, s) => fn(s)),
});
