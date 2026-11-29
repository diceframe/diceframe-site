-- Migration: add display-name moderation support to an EXISTING honors DB.
-- `schema.sql` only builds fresh databases (CREATE IF NOT EXISTS); databases
-- that already exist need these statements. Apply ONCE (the ALTER errors if the
-- column already exists). The `honors_blocked_terms` table stays PRIVATE (D1).

ALTER TABLE badge_holders ADD COLUMN flagged INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS honors_blocked_terms (
  term TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'hard',
  added_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS honors_self_claims (
  claimant_hash TEXT PRIMARY KEY,
  badge_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);