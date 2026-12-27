-- One row each time a customer goes from the website to a baker (WhatsApp, call or enquiry form), and what happened after.
CREATE TABLE leads (
  ref TEXT PRIMARY KEY,                    -- BB-XXXXXX, also written in the customer's WhatsApp message
  baker_id TEXT NOT NULL,
  kind TEXT NOT NULL,                      -- whatsapp | call | form
  name TEXT NOT NULL DEFAULT '',           -- name and phone are empty when the customer pressed Skip
  phone TEXT NOT NULL DEFAULT '',
  need TEXT NOT NULL DEFAULT '',
  asked_at INTEGER NOT NULL DEFAULT 0,     -- when the admin last made the "did you order?" link
  customer_says TEXT NOT NULL DEFAULT '',  -- '' | ordered | talking | no_order | no_reply
  customer_via TEXT NOT NULL DEFAULT '',   -- link (answered by the customer) | admin (written down by the admin)
  customer_at INTEGER NOT NULL DEFAULT 0,
  customer_note TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,       -- order value in rupees, as told by the customer
  baker_says TEXT NOT NULL DEFAULT '',     -- '' | ordered | no_order
  baker_amount INTEGER NOT NULL DEFAULT 0, -- order value in rupees, as told by the baker
  note TEXT NOT NULL DEFAULT '',           -- private admin note
  created_at INTEGER NOT NULL
);
CREATE INDEX leads_by_time ON leads (created_at);
