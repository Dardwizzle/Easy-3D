const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const {
  getAntigravityPluginDir,
  getAntigravityPluginStatus,
  installAntigravityPlugin,
  syncAntigravityPluginToken,
} = require('./antigravity-plugin.cjs');

test('antigravity plugin installer writes bundle, tracks token match, and never touches config.json', () => {
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'easy3d-agy-home-'));
  const endpointUrl = 'http://127.0.0.1:31860/mcp';
  const token1 = 'a'.repeat(48);
  const token2 = 'b'.repeat(48);

  try {
    const initial = getAntigravityPluginStatus({ homeDir: fakeHome, endpointUrl, token: token1 });
    assert.equal(initial.installed, false);
    assert.equal(initial.tokenMatches, false);

    const iconSource = path.join(__dirname, '..', 'public', 'app-icon.png');
    const result = installAntigravityPlugin({
      homeDir: fakeHome,
      endpointUrl,
      token: token1,
      iconPath: iconSource,
      version: '0.1.3',
    });
    assert.equal(result.ok, true);
    assert.equal(result.updated, false);
    assert.equal(result.pluginDir, getAntigravityPluginDir(fakeHome));

    const manifest = JSON.parse(fs.readFileSync(path.join(result.pluginDir, 'plugin.json'), 'utf8'));
    assert.equal(manifest.name, 'easy-3d-studio');
    assert.equal(manifest.logo, 'assets/logo.png');
    assert.equal(manifest.suggestedPrompts.length, 3);
    assert.equal(manifest.disabled, undefined);

    const mcpConfig = JSON.parse(fs.readFileSync(path.join(result.pluginDir, 'mcp_config.json'), 'utf8'));
    assert.equal(mcpConfig.mcpServers.studio.serverUrl, endpointUrl);
    assert.equal(mcpConfig.mcpServers.studio.headers.Authorization, `Bearer ${token1}`);

    const rulesText = fs.readFileSync(path.join(result.pluginDir, 'rules', 'AGENTS.md'), 'utf8');
    assert.equal(rulesText.startsWith('---'), false);

    assert.equal(fs.existsSync(path.join(result.pluginDir, 'skills', 'easy-3d-studio', 'SKILL.md')), true);
    assert.equal(fs.existsSync(path.join(result.pluginDir, 'assets', 'logo.png')), true);
    assert.equal(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'config.json')), false);

    const syncedStatus = getAntigravityPluginStatus({ homeDir: fakeHome, endpointUrl, token: token1 });
    assert.equal(syncedStatus.installed, true);
    assert.equal(syncedStatus.tokenMatches, true);

    const staleStatus = getAntigravityPluginStatus({ homeDir: fakeHome, endpointUrl, token: token2 });
    assert.equal(staleStatus.installed, true);
    assert.equal(staleStatus.tokenMatches, false);

    const syncRes = syncAntigravityPluginToken({ homeDir: fakeHome, endpointUrl, token: token2 });
    assert.equal(syncRes.synced, true);

    const resyncedStatus = getAntigravityPluginStatus({ homeDir: fakeHome, endpointUrl, token: token2 });
    assert.equal(resyncedStatus.installed, true);
    assert.equal(resyncedStatus.tokenMatches, true);
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
});
