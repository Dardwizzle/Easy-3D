import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// Uses an installed Chromium browser and Node's built-in WebSocket.
const browserPath = [
  process.env.CHROMIUM_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(path => path && existsSync(path));
assert(browserPath, 'Set CHROMIUM_PATH to an installed Edge or Chrome executable.');
assert(existsSync('dist/index.html'), 'Run npm run build first.');
const profile = mkdtempSync(join(tmpdir(), 'easy3d-ribbon-'));
const preview = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '31981', '--strictPort',
], { windowsHide: true, stdio: 'ignore' });
const browser = spawn(browserPath, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
async function waitFor(read) {
  for (let i = 0; i < 100; i++) {
    try { const value = await read(); if (value) return value; } catch {}
    await delay(150);
  }
  throw Error('Timed out waiting for browser or preview.');
}
let socket;
try {
  const port = await waitFor(() => readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
  const base = 'http://127.0.0.1:31981';
  await waitFor(async () => (await fetch(base)).ok);
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(Error(message.error.message));
    else request.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve, reject });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Page.enable');
  await send('Page.navigate', { url: base });
  await waitFor(() => evaluate('Boolean(document.querySelector(".quick-toolbar"))'));
  for (const width of [800, 1024, 1280, 1440, 1920]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    const layout = await evaluate(`(() => {
      const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, width: r.width, height: r.height }; };
      const history = document.querySelector('[aria-label="History controls"]');
      const status = document.querySelector('.save-time');
      const title = document.querySelector('.project-title > button');
      const toolbar = document.querySelector('.quick-toolbar');
      return { history: rect(history), title: rect(title), status: rect(status),
        tile: rect(toolbar.querySelector('button[draggable]')),
        pageWidth: document.documentElement.scrollWidth, toolbarScroll: toolbar.scrollWidth > toolbar.clientWidth };
    })()`);
    assert(layout.pageWidth <= width, `Page overflows at ${width}px: ${JSON.stringify(layout)}`);
    assert(layout.title.left >= layout.history.right && layout.status.left >= layout.title.right,
      `Project status overlaps history at ${width}px`);
    assert.equal(layout.status.top, layout.history.top + (layout.history.height - layout.status.height) / 2,
      `Status is not centered beside history at ${width}px`);
    assert(layout.status.right <= width && layout.tile.width >= 44 && layout.tile.height >= 44);
    console.log(`${width}px: status visible, ${layout.tile.width} × ${layout.tile.height}px tile, toolbar scrolling ${layout.toolbarScroll}`);
  }
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const focused = await evaluate(`(async () => {
    const tile = document.querySelector('.tool-tile:not(:disabled)');
    tile.focus();
    await new Promise(resolve => setTimeout(resolve, 200));
    const style = getComputedStyle(tile);
    return { outline: style.outlineColor, width: style.outlineWidth, shadow: style.boxShadow, background: style.backgroundColor,
      focused: tile.matches(':focus'), activeElement: document.activeElement === tile, disabled: tile.disabled };
  })()`);
  assert.equal(focused.outline, 'rgb(0, 0, 0)', JSON.stringify(focused));
  assert.equal(focused.width, '2px');
  assert.equal(focused.background, 'rgb(249, 115, 22)');
  assert.notEqual(focused.shadow, 'none');
  const selected = await evaluate(`(async () => {
    const tile = [...document.querySelectorAll('.tool-tile')].find(el => el.title.startsWith('Move along'));
    tile.focus();
    tile.click();
    await new Promise(resolve => setTimeout(resolve, 200));
    const focusPreserved = document.activeElement === tile;
    tile.blur();
    await new Promise(resolve => setTimeout(resolve, 200));
    const style = getComputedStyle(tile);
    return { active: tile.dataset.active, focusPreserved, background: style.backgroundColor,
      outline: style.outlineColor, width: style.outlineWidth, shadow: style.boxShadow };
  })()`);
  assert.equal(selected.active, 'true', JSON.stringify(selected));
  assert.equal(selected.focusPreserved, true);
  assert.equal(selected.background, 'rgb(249, 115, 22)');
  assert.equal(selected.outline, 'rgb(0, 0, 0)');
  assert.equal(selected.width, '2px');
  assert.notEqual(selected.shadow, 'none');
  console.log('Focused and selected ribbon buttons are orange with black outlines and shadows');
} finally {
  socket?.close();
  browser.kill();
  preview.kill();
}
