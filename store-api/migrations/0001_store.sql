CREATE TABLE products (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  short TEXT NOT NULL,
  description TEXT NOT NULL,
  includes TEXT NOT NULL DEFAULT '[]',
  audience TEXT NOT NULL DEFAULT '[]',
  category TEXT NOT NULL,
  price INTEGER NOT NULL,              -- paise
  cover TEXT NOT NULL DEFAULT '',
  previews TEXT NOT NULL DEFAULT '[]',
  published INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,  -- sold products are hidden, not erased, so buyers keep their file
  file_id TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  file_type TEXT NOT NULL DEFAULT '',
  file_size INTEGER NOT NULL DEFAULT 0,
  file_parts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,                 -- the Razorpay order id
  mode TEXT NOT NULL,                  -- test | live
  product_id TEXT NOT NULL,
  product_title TEXT NOT NULL,         -- title and price as they were when bought
  amount INTEGER NOT NULL,             -- paise
  refunded INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL,                -- created | cancelled | failed | paid | refunded
  payment_id TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  downloads INTEGER NOT NULL DEFAULT 0,
  last_download_at INTEGER NOT NULL DEFAULT 0,
  email_status TEXT NOT NULL DEFAULT '', -- '' | sending | sent | failed
  email_at INTEGER NOT NULL DEFAULT 0,
  email_tries INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  paid_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX orders_by_email ON orders (email, mode, paid_at);
CREATE INDEX orders_by_time ON orders (mode, created_at);
CREATE INDEX orders_by_product ON orders (product_id);

CREATE TABLE uploads (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  parts INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE upload_parts (upload_id TEXT NOT NULL, n INTEGER NOT NULL, size INTEGER NOT NULL, PRIMARY KEY (upload_id, n));

CREATE TABLE webhook_events (id TEXT PRIMARY KEY, event TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE used_links (id TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE limits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
