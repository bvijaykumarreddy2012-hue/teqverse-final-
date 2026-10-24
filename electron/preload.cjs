const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('teqverseDesktop', {
  platform: 'win32',
  isElectron: true,
  appVersion: '1.0.1',
  productName: 'TEQVERSE School Management ERP',
  vendor: 'TEQVERSE Technologies (teqverse.in)',
  getMachineId: () => ipcRenderer.invoke('get-machine-id'),
  openExternal: (url) => ipcRenderer.invoke('open-external-url', url)
});
