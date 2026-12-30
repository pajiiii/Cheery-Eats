import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openDatabase } from '../../src/db/open.js';

test('upgrading a phase-two database keeps active orders, payments and history', t => {
  const dir = mkdtempSync(join(tmpdir(), 'cheery-migration-'));
  const path = join(dir, 'test.db');
  let db = new Database(path);
  t.after(() => {
    if (db.open) db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  db.exec(readFileSync(new URL('../../../../database/migrations/001_main_flow.sql', import.meta.url), 'utf8'));
  db.exec(`
    CREATE TABLE schema_migrations (name TEXT PRIMARY KEY);
    INSERT INTO schema_migrations VALUES ('001_main_flow.sql'), ('seed:demo-v1');
    INSERT INTO accounts (id, username, role, display_name, password_hash)
      VALUES (1,'c','customer','c','demo'), (2,'m','merchant','m','demo'), (3,'r','rider','r','demo');
    INSERT INTO orders (id, customer_id, merchant_id, address, status, subtotal_cent, delivery_fee_cent,
      pickup_code, version, created_at, paid_at)
      VALUES (1,1,2,'test','PREPARING',3005,400,'000000',4,'2026-12-30','2026-12-30');
    INSERT INTO delivery_tasks (order_id, rider_id, status) VALUES (1,3,'ARRIVED');
    INSERT INTO order_logs (order_id, actor_id, action, from_status, to_status, created_at)
      VALUES (1,3,'arrive','PREPARING','PREPARING','2026-12-30');
    INSERT INTO fund_records (order_id, business_key, kind, amount_cent, created_at)
      VALUES (1,'payment:1','PAYMENT',3405,'2026-12-30');
  `);
  db.close();
  db = openDatabase(path);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  assert.equal(db.prepare('SELECT material_cent FROM orders').pluck().get(), 902);
  assert.equal(db.prepare('SELECT account_id FROM fund_records').pluck().get(), 1);
  assert.equal(db.prepare('SELECT arrived_at FROM delivery_tasks').pluck().get(), '2026-12-30');
  assert.equal(db.prepare('SELECT count(*) FROM order_logs').pluck().get(), 1);
});
