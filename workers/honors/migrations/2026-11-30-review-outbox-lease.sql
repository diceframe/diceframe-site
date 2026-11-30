-- Migration: lease/retry state for the review-notification outbox.
--
-- The original outbox row was deleted before the GitHub request, so a worker
-- that died mid-send lost the task. Delivery now leases the row, deletes it
-- only after GitHub accepted the issue, and records attempts/backoff so a
-- later replay or background drain can retry.
--
-- Existing rows get the defaults (attempts = 0, next_retry_at = 0,
-- lease_until = 0), i.e. immediately due.

ALTER TABLE honors_review_outbox ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE honors_review_outbox ADD COLUMN next_retry_at INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE honors_review_outbox ADD COLUMN lease_until INTEGER NOT NULL DEFAULT 0;