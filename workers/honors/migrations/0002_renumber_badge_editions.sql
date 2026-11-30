-- 0002 · 为还没有序号行的旧持有者回填 badge_editions（不重排已签发序号）
--
-- 背景：序号功能上线前创建的持有者只有 badges_json、没有 badge_editions 行，
-- 既不显示也不计数。本迁移只补缺失行，保留所有已经发出的序号：新号码从该
-- 勋章当前最大序号之后接着分配，并按铭牌创建顺序（badge_holders.seq）排列。
--
-- 重要：早期草稿版的 0002 会把所有序号按 seq 全量重排，导致已签发凭据上的
-- ed 与官网不一致，只能要求持有人重新找回。重排方案已取消。如果某个库已经
-- 执行过旧版 0002，数据库里没有旧序号可以还原；worker 现在改为按 token 自身
-- 的 payload 验签，因此旧凭据仍然可以用于官网合并。
--
-- 执行前请先备份（wrangler d1 export 或时间点恢复），并先确认迁移历史：
-- 已经执行过旧版 0002 的库不要再手工重跑本文件。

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