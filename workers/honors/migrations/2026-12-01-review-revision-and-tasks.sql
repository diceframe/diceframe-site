-- Migration: monotonic review_revision and persistent honors_review_tasks (H03A).
--
-- Existing badge_holders rows receive review_revision = 1 so historical
-- approved / private / rejected / revoked plaques stay untouched and do not
-- require re-review.
--
-- honors_review_tasks binds each server-generated review task (task_id, op_id)
-- to (holder_id, review_revision, source) and backfills the trusted
-- github_issue_number once the outbox delivers the issue. It intentionally
-- stores NO email, NO submission text, NO DFB1 token, and NO private key.

ALTER TABLE badge_holders ADD COLUMN review_revision INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE honors_review_outbox ADD COLUMN review_revision INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE honors_review_outbox ADD COLUMN task_id TEXT;
--> statement-breakpoint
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
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_honors_review_tasks_holder_status
  ON honors_review_tasks(holder_id, status, review_revision DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS idx_honors_review_tasks_issue
  ON honors_review_tasks(github_issue_number)
  WHERE github_issue_number IS NOT NULL;
--> statement-breakpoint
-- Backfill minimal pending tasks for pre-existing pending holders without
-- forging historical GitHub issue numbers (legacy issues go to manual review).
INSERT OR IGNORE INTO honors_review_tasks
  (task_id, op_id, holder_id, review_revision, source, status, created_at, updated_at)
SELECT
  'legacy-' || h.holder_id || '-r' || h.review_revision,
  'legacy-' || h.holder_id || '-r' || h.review_revision,
  h.holder_id,
  h.review_revision,
  CASE
    WHEN EXISTS (SELECT 1 FROM redemption_codes c WHERE c.holder_id = h.holder_id AND c.batch = 'self_claim')
      AND NOT EXISTS (SELECT 1 FROM redemption_codes c WHERE c.holder_id = h.holder_id AND c.batch != 'self_claim')
      THEN 'self_claim'
    ELSE 'personal'
  END,
  'pending',
  h.updated_at,
  h.updated_at
FROM badge_holders h
WHERE h.wall_status = 'pending' AND h.revoked = 0;
