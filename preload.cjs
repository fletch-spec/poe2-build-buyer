const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', { readNumber: (png) => ipcRenderer.invoke('read-number', png) });
