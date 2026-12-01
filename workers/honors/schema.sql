-- DiceFrame Honors D1 schema (SQLite)
-- Redemption codes are stored exclusively as SHA-256 hex digests; plaintext codes never touch D1.

CREATE TABLE IF NOT EXISTS badge_holders (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  holder_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  badges_json TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 1,
  wall_status TEXT NOT NULL DEFAULT 'pending',
  flagged INTEGER NOT NULL DEFAULT 0,
  revoked INTEGER NOT NULL DEFAULT 0,
  review_revision INTEGER NOT NULL DEFAULT 1,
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
  max_uses INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  FOREIGN KEY (holder_id) REFERENCES badge_holders(holder_id)
);

CREATE TABLE IF NOT EXISTS badge_editions (
  badge_id TEXT NOT NULL,
  holder_id TEXT NOT NULL,
  edition_no INTEGER NOT NULL,
  awarded_at INTEGER NOT NULL,
  PRIMARY KEY (badge_id, holder_id),
  UNIQUE (badge_id, edition_no)
);

CREATE TABLE IF NOT EXISTS campaign_code_claims (
  code_hash TEXT NOT NULL,
  claimant_hash TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (code_hash, claimant_hash)
);

CREATE TABLE IF NOT EXISTS honors_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  work_url_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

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

-- Banned/suspect terms for display-name moderation. Kept PRIVATE (D1 only).
-- `kind`: 'hard' = reject outright, 'soft' = accept but flag for manual review.
CREATE TABLE IF NOT EXISTS honors_blocked_terms (
  term TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'hard',
  added_at INTEGER NOT NULL
);

-- One self-service claim per claimant (hashed IP), and used to enforce the
-- global cap / window for the configured self-claim badge.
CREATE TABLE IF NOT EXISTS honors_self_claims (
  claimant_hash TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  -- One claim per claimant *per badge*: a second self-claim badge later must not
  -- be blocked for everyone who already claimed the first one.
  PRIMARY KEY (claimant_hash, badge_id)
);

-- Idempotent redemption: one row per client-generated operation id. The row,
-- the consumed code, the plaque change and the new edition rows commit in a
-- single D1 batch, so a retry can return the same plaque instead of consuming
-- the code twice. `op_token` is a per-attempt nonce that every guarded
-- statement must match.
CREATE TABLE IF NOT EXISTS honors_redeem_ops (
  op_id TEXT PRIMARY KEY,
  op_token TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  holder_id TEXT,
  created_at INTEGER NOT NULL
);

-- Self-claim codes sealed with a key derived from the browser-generated claim
-- secret. Only the secret's SHA-256 is stored; D1 never holds the code in
-- plaintext, and a retry with the same secret can reopen it.
CREATE TABLE IF NOT EXISTS honors_claim_secrets (
  claimant_hash TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  code_cipher TEXT NOT NULL,
  code_iv TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (claimant_hash, badge_id)
);

-- Pending review notifications written in the redemption batch. The row is
-- kept until GitHub accepts the issue; lease/retry columns make a crashed or
-- failed delivery recoverable by a later replay or background drain.
CREATE TABLE IF NOT EXISTS honors_review_outbox (
  op_id TEXT PRIMARY KEY,
  holder_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  badges_json TEXT NOT NULL,
  batch TEXT NOT NULL,
  is_update INTEGER NOT NULL DEFAULT 0,
  issued_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  review_revision INTEGER NOT NULL DEFAULT 1,
  task_id TEXT
);

-- Persistent server-generated review tasks binding (holder_id, review_revision)
-- to trusted GitHub review issues (backfilled on delivery). Never stores email,
-- submission body, DFB1 token, or signing keys.
CREATE TABLE IF NOT EXISTS honors_review_tasks (
  task_id TEXT PRIMARY KEY,
  op_id TEXT NOT NULL UNIQUE,
  holder_id TEXT NOT NULL,
  review_revision INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'personal',
  status TEXT NOT NULL DEFAULT 'pending',
  github_issue_number INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  UNIQUE (holder_id, review_revision)
);

CREATE INDEX IF NOT EXISTS idx_holders_public_revoked
  ON badge_holders(is_public, revoked, seq DESC);

CREATE INDEX IF NOT EXISTS idx_holders_wall_approved
  ON badge_holders(is_public, wall_status, revoked, seq DESC);

CREATE INDEX IF NOT EXISTS idx_badge_editions_holder
  ON badge_editions(holder_id);

CREATE INDEX IF NOT EXISTS idx_codes_status_batch
  ON redemption_codes(status, batch);

CREATE INDEX IF NOT EXISTS idx_honors_redeem_ops_code
  ON honors_redeem_ops(code_hash);

CREATE UNIQUE INDEX IF NOT EXISTS idx_honors_claim_secrets_hash
  ON honors_claim_secrets(secret_hash);

CREATE INDEX IF NOT EXISTS idx_honors_submissions_ip_time
  ON honors_submissions(ip_hash, created_at);

CREATE INDEX IF NOT EXISTS idx_honors_submissions_url_time
  ON honors_submissions(work_url_hash, created_at);

CREATE INDEX IF NOT EXISTS idx_honors_submissions_time
  ON honors_submissions(created_at);

CREATE INDEX IF NOT EXISTS idx_honors_campaigns_active
  ON honors_campaigns(enabled, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_honors_review_tasks_holder_status
  ON honors_review_tasks(holder_id, status, review_revision DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_honors_review_tasks_issue
  ON honors_review_tasks(github_issue_number)
  WHERE github_issue_number IS NOT NULL;
