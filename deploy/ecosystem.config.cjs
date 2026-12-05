// PM2 — Atelier de Mode in production: process `atelier-de-mode`, 127.0.0.1:3011, user conrad.
//
//   cd ~/atelier-de-mode && pm2 start deploy/ecosystem.config.cjs                 (first time)
//   cd ~/atelier-de-mode && pm2 restart deploy/ecosystem.config.cjs --update-env  (after a build or a .env change)
//
// Same conventions as the other apps of the server: node is called directly so that stop signals
// reach the server; `exec_mode: 'fork'` with one instance (SQLite has a single writer); bound to
// 127.0.0.1 only, because the machine has no firewall closing the port; `.env` is read here, and
// the address and port are set AFTER it so that a .env copied from a laptop cannot move the app.
// No secret in this file.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function loadEnv(file) {
  const vars = {};
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return vars; // without a readable .env the app refuses to start, and says why
  }
  for (const line of text.split('\n')) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    vars[match[1]] = value;
  }
  return vars;
}

module.exports = {
  apps: [
    {
      name: 'atelier-de-mode',
      cwd: ROOT,
      script: 'dist-server/index.js',
      interpreter: 'node',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      time: true,
      env: {
        ...loadEnv(path.join(ROOT, '.env')),
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '3011',
      },
    },
  ],
};
