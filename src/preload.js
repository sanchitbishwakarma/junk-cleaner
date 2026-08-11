const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  scan: (rootDir) => ipcRenderer.invoke('scan', rootDir),
  deletePaths: (paths) => ipcRenderer.invoke('delete-paths', paths)
});
