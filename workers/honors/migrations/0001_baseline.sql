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

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS redemption_codes (
  code_hash TEXT PRIMARY KEY,
  badge_ids_json TEXT NOT NULL,
  batch TEXT NOT NULL DEFAULT 'default',
  status TEXT NOT NULL DEFAULT 'unused',
  holder_id TEXT,
  claimed_at INTEGER,
  created_at INTEGER NOT NULL,
  max_uses INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  FOREIGN KEY (holder_id) REFERENCES badge_holders(holder_id)
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS badge_editions (
  badge_id TEXT NOT NULL,
  holder_id TEXT NOT NULL,
  edition_no INTEGER NOT NULL,
  awarded_at INTEGER NOT NULL,
  PRIMARY KEY (badge_id, holder_id),
  UNIQUE (badge_id, edition_no)
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS campaign_code_claims (
  code_hash TEXT NOT NULL,
  claimant_hash TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (code_hash, claimant_hash)
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS honors_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  work_url_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS honors_campaigns (
  slug TEXT PRIMARY KEY,
  badge_id TEXT NOT NULL,
  code TEXT NOT NULL,
  title_zh TEXT NOT NULL,
  title_en TEXT NOT NULL,
  summary_zh TEXT NOT NULL DEFAULT '',
  summary_en TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  expires_at INTEGER,
  updated_at INTEGER NOT NULL
);

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_holders_public_revoked
  ON badge_holders(is_public, revoked, seq DESC);

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_holders_wall_approved
  ON badge_holders(is_public, wall_status, revoked, seq DESC);

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_badge_editions_holder
  ON badge_editions(holder_id);

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_codes_status_batch
  ON redemption_codes(status, batch);

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_honors_submissions_ip_time
  ON honors_submissions(ip_hash, created_at);

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_honors_submissions_url_time
  ON honors_submissions(work_url_hash, created_at);

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_honors_submissions_time
  ON honors_submissions(created_at);

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_honors_campaigns_active
  ON honors_campaigns(enabled, updated_at DESC);

--> statement-breakpoint
