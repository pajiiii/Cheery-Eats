-- Older clients can omit the request ID. Every new checkout from the web UI sends one.
ALTER TABLE orders ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX one_order_per_request ON orders(customer_id, request_id)
  WHERE request_id IS NOT NULL;
