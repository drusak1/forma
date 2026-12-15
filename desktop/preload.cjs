const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('forma', {
  state: (key, data) => ipcRenderer.sendSync('state', key, data),
  action: (task, data) => ipcRenderer.invoke('action', task, data),
  onProgress: (cb) => {
    const report = (_e, size) => cb(size)
    ipcRenderer.on('generation-size', report)
    return () => ipcRenderer.removeListener('generation-size', report)
  },
  onBackupWarning: (cb) => ipcRenderer.on('backup-warning', (_e, message) => cb(message)),
  onPause: (cb) => ipcRenderer.on('pause', () => cb()),
})
