const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Keep the local connector usable across launches using Windows credential storage.
function loadDesktopMcpToken(safeStorage, userDataPath) {
  const fresh = () => crypto.randomBytes(24).toString('hex');
  if (!safeStorage.isEncryptionAvailable()) return { token: fresh(), persistent: false };
  const file = path.join(userDataPath, 'mcp-token.bin');
  try {
    if (fs.existsSync(file)) {
      const token = safeStorage.decryptString(fs.readFileSync(file));
      if (/^[a-f0-9]{48}$/.test(token)) return { token, persistent: true };
    }
  } catch {
    // A token encrypted for another Windows account cannot be reused.
  }
  const token = fresh();
  try {
    fs.mkdirSync(userDataPath, { recursive: true });
    const temporary = file + '.tmp';
    fs.writeFileSync(temporary, safeStorage.encryptString(token), { mode: 0o600 });
    fs.renameSync(temporary, file);
    return { token, persistent: true };
  } catch {
    return { token, persistent: false };
  }
}

function rotateDesktopMcpToken(safeStorage, userDataPath) {
  const token = crypto.randomBytes(24).toString('hex');
  if (!safeStorage.isEncryptionAvailable()) return { token, persistent: false };
  const file = path.join(userDataPath, 'mcp-token.bin');
  try {
    fs.mkdirSync(userDataPath, { recursive: true });
    const temporary = file + '.tmp';
    fs.writeFileSync(temporary, safeStorage.encryptString(token), { mode: 0o600 });
    fs.renameSync(temporary, file);
    return { token, persistent: true };
  } catch {
    return { token, persistent: false };
  }
}

module.exports = { loadDesktopMcpToken, rotateDesktopMcpToken };
