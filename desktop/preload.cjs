const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('easy3dDesktop', {
  exit() {
    ipcRenderer.send('easy3d:exit');
  },
  setUnsavedChanges(dirty) {
    ipcRenderer.send('easy3d:dirty-state', dirty === true);
  },
  getAntigravityPluginStatus() {
    return ipcRenderer.invoke('easy3d:antigravity-plugin-status');
  },
  installAntigravityPlugin() {
    return ipcRenderer.invoke('easy3d:install-antigravity-plugin');
  },
  rotateDesktopMcpToken() {
    return ipcRenderer.invoke('easy3d:rotate-mcp-token');
  },
});
