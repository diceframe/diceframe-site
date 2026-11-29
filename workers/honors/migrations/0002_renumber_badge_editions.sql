-- 0002 · 序号（badge_editions）全量重排 + 旧持有者回填
--
-- 背景：序号功能上线前创建的持有者只有 badges_json、没有 badge_editions 行，
-- 既不显示也不计数。本迁移一次性补齐，并把每个勋章的序号按铭牌创建顺序
-- （badge_holders.seq）全量重排：最早的铭牌持有 #1。
--
-- 注意：这是「按 seq 全量重排」方案——已发出的 DFB1. 凭据上的 ed 序号会与本
-- 迁移之后的官网序号不一致，持有人需要用个人码在官网「找回领取码」重新取回
-- 凭据。线上库执行前请先备份（wrangler d1 export 或时间点恢复）。
--
-- 步骤：
--   1. 为没有 edition 行的未注销持有者插入临时行（编号放到 1000000 段避让）；
--   2. 把现有编号整体 +2000000 腾出低位号段（逐行执行 UPDATE 时的中间状态也
--      不会撞 UNIQUE 约束：原编号落在 2000001+，临时行落在 3000001+）；
--   3. 按铭牌创建顺序为每个勋章重新分配 1..N 的最终序号。

INSERT INTO badge_editions (badge_id, holder_id, edition_no, awarded_at)
SELECT je.value, h.holder_id, 1000000 + h.seq, h.issued_at
FROM badge_holders h, json_each(h.badges_json) je
WHERE h.revoked = 0
  AND json_valid(h.badges_json)
  AND NOT EXISTS (
    SELECT 1 FROM badge_editions e
    WHERE e.holder_id = h.holder_id AND e.badge_id = je.value
  );
--> statement-breakpoint

UPDATE badge_editions SET edition_no = edition_no + 2000000;
--> statement-breakpoint

WITH ranked AS (
  SELECT e.badge_id AS badge_id,
         e.holder_id AS holder_id,
         ROW_NUMBER() OVER (
           PARTITION BY e.badge_id
           ORDER BY COALESCE(h.seq, 1000000000), e.holder_id
         ) AS rn
  FROM badge_editions e
  LEFT JOIN badge_holders h ON h.holder_id = e.holder_id
)
UPDATE badge_editions
SET edition_no = (
  SELECT r.rn
  FROM ranked r
  WHERE r.badge_id = badge_editions.badge_id AND r.holder_id = badge_editions.holder_id
)
WHERE edition_no > 2000000;
