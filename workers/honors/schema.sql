-- DiceFrame Honors D1 schema (SQLite)
-- Redemption codes are stored exclusively as SHA-256 hex digests; plaintext codes never touch D1.

CREATE TABLE IF NOT EXISTS badge_holders (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  holder_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  badges_json TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 1,
  wall_status TEXT NOT NULL DEFAULT 'pending',
  revoked INTEGER NOT NULL DEFAULT 0,
  issued_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS redemption_codes (
  code_hash TEXT PRIMARY KEY,
  badge_ids_json TEXT NOT NULL,
  batch TEXT NOT NULL DEFAULT 'default',
  status TEXT NOT NULL DEFAULT 'unused',
  holder_id TEXT,
  claimed_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (holder_id) REFERENCES badge_holders(holder_id)
);

CREATE INDEX IF NOT EXISTS idx_holders_public_revoked
  ON badge_holders(is_public, revoked, seq DESC);

CREATE INDEX IF NOT EXISTS idx_codes_status_batch
  ON redemption_codes(status, batch);
