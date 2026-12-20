const {app,BrowserWindow,dialog,shell}=require('electron');
const {spawn}=require('node:child_process');
const path=require('node:path');
const crypto=require('node:crypto');
let child,win,quitting=false;
const token=crypto.randomBytes(24).toString('hex');
if(!app.requestSingleInstanceLock()){app.quit()}else{
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});
app.whenReady().then(()=>{
 const base=app.isPackaged?path.join(process.resourcesPath,'service'):path.join(__dirname,'..','desktop-build');
 const web=app.isPackaged?base:path.join(__dirname,'..');
 child=spawn(process.execPath,[path.join(base,'server.mjs')],{windowsHide:true,cwd:web,env:{...process.env,ELECTRON_RUN_AS_NODE:'1',NODE_ENV:'production',EASY3D_DESKTOP:'1',EASY3D_WEB_ROOT:web,PORT:'31860',MCP_AUTH_TOKEN:token},stdio:['ignore','pipe','pipe','ipc']});
 const timer=setTimeout(()=>{dialog.showErrorBox('Easy 3D Studio','The local modeling service did not start.');app.quit()},15000);
 child.on('message',msg=>{if(!msg||!Number.isInteger(msg.port))return;clearTimeout(timer);
 win=new BrowserWindow({width:1440,height:900,minWidth:800,minHeight:540,backgroundColor:'#191919',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
 win.webContents.on('will-prevent-unload', event => {
   const choice = dialog.showMessageBoxSync(win, {
     type: 'warning',
     title: 'Unsaved changes',
     message: 'Close without saving your changes?',
     detail: 'Choose Keep editing to return to your model and save your project.',
     buttons: ['Keep editing', 'Close without saving'],
     defaultId: 0,
     cancelId: 0,
     noLink: true,
   });
   // Electron allows closing when this event's default behavior is prevented.
   if (choice === 1) event.preventDefault();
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
app.on('before-quit',()=>{quitting=true;if(child)child.kill()});
app.on('window-all-closed',()=>app.quit());
}
