const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');

async function launchTestApp() {
  const app = new EventEmitter();
  const service = new EventEmitter();
  const ipcMain = new EventEmitter();
  let window;
  let choice = 0;
  let prompts = 0;
  let serviceStopped = false;
  let closed = false;
  let cleanExitRecorded = false;
  app.requestSingleInstanceLock = () => true;
  app.getPath = () => 'test-user-data';
  app.whenReady = () => Promise.resolve();
  app.quit = () => app.emit('will-quit');
  service.kill = () => { serviceStopped = true; };

  class TestWindow extends EventEmitter {
    constructor() {
      super();
      window = this;
      this.webContents = new EventEmitter();
      this.webContents.session = new EventEmitter();
      this.webContents.setWindowOpenHandler = () => {};
      this.webContents.executeJavaScript = async () => { cleanExitRecorded = true; };
    }
    loadURL() { return Promise.resolve(); }
    close() { this.emit('close', { preventDefault() {} }); }
    destroy() {
      closed = true;
      this.emit('closed');
      app.emit('window-all-closed');
    }
  }

  const electron = {
    app,
    ipcMain,
    Menu: { setApplicationMenu(menu) { assert.equal(menu, null); } },
    BrowserWindow: TestWindow,
    dialog: {
      showMessageBoxSync(_window, options) {
        prompts++;
        assert.equal(options.defaultId, 0);
        assert.equal(options.cancelId, 0);
        return choice;
      },
      showErrorBox() { assert.fail('Unexpected service error'); },
    },
    shell: {},
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8'), {
    require(name) {
      if (name === 'electron') return electron;
      if (name === 'node:child_process') return { spawn: () => service };
      if (name === './mcp-token.cjs') return { loadDesktopMcpToken: () => ({ token: 'test-token', persistent: true }) };
      return require(name);
    },
    __dirname,
    process,
    setTimeout,
    clearTimeout,
  });
  await Promise.resolve();
  service.emit('message', { port: 31860 });
  return {
    async close(dirty, response = 0) {
      choice = response;
      ipcMain.emit('easy3d:dirty-state', { sender: window.webContents }, dirty);
      window.emit('close', { preventDefault() {} });
      await new Promise(resolve => setImmediate(resolve));
      return closed;
    },
    get cleanExitRecorded() { return cleanExitRecorded; },
    async exit(response = 0) {
      choice = response;
      ipcMain.emit('easy3d:exit', { sender: window.webContents });
      await new Promise(resolve => setImmediate(resolve));
      return closed;
    },
    get prompts() { return prompts; },
    get serviceStopped() { return serviceStopped; },
  };
}

test('a saved project closes and stops its local service without prompting', async () => {
  const app = await launchTestApp();
  assert.equal(await app.close(false), true);
  assert.equal(app.cleanExitRecorded, true);
  assert.equal(app.prompts, 0);
  assert.equal(app.serviceStopped, true);
});

test('unsaved changes allow cancelling, then closing on a second attempt', async () => {
  const app = await launchTestApp();
  assert.equal(await app.close(true, 0), false);
  assert.equal(app.cleanExitRecorded, false);
  assert.equal(app.serviceStopped, false);
  assert.equal(await app.close(true, 1), true);
  assert.equal(app.cleanExitRecorded, true);
  assert.equal(app.serviceStopped, true);
  assert.equal(app.prompts, 2);
});

test('File Exit uses the same unsaved-changes confirmation and shutdown', async () => {
  const app = await launchTestApp();
  assert.equal(await app.close(true, 0), false);
  assert.equal(await app.exit(0), false);
  assert.equal(app.serviceStopped, false);
  assert.equal(await app.exit(1), true);
  assert.equal(app.serviceStopped, true);
});
