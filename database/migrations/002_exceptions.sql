ALTER TABLE orders ADD COLUMN material_cent INTEGER NOT NULL DEFAULT 0 CHECK(material_cent >= 0);
ALTER TABLE orders ADD COLUMN partial_delivery_cent INTEGER NOT NULL DEFAULT 0 CHECK(partial_delivery_cent >= 0);
ALTER TABLE orders ADD COLUMN delivered_at TEXT;
UPDATE orders SET material_cent = (subtotal_cent * 30 + 50) / 100,
  partial_delivery_cent = (delivery_fee_cent + 1) / 2,
  delivered_at = (SELECT MAX(created_at) FROM order_logs WHERE order_id = orders.id AND action = 'deliver');

ALTER TABLE delivery_tasks ADD COLUMN arrived_at TEXT;
ALTER TABLE delivery_tasks ADD COLUMN previous_task_id INTEGER REFERENCES delivery_tasks(id);
ALTER TABLE delivery_tasks ADD COLUMN claim_deadline TEXT;
ALTER TABLE delivery_tasks ADD COLUMN handover_code TEXT;
ALTER TABLE delivery_tasks ADD COLUMN close_reason TEXT;
UPDATE delivery_tasks SET arrived_at = (SELECT MAX(created_at) FROM order_logs
  WHERE order_id = delivery_tasks.order_id AND action = 'arrive') WHERE status = 'ARRIVED';

CREATE TABLE exceptions (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  task_id INTEGER NOT NULL REFERENCES delivery_tasks(id),
  requester_id INTEGER NOT NULL REFERENCES accounts(id),
  type TEXT NOT NULL CHECK(type IN ('merchant', 'rider', 'delay')),
  reason TEXT NOT NULL,
  original_status TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
  decision TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE UNIQUE INDEX one_pending_exception ON exceptions(order_id) WHERE status = 'PENDING';
CREATE INDEX events_by_order ON exceptions(order_id, id);

ALTER TABLE fund_records ADD COLUMN exception_id INTEGER REFERENCES exceptions(id);
ALTER TABLE fund_records ADD COLUMN account_id INTEGER REFERENCES accounts(id);
ALTER TABLE fund_records ADD COLUMN status TEXT NOT NULL DEFAULT 'SUCCESS' CHECK(status IN ('PENDING','SUCCESS','FAILED'));
ALTER TABLE fund_records ADD COLUMN failure_reason TEXT;
ALTER TABLE fund_records ADD COLUMN processed_at TEXT;
UPDATE fund_records SET account_id = (SELECT customer_id FROM orders WHERE id = fund_records.order_id),
  processed_at = created_at WHERE kind = 'PAYMENT';
CREATE INDEX funds_by_order ON fund_records(order_id, id);
CREATE UNIQUE INDEX one_refund ON fund_records(order_id) WHERE kind = 'REFUND';
CREATE TABLE demo_refund_failures (order_id INTEGER PRIMARY KEY REFERENCES orders(id));

-- System actions have no user account. Retain original log IDs and timestamps.
ALTER TABLE order_logs RENAME TO old_order_logs;
CREATE TABLE order_logs (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  actor_id INTEGER REFERENCES accounts(id),
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  reason TEXT
);
INSERT INTO order_logs SELECT *, NULL FROM old_order_logs;
DROP TABLE old_order_logs;
CREATE INDEX order_logs_by_order ON order_logs(order_id, id);
