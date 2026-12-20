const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('easy3dDesktop', {
  setUnsavedChanges(dirty) {
    ipcRenderer.send('easy3d:dirty-state', dirty === true);
  },
});
