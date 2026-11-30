-- Migration: backfill edition rows that are missing, without touching serials
-- that were already issued.
--
-- This is the idempotent companion to the rewritten 0002: databases that already
-- ran the earlier renumbering version of 0002 still get any gap repaired (the
-- statement inserts nothing when every badge already has a row), and databases
-- that apply the new 0002 first see a no-op here.
--
-- Run it only after a backup and after `wrangler d1 migrations list` shows the
-- migration history is intact. It never updates or deletes existing editions.

WITH missing AS (
  SELECT
    je.value AS badge_id,
    h.holder_id AS holder_id,
    h.issued_at AS issued_at,
    (SELECT COALESCE(MAX(e2.edition_no), 0)
       FROM badge_editions e2
      WHERE e2.badge_id = je.value) AS base_no,
    ROW_NUMBER() OVER (
      PARTITION BY je.value
      ORDER BY h.seq, h.holder_id
    ) AS rn
  FROM badge_holders h, json_each(h.badges_json) je
  WHERE h.revoked = 0
    AND json_valid(h.badges_json)
    AND je.value IS NOT NULL
    AND typeof(je.value) = 'text'
    AND NOT EXISTS (
      SELECT 1 FROM badge_editions e
      WHERE e.holder_id = h.holder_id AND e.badge_id = je.value
    )
)
INSERT INTO badge_editions (badge_id, holder_id, edition_no, awarded_at)
SELECT badge_id, holder_id, base_no + rn, issued_at FROM missing;