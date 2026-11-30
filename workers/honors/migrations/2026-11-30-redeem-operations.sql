-- Migration: idempotent redemption operations and sealed self-claim codes.
--
-- `honors_redeem_ops` makes a redemption a single replayable operation: the
-- op row, the consumed code, the plaque change and the new edition rows commit
-- in one D1 batch, and a retry with the same client-generated `redeem_id`
-- returns the same plaque instead of consuming the code again. `op_token` is a
-- per-attempt nonce: every guarded statement must match it, so a batch that
-- loses the race cannot match an op row left by a different attempt.
--
-- `honors_claim_secrets` stores the self-claim code sealed with a key derived
-- from a browser-generated secret, plus the SHA-256 of that secret. A retry
-- with the same secret returns the same code after a lost response; the
-- plaintext code never enters D1.
--
-- `honors_review_outbox` is written inside the same batch whenever a plaque
-- lands in `pending`. The notification is sent after commit and its row is
-- deleted only after GitHub accepted the issue; a replay retries a row left
-- behind, so an edition/signing failure can no longer strand a pending plaque
-- without a review issue.

CREATE TABLE IF NOT EXISTS honors_redeem_ops (
  op_id TEXT PRIMARY KEY,
  op_token TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  holder_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_honors_redeem_ops_code
  ON honors_redeem_ops(code_hash);

CREATE TABLE IF NOT EXISTS honors_claim_secrets (
  claimant_hash TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  code_cipher TEXT NOT NULL,
  code_iv TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (claimant_hash, badge_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_honors_claim_secrets_hash
  ON honors_claim_secrets(secret_hash);

CREATE TABLE IF NOT EXISTS honors_review_outbox (
  op_id TEXT PRIMARY KEY,
  holder_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  badges_json TEXT NOT NULL,
  batch TEXT NOT NULL,
  is_update INTEGER NOT NULL DEFAULT 0,
  issued_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);