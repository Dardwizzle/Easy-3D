const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { loadDesktopMcpToken, rotateDesktopMcpToken } = require('./mcp-token.cjs');

test('desktop token persists with encryption and falls back to a session when unavailable', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'easy3d-token-test-'));
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from(value).map(byte => byte ^ 0x5a),
    decryptString: value => Buffer.from(value).map(byte => byte ^ 0x5a).toString(),
  };
  try {
    const first = loadDesktopMcpToken(storage, directory);
    const second = loadDesktopMcpToken(storage, directory);
    assert.equal(first.persistent, true);
    assert.equal(first.token, second.token);
    assert.match(first.token, /^[a-f0-9]{48}$/);
    assert(!fs.readFileSync(path.join(directory, 'mcp-token.bin')).includes(first.token));

    const rotated = rotateDesktopMcpToken(storage, directory);
    assert.equal(rotated.persistent, true);
    assert.match(rotated.token, /^[a-f0-9]{48}$/);
    assert.notEqual(rotated.token, first.token);
    const reloaded = loadDesktopMcpToken(storage, directory);
    assert.equal(reloaded.token, rotated.token);

    const fallback = loadDesktopMcpToken({ isEncryptionAvailable: () => false }, directory);
    assert.equal(fallback.persistent, false);
    assert.notEqual(fallback.token, rotated.token);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
