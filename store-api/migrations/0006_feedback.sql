-- What customers say about a baker. A row shows on the baker's page only when status is 'shown'.
CREATE TABLE feedback (
  id TEXT PRIMARY KEY,
  baker_id TEXT NOT NULL,
  rating INTEGER NOT NULL DEFAULT 0,       -- 1 to 5 stars; 0 = no stars were given
  body TEXT NOT NULL,                      -- the customer's own words
  item TEXT NOT NULL DEFAULT '',           -- what they ordered
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',          -- private, only the admin sees it
  source TEXT NOT NULL,                    -- site (the form on the baker's page) | admin (typed in from a message or screenshot)
  status TEXT NOT NULL DEFAULT '',         -- '' (waiting) | shown | hidden
  given_on TEXT NOT NULL,                  -- the day the customer gave it, YYYY-MM-DD in India
  created_at INTEGER NOT NULL
);
CREATE INDEX feedback_by_time ON feedback (created_at);
CREATE INDEX feedback_by_baker ON feedback (baker_id, status, given_on);
