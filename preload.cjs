const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  readNumber: (png) => ipcRenderer.invoke('read-number', png),
  tradeOpen: (url) => ipcRenderer.invoke('trade-open', url),
  tradeBounds: (rect) => ipcRenderer.send('trade-bounds', rect),
  tradeDo: (what) => ipcRenderer.send('trade-do', what),
  tradeCover: () => ipcRenderer.invoke('trade-cover'),
  onTradeFeedback: (fn) => ipcRenderer.on('trade-feedback', (_e, r) => fn(r)),
  feedbackRead: () => ipcRenderer.invoke('feedback-read'),
  feedbackWrite: (text) => ipcRenderer.invoke('feedback-write', text),
  awaitBuild: (on) => ipcRenderer.invoke('await-build', on),
  onBuildFile: (fn) => ipcRenderer.on('build-file', (_e, f) => fn(f)),
  copied: () => ipcRenderer.invoke('copied'),
  rates: () => ipcRenderer.invoke('rates'),
  onUpdate: (fn) => ipcRenderer.on('update-ready', (_e, version) => fn(version)),
  updateNow: () => ipcRenderer.send('update-now'),
  version: () => ipcRenderer.invoke('version'),
  onTradeState: (fn) => ipcRenderer.on('trade-state', (_e, s) => fn(s)),
});
