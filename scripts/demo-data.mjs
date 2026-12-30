import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { openDatabase } from '../apps/api-server/src/db/open.js';
import { seedRehearsal } from '../database/seeds/rehearsal.mjs';

// Keep each previous run as a backup. Publish a new pointer only after a complete seed or restore.
export const runName = /^demo-\d{8}-\d{6}-[a-f0-9]{8}\.db$/;

export function currentRun(dir) {
  const index = join(dir, 'current.txt');
  if (!existsSync(index)) return null;
  const name = readFileSync(index, 'utf8').trim();
  if (!runName.test(name) || !existsSync(join(dir, name))) throw new Error('演示库索引无效，请检查 data/demo/current.txt');
  return name;
}

export async function newRun(dir, source) {
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(/[-:]/g, '').replace('T', '-');
  const name = 'demo-' + stamp + '-' + randomUUID().slice(0, 8) + '.db';
  const path = join(dir, name);
  if (source !== undefined) {
    if (!runName.test(source)) throw new Error('请使用 list 列出的备份文件名');
    const backup = new Database(join(dir, source), { readonly: true, fileMustExist: true });
    try {
      await backup.backup(path);
    } finally {
      backup.close();
    }
  }
  const db = openDatabase(path);
  try {
    if (source === undefined) seedRehearsal(db);
    if (db.pragma('quick_check', { simple: true }) !== 'ok' || db.pragma('foreign_key_check').length) {
      throw new Error('演示库完整性检查失败，保留原库');
    }
  } finally {
    db.close();
  }
  const temp = path + '.txt';
  writeFileSync(temp, name + '\n', { flag: 'wx' });
  renameSync(temp, join(dir, 'current.txt'));
  return name;
}
