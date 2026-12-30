CREATE TABLE accounts (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer', 'merchant', 'rider')),
  display_name TEXT NOT NULL
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  merchant_id INTEGER NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  price_cent INTEGER NOT NULL CHECK (price_cent > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES accounts(id),
  merchant_id INTEGER NOT NULL REFERENCES accounts(id),
  address TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'PENDING_PAYMENT', 'WAITING_ACCEPT', 'PREPARING', 'READY',
    'DELIVERING', 'DELIVERED', 'COMPLETED', 'CANCELLED'
  )),
  subtotal_cent INTEGER NOT NULL CHECK (subtotal_cent >= 0),
  delivery_fee_cent INTEGER NOT NULL CHECK (delivery_fee_cent >= 0),
  pickup_code TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  estimated_ready_at TEXT
);

CREATE TABLE order_items (
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  name TEXT NOT NULL,
  price_cent INTEGER NOT NULL CHECK (price_cent > 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, product_id)
);

CREATE TABLE delivery_tasks (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  rider_id INTEGER REFERENCES accounts(id),
  status TEXT NOT NULL CHECK (status IN ('OPEN', 'CLAIMED', 'ARRIVED', 'PICKED_UP', 'DELIVERED', 'CLOSED')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE UNIQUE INDEX one_active_task_per_order ON delivery_tasks(order_id) WHERE active = 1;
CREATE UNIQUE INDEX one_active_task_per_rider ON delivery_tasks(rider_id) WHERE active = 1 AND rider_id IS NOT NULL;
CREATE INDEX orders_by_customer ON orders(customer_id, id);
CREATE INDEX orders_by_merchant ON orders(merchant_id, id);
CREATE INDEX tasks_by_rider ON delivery_tasks(rider_id, order_id);

CREATE TABLE order_logs (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  actor_id INTEGER NOT NULL REFERENCES accounts(id),
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX order_logs_by_order ON order_logs(order_id, id);

CREATE TABLE fund_records (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  business_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('PAYMENT', 'REFUND', 'COMPENSATION', 'PENALTY', 'SETTLEMENT')),
  amount_cent INTEGER NOT NULL CHECK (amount_cent >= 0),
  created_at TEXT NOT NULL
);
