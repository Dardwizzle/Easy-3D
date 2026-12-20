// Run with node_modules/electron/dist/electron.exe desktop/project-storage-test.cjs.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');

const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'easy3d-storage-test-'));
app.setPath('userData', path.join(testDirectory, 'profile'));
app.disableHardwareAcceleration();
const timeout = setTimeout(() => {
  console.error('Storage test timed out');
  app.exit(1);
}, 20000);

app.whenReady().then(async () => {
  try {
    esbuild.buildSync({
      entryPoints: [path.join(__dirname, '..', 'src/engine/storage.ts')],
      bundle: true,
      format: 'iife',
      globalName: 'ProjectStorage',
      outfile: path.join(testDirectory, 'storage.js'),
    });
    const testPage = path.join(testDirectory, 'index.html');
    fs.writeFileSync(testPage, '<!doctype html><script src="storage.js"></script>');
    const first = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    await first.loadFile(testPage);
    const saved = await first.webContents.executeJavaScript(`(async () => {
      const snapshot = name => ({ version: 1, projectName: name, savedAt: Date.now(), parts: [], groups: [], units: 'mm' });
      const empty = await ProjectStorage.loadRecentProjects();
      if (empty.length) throw Error('Expected empty history');
      await Promise.all(Array.from({length: 12}, (_, i) => ProjectStorage.rememberRecentProject(snapshot('Project ' + i))));
      let recent = await ProjectStorage.loadRecentProjects();
      if (recent.length !== 10) throw Error('Recent-project limit failed');
      const updated = {...snapshot('Project 5'), savedAt: 123456};
      await ProjectStorage.rememberRecentProject(updated);
      recent = await ProjectStorage.loadRecentProjects();
      if (recent[0].projectName !== 'Project 5' || recent[0].savedAt !== 123456) throw Error('Recent-project update failed');
      if (recent.filter(p => p.projectName === 'Project 5').length !== 1) throw Error('Duplicate recent project');
      if (!await ProjectStorage.saveAutosaveSnapshot(updated)) throw Error('Autosave failed');
      localStorage.setItem('easy3d_clean_exit_v1', 'true');
      return recent;
    })()`);
    const second = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    first.destroy();
    await second.loadFile(testPage);
    const reopened = await second.webContents.executeJavaScript(`(async () => ({
      recent: await ProjectStorage.loadRecentProjects(),
      autosave: await ProjectStorage.loadAutosaveSnapshot(),
      cleanExit: localStorage.getItem('easy3d_clean_exit_v1')
    }))()`);
    assert.deepEqual(reopened.recent, saved);
    assert.equal(reopened.autosave.projectName, 'Project 5');
    assert.equal(reopened.cleanExit, 'true');
    second.destroy();
    console.log('PASS: recent-project limit, concurrent writes, updates, and autosave persistence after clean close');
    clearTimeout(timeout);
    app.exit(0);
  } catch (error) {
    console.error(error);
    clearTimeout(timeout);
    app.exit(1);
  }
});
