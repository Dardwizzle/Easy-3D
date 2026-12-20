const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('easy3dDesktop', {
  exit() {
    ipcRenderer.send('easy3d:exit');
  },
  setUnsavedChanges(dirty) {
    ipcRenderer.send('easy3d:dirty-state', dirty === true);
  },
});
