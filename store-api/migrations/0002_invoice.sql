-- Invoice numbers run 1, 2, 3 within each Indian financial year (April to March). Test purchases have their own numbers.
ALTER TABLE orders ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN invoice_fy TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN invoice_seq INTEGER NOT NULL DEFAULT 0;
-- Orders paid before invoices existed (all in December 2026)
UPDATE orders SET invoice_fy = '26-27', invoice_seq = (SELECT COUNT(*) FROM orders o WHERE o.mode = orders.mode AND o.paid_at > 0 AND (o.paid_at < orders.paid_at OR (o.paid_at = orders.paid_at AND o.id <= orders.id))) WHERE paid_at > 0;
CREATE UNIQUE INDEX orders_invoice ON orders (mode, invoice_fy, invoice_seq) WHERE invoice_seq > 0;
