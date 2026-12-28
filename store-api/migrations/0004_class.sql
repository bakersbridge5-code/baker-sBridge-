-- One row for each person who registered interest in the online class. No payment is involved.
CREATE TABLE class_signups (
  phone TEXT PRIMARY KEY,                  -- digits with the country code; one person is one row
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',       -- '' | tamil | english | either
  learn TEXT NOT NULL DEFAULT '',          -- what they want to learn, in their words
  status TEXT NOT NULL DEFAULT '',         -- '' (new) | messaged | joining | attended | no
  messaged_at INTEGER NOT NULL DEFAULT 0,  -- when the admin last opened WhatsApp for them
  note TEXT NOT NULL DEFAULT '',           -- private admin note
  again_at INTEGER NOT NULL DEFAULT 0,     -- when they last sent the form again
  created_at INTEGER NOT NULL
);
CREATE INDEX class_signups_by_time ON class_signups (created_at);
