const {app,BrowserWindow,dialog,shell,ipcMain,Menu,safeStorage}=require('electron');
const {spawn}=require('node:child_process');
const path=require('node:path');
const {loadDesktopMcpToken}=require('./mcp-token.cjs');
let child,win,quitting=false;
if(!app.requestSingleInstanceLock()){app.quit()}else{
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});
app.whenReady().then(()=>{
 Menu.setApplicationMenu(null);
 const configuredToken=process.env.MCP_AUTH_TOKEN?.trim();
 const desktopToken=configuredToken ? null : loadDesktopMcpToken(safeStorage,app.getPath('userData'));
 const token=configuredToken || desktopToken.token;
 const base=app.isPackaged?path.join(process.resourcesPath,'service'):path.join(__dirname,'..','desktop-build');
 const web=app.isPackaged?base:path.join(__dirname,'..');
 child=spawn(process.execPath,[path.join(base,'server.mjs')],{windowsHide:true,cwd:web,env:{...process.env,ELECTRON_RUN_AS_NODE:'1',NODE_ENV:'production',EASY3D_DESKTOP:'1',EASY3D_WEB_ROOT:web,PORT:'31860',MCP_AUTH_TOKEN:token,EASY3D_TOKEN_SOURCE:configuredToken?'env':desktopToken.persistent?'desktop':'session'},stdio:['ignore','pipe','pipe','ipc']});
 const timer=setTimeout(()=>{dialog.showErrorBox('Easy 3D Studio','The local modeling service did not start.');app.quit()},15000);
 child.on('message',msg=>{if(!msg||!Number.isInteger(msg.port))return;clearTimeout(timer);
 win=new BrowserWindow({title:'Easy 3D Studio',icon:path.join(web,'dist','app-icon.ico'),width:1440,height:900,minWidth:800,minHeight:540,backgroundColor:'#191919',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,preload:path.join(__dirname,'preload.cjs')}});
 win.on('page-title-updated', event => event.preventDefault());
 const exitWindow = event => { if (event.sender === win.webContents) win.close(); };
 ipcMain.on('easy3d:exit', exitWindow);
 win.on('closed', () => ipcMain.removeListener('easy3d:exit', exitWindow));
 let hasUnsavedChanges = false;
 let closing = false;
 const updateDirtyState = (event, dirty) => {
   if (event.sender === win.webContents) hasUnsavedChanges = dirty === true;
 };
 ipcMain.on('easy3d:dirty-state', updateDirtyState);
 win.on('closed', () => ipcMain.removeListener('easy3d:dirty-state', updateDirtyState));
 win.on('close', async event => {
   event.preventDefault();
   if (closing) return;
   closing = true;
   const choice = hasUnsavedChanges ? dialog.showMessageBoxSync(win, {
     type: 'warning',
     title: 'Unsaved changes',
     message: 'Close without saving your changes?',
     detail: 'Choose Keep editing to return to your model and save your project.',
     buttons: ['Keep editing', 'Close without saving'],
     defaultId: 0,
     cancelId: 0,
     noLink: true,
   }) : 1;
   if (choice !== 1) {
     closing = false;
     return;
   }
   let closeTimer;
   try {
     await Promise.race([
       win.webContents.executeJavaScript("localStorage.setItem('easy3d_clean_exit_v1', 'true')"),
       new Promise(resolve => { closeTimer = setTimeout(resolve, 1500); }),
     ]);
   } catch {
     // Keep recovery available if the renderer cannot record a clean exit.
   } finally {
     clearTimeout(closeTimer);
   }
   win.destroy();
 });
 win.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith('https://'))void shell.openExternal(url);return {action:'deny'}});
 win.webContents.on('will-navigate',(e,url)=>{if(new URL(url).origin!== 'http://127.0.0.1:'+msg.port)e.preventDefault()});
 win.webContents.session.on('will-download',(_event,item)=>{
   const filePath=dialog.showSaveDialogSync(win,{defaultPath:item.getFilename()});
   if(filePath)item.setSavePath(filePath);else item.cancel();
 });
 void win.loadURL('http://127.0.0.1:'+msg.port);
 });
 child.on('exit',()=>{clearTimeout(timer);if(!quitting){dialog.showErrorBox('Easy 3D Studio','The local modeling service stopped.');app.quit()}});
 child.on('error',e=>{clearTimeout(timer);dialog.showErrorBox('Easy 3D Studio',e.message);app.quit()});
});
app.on('will-quit',()=>{quitting=true;if(child)child.kill()});
app.on('window-all-closed',()=>app.quit());
}
