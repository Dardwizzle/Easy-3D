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
const preview = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
  windowsHide: true, stdio: 'ignore',
  env: { ...process.env, PORT: '31981', NODE_ENV: 'production', EASY3D_DESKTOP: '0', EASY3D_MCP_ENABLED: '0' },
});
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

  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const clickText = async text => evaluate("(() => { const button = [...document.querySelectorAll('button')].find(el => el.textContent.trim() === " + JSON.stringify(text) + "); if (!button) return false; button.click(); return true; })()");
  await evaluate("document.querySelector('button[title^=\"Settings\"]').click()");
  await waitFor(() => clickText('MCP Agent Bridge'));
  await waitFor(() => evaluate("Boolean(document.querySelector('[role=switch]'))"));
  const state = () => evaluate("(() => { const toggle = document.querySelector('[role=switch]'); const test = [...document.querySelectorAll('button')].find(el => el.textContent.includes('Run Live MCP Test')); return { checked: toggle.checked, testDisabled: test?.disabled ?? true, controlsVisible: !!document.querySelector('[data-mcp-controls]'), ready: document.body.innerText.includes('Live Viewport Bridge Ready') }; })()");
  let current = await state();
  assert.equal(current.checked, false);
  assert.equal(current.controlsVisible, false);
  assert.equal(current.testDisabled, true);
  await evaluate("document.querySelector('[role=switch]').click()");
  await waitFor(async () => { current = await state(); return current.checked && current.ready && !current.testDisabled; });
  const sessionTool = name => evaluate(`(async () => {
    const status = await (await fetch('/api/mcp/status')).json();
    const response = await fetch('/mcp', { method: 'POST', headers: {
      'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      Authorization: 'Bearer ' + status.authToken
    }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: ${JSON.stringify(name)}, arguments: {} } }) });
    return response.ok;
  })()`);
  assert.equal(await sessionTool('begin_modeling_session'), true);
  await waitFor(() => evaluate("Boolean(document.querySelector('[role=alert]')?.textContent.includes('AI Generating Model'))"));
  assert.equal(await sessionTool('finish_modeling_session'), true);
  await waitFor(() => evaluate("!document.body.innerText.includes('AI Generating Model')"));
  for (const [label, marker] of [
    ['Codex', '[mcp_servers.easy-3d-studio]'],
    ['Claude Code', 'claude mcp add'],
    ['Claude Desktop', 'mcp-remote'],
    ['Antigravity', 'serverUrl'],
    ['Cursor', '"url"'],
    ['Gemini CLI', 'httpUrl'],
    ['cURL', 'tools/list'],
  ]) {
    assert.equal(await clickText(label), true, label);
    await waitFor(() => evaluate("document.querySelector('[data-mcp-controls] pre')?.textContent.includes(" + JSON.stringify(marker) + ")"));
  }
  for (const label of ['ChatGPT web', 'Claude web', 'Gemini chat']) {
    assert.equal(await clickText(label), true, label);
    await waitFor(() => evaluate("[...document.querySelectorAll('button[aria-pressed=true]')].some(el => el.textContent.trim() === " + JSON.stringify(label) + ")"));
  }
  await clickText('Run Live MCP Test');
  await waitFor(() => evaluate("document.body.innerText.includes('Live MCP bridge verified:')"));
  await evaluate("document.querySelector('[role=switch]').click()");
  await waitFor(async () => { current = await state(); return !current.checked && !current.controlsVisible && current.testDisabled; });
  console.log('MCP UI: client configurations, chat guidance, connection, live geometry, and off state passed');
} finally {
  socket?.close();
  browser.kill();
  preview.kill();
}
