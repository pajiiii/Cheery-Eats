import Database from 'better-sqlite3';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accounts, products } from '../../../../database/seeds/demo.mjs';
import { hashPassword } from '../modules/accounts/passwords.js';

const migrations = new URL('../../../../database/migrations/', import.meta.url);
export const defaultDbPath = fileURLToPath(new URL('../../../../data/delivery.db', import.meta.url));

export function openDatabase(dbPath = defaultDbPath) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  try {
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = WAL');
    db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)');
    const migrate = db.transaction(() => {
      for (const name of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
        if (db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(name)) continue;
        db.exec(readFileSync(new URL(name, migrations), 'utf8'));
        db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(name);
      }
      const marker = 'seed:demo-v1';
      if (db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(marker)) return;
      const insertAccount = db.prepare('INSERT INTO accounts (username, role, display_name, password_hash) VALUES (?, ?, ?, ?)');
      for (const account of accounts) insertAccount.run(...account, hashPassword('demo1234'));
      const merchant = db.prepare('SELECT id FROM accounts WHERE username = ?').get('merchant');
      const insertProduct = db.prepare('INSERT INTO products (merchant_id, name, price_cent) VALUES (?, ?, ?)');
      for (const product of products) insertProduct.run(merchant.id, ...product);
      db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(marker);
    });
    migrate.immediate();
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
