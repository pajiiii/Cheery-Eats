import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('请在 Windows x64 打包');
const root = fileURLToPath(new URL('../', import.meta.url));
const artifacts = join(root, 'artifacts');
const license = join(root, 'data', 'node-' + process.version + '-LICENSE.txt');
mkdirSync(artifacts, { recursive: true });
mkdirSync(join(root, 'data'), { recursive: true });
if (!existsSync(license)) {
  const url = 'https://raw.githubusercontent.com/nodejs/node/' + process.version + '/LICENSE';
  const content = execFileSync('curl.exe', ['-fsSL', '--max-time', '60', url], { windowsHide: true });
  if (!content.toString().includes('Copyright Node.js contributors')) throw new Error('Node.js 许可文本无效');
  writeFileSync(license, content);
}
const staging = mkdtempSync(join(tmpdir(), 'cheery-pack-'));
const out = join(staging, 'Cheery-Eats');
const archive = join(artifacts, 'Cheery-Eats-Offline-Win-x64-' + Date.now() + '.zip');
const copied = new Set();

function copy(file, target = file, filter = () => true) {
  cpSync(join(root, file), join(out, target), { recursive: true, filter });
}

function addModule(name, owner = root) {
  const req = createRequire(join(owner, 'package.json'));
  const path = req.resolve.paths(name).map(base => join(base, name))
    .find(dir => existsSync(join(dir, 'package.json')));
  if (!path || !path.startsWith(join(root, 'node_modules') + sep)) throw new Error('找不到本地依赖 ' + name);
  if (copied.has(path)) return;
  copied.add(path);
  const file = relative(root, path);
  const manifest = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
  if (name === 'better-sqlite3') {
    for (const part of ['package.json', 'lib', 'LICENSE', 'prebuilds/win32-x64.node']) copy(join(file, part));
    return;
  }
  copy(file, file, src => !['node_modules', '.git', '.env', 'test', 'tests'].includes(basename(src)));
  for (const child of Object.keys(manifest.dependencies ?? {})) addModule(child, path);
}

try {
  for (const file of [
    'apps/api-server/src', 'database/seeds', 'database/migrations',
    'scripts/demo-data.mjs', 'scripts/demo.mjs', 'scripts/order-service.mjs',
    'docs/guides/offline.html', 'apps/customer-web/dist', 'apps/merchant-web/dist', 'apps/rider-app/dist'
  ]) copy(file);
  writeFileSync(join(out, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  copy('docs/guides/offline.html', 'GUIDE.html');
  cpSync(process.execPath, join(out, 'runtime', 'node.exe'));
  cpSync(license, join(out, 'runtime', 'LICENSE.txt'));
  for (const name of ['vue', 'vue-router', '@capacitor/core']) {
    copy('node_modules/' + name + '/LICENSE', 'licenses/' + name.replace('/', '-') + '.txt');
  }
  addModule('express');
  addModule('better-sqlite3');
  for (const action of ['Start', 'Review', 'Reset']) {
    const lines = ['@echo off', 'chcp 65001 >nul', 'cd /d "%~dp0"'];
    if (action === 'Start') lines.push('start "" "%~dp0GUIDE.html"');
    lines.push('"runtime\\node.exe" scripts/demo.mjs ' + action.toLowerCase(), 'pause', '');
    writeFileSync(join(out, action + '.cmd'), lines.join('\r\n'));
  }
  execFileSync('tar.exe', ['-a', '-cf', archive, '-C', staging, 'Cheery-Eats'], { windowsHide: true });
  const hash = createHash('sha256').update(readFileSync(archive)).digest('hex');
  writeFileSync(archive + '.sha256', hash + '  ' + basename(archive) + '\n');
  console.log(archive, hash);
} finally {
  rmSync(staging, { recursive: true, force: true, maxRetries: 3 });
}
