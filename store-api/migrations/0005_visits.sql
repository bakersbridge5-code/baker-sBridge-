-- The path to a purchase: one row for each browser and product. Written only for visitors who pressed "Allow cookies".
-- No name, address or IP here. The visitor becomes known only when they type their details, through orders.visit.
CREATE TABLE visits (
  id TEXT NOT NULL,                     -- a random number the browser made
  product_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',      -- where the first click came from: dm, instagram, whatsapp, google ...
  opens INTEGER NOT NULL DEFAULT 0,
  opened_at INTEGER NOT NULL,
  buy_at INTEGER NOT NULL DEFAULT 0,    -- first time Buy Now was pressed
  last_at INTEGER NOT NULL,
  PRIMARY KEY (id, product_id)
);
CREATE INDEX visits_by_time ON visits (last_at);
ALTER TABLE orders ADD COLUMN visit TEXT NOT NULL DEFAULT '';
