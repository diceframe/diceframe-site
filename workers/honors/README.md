# DiceFrame Honors D1 & Code Generation Tools

荣誉接口已整合在主站 `diceframe-official` Worker 的 `/badge/api/*` 下（见 `src/honors/api.ts` 与根目录 `wrangler.jsonc`），合并 PR 至 `main` 后由 Cloudflare Workers Builds 自动部署，无需维护第二个 Worker。

## 已有 Cloudflare 资源
- **D1 数据库**：`diceframe-honors`（绑定名 `HONORS_DB`）
- **加密环境变量（Worker Secrets）**：
  - `BADGE_PRIVATE_KEY`（Ed25519 签发私钥，永不过期）
  - `TURNSTILE_SECRET`（`/honors#submit` 作品投稿人机验证密钥，永不过期）
  - `GITHUB_REVIEW_TOKEN`（Fine-grained PAT，用于向私有审核仓 `diceframe/honors-ops` 创建 `[待审]` 与 `[投稿]` Issue；到期续期流程见私有仓 `README.md`）

## 日常审核、发码与 Token 续期（推荐）
日常请直接在私有运维仓 **`diceframe/honors-ops`** 操作（详细步骤见该仓库 `README.md`）：
- **审核荣誉墙署名**：在 `[待审]` Issue 评论区直接回复 `通过` / `驳回`，或贴 `approved` / `rejected` 标签；
- **一键发码**：运行 `Actions → Generate Redemption Codes`（支持个人一次性码与活动限时通用码）；
- **查看 / 补审待审铭牌**：运行 `Actions → Review Honors Submission`（`list_pending` / `approve` / `reject`）。

## 本地脚本兜底发码（可选）

```bash
node workers/honors/scripts/gen-codes.mjs --badges pioneer --count 50 --batch launch_v3
```

- 明文兑换码会保存在 `workers/honors/out/codes_*.txt`（已被 `.gitignore` 忽略，发给获奖者/渠道）；
- 哈希 SQL 保存在 `workers/honors/out/insert_*.sql`（D1 仅存 SHA-256 哈希）：
  - 在 Cloudflare 网页后台打开 **D1 → `diceframe-honors` → 控制台** 粘贴执行，或在本地执行时加 `--apply` 自动导入。

## D1 迁移（版本化）

线上库的 DDL 变更一律走 `workers/honors/migrations/`，按文件名顺序执行：

- `0001_baseline.sql`：接入迁移体系时的 `schema.sql` 快照（此后的结构变更只走后面的迁移文件，**不要**把新列补进基线：新库会先由基线建表，再由后续迁移重复加列而失败）；
- `0002_renumber_badge_editions.sql`：**只回填缺失的序号行**，不再重排已签发序号（旧序号会破坏已发出的 `DFB1.` 凭据，详见文件头）；
- `2026-11-29-flagged-and-blocked-terms.sql`：`badge_holders.flagged`、`honors_blocked_terms`、`honors_self_claims`；
- `2026-11-30-editions-backfill.sql`：可重复执行的序号补缺（给已经执行过旧版 0002 的库兜底，无缺失时不写入）；
- `2026-11-30-redeem-operations.sql`：`honors_redeem_ops`（兑换幂等 + 每次尝试独立 nonce）、`honors_claim_secrets`（自助领取码可重取）、`honors_review_outbox`（待审核通知补偿）；
- `2026-11-30-review-outbox-lease.sql`：为 `honors_review_outbox` 增加租约/重试字段（`attempts`、`next_retry_at`、`lease_until`），发送成功才删除；
- `2026-12-01-review-revision-and-tasks.sql`：为 `badge_holders` 增加单调 `review_revision`（历史行默认 `1`，不触发重新审核），为 `honors_review_outbox` 增加 `review_revision`/`task_id`，并新增持久化审核任务表 `honors_review_tasks`（绑定服务端 `task_id`/`op_id`、`holder_id`、`review_revision`、`source` 与回填的 `github_issue_number`，不含邮箱/投稿正文/DFB1/私钥）。

规则：

1. **凡是改了 `schema.sql`，必须同时新增一份迁移**（按文件名排序，例如
   `2026-11-30-<说明>.sql`），语句之间用 `--> statement-breakpoint` 分隔；
   `schema.sql` 只作为新库的完整结构参考，**不要**拿它去“初始化/修复”一个已经有数据的库。
2. 应用前先备份，并先看迁移历史和实际结构：

   ```bash
   npx wrangler d1 export HONORS_DB --remote --output honors-backup.sql
   npx wrangler d1 migrations list HONORS_DB --remote
   npx wrangler d1 execute diceframe-honors --remote --command "SELECT * FROM d1_migrations"
   npx wrangler d1 execute diceframe-honors --remote --command "PRAGMA table_info(badge_holders)"
   npx wrangler d1 execute diceframe-honors --remote --command "PRAGMA table_info(honors_self_claims)"
   npx wrangler d1 execute diceframe-honors --remote --command "SELECT name FROM sqlite_master WHERE type IN ('table','index')"
   ```
3. **接管既有库（曾经手工执行过 DDL）**：如果 `flagged` 等对象已经存在，但
   `d1_migrations` 里没有对应记录，直接 `migrations apply` 会因 `duplicate column name`
   或重复对象失败。先逐项核对：
   - 迁移文件里的每个对象都**已经**存在（列、表、索引全部对照）；
   - `d1_migrations` 的列结构（不同 wrangler 版本可能是 `id/name/applied_at`）。

   确认后把该文件名登记为已执行，再继续应用后续迁移（不要无条件忽略错误，也不要直接重跑旧版 0002）：

   ```bash
   npx wrangler d1 execute diceframe-honors --remote --command "INSERT INTO d1_migrations (name) VALUES ('2026-11-29-flagged-and-blocked-terms.sql')"
   npx wrangler d1 migrations apply HONORS_DB --remote
   ```

   若发现旧库缺少基线里的其它列/索引，`CREATE TABLE IF NOT EXISTS` 不会补列：
   用备份 + 针对性 `ALTER`/`CREATE INDEX` 手工补齐后，再按上面的方式登记。
4. 部署后核对线上结构与 `schema.sql` 一致：

   ```bash
   npx wrangler d1 execute diceframe-honors --remote --command "SELECT name FROM sqlite_master WHERE type IN ('table','index')"
   npx wrangler d1 execute diceframe-honors --remote --command "PRAGMA table_info(redemption_codes)"
   ```

> **凭据兼容**：worker 现在按 `DFB1.` token 自身的 payload 验签，序号重排、改名或
> 徽章变化都不会让旧凭据失效；但仍不要把旧版 0002 的重排逻辑重新执行一遍。
> 如果线上已经执行过旧版 0002，序号本身无法还原，建议在公告/FAQ 中说明“编号以
> 官网当前显示为准”，并确认 `2026-11-30-editions-backfill.sql` 已应用。

## 人工隐私请求处置流程（H06，无账号系统）

当用户请求隐藏、更正或删除其荣誉墙/投稿相关数据时，按以下最小人工流程执行（**绝不复用全量清库**）：

1. **接收与私密核验**：
   - 通过私密维护者渠道受理请求；**切勿要求用户在公开 Issue 或群聊中贴出 `DFB1.` 凭据或个人兑换码**。
   - 仅在私密通道核验申请人对目标铭牌（`holder_id`）或对应投稿邮箱的控制权。
2. **D1 定向处置（保留防复用 tombstone）**：
   - **默认隐藏 / 去标识化**：将 `badge_holders` 目标行设为 `is_public = 0, wall_status = 'private'`（必要时将 `display_name` 替换为脱敏占位如 `[removed]`），绝不重置 `sqlite_sequence`，绝不重排或复用历史 `holder_id` 与 `badge_editions.edition_no`。
   - **同步审核任务（若数据库已迁移 H03A 的 `honors_review_tasks` / `review_revision`）**：在同一次处置中递增 `review_revision = review_revision + 1`，并把该 `holder_id` 在 `honors_review_tasks` 中所有 `status = 'pending'` 的任务置为 `'superseded'`，避免隐私隐藏后残留孤儿待审任务。示例：

     ```sql
     UPDATE badge_holders
     SET is_public = 0,
         wall_status = 'private',
         display_name = '[removed]',
         review_revision = review_revision + 1,
         updated_at = unixepoch()
     WHERE holder_id = 'DF-0000';

     UPDATE honors_review_tasks
     SET status = 'superseded'
     WHERE holder_id = 'DF-0000' AND status = 'pending';
     ```

     若该库尚未迁移 `review_revision` 或 `honors_review_tasks`，只执行上面的 `badge_holders` 更新时去掉 `review_revision` 一行，并跳过第二条语句；**不要**为单个隐私请求临时补表。
   - **清理待发队列**：删除该 `holder_id` 在 `honors_review_outbox` 中的待发记录。
   - **撤销与删除区分**：撤销（`revoked = 1`）保留身份与历史审计记录，不等于物理删除。
3. **私有 GitHub Issue 与备份**：
   - 关闭 GitHub Issue 不等于删除其中的邮箱或投稿信息；如需清除投稿邮箱/内容，由仓库管理员编辑脱敏或永久删除对应私有 Issue。
   - 历史受控备份与 Actions Artifacts 随平台及运维默认保留周期自然到期（长期保留与临时清理的完整说明见 `PRIVACY.md` 与官网隐私页），不通过重写历史或全量清库处理单条隐私请求。
4. **审计留痕**：记录处理时间、目标 `holder_id` 与操作类型（不记录用户原始邮箱、明文兑换码或 `DFB1.`）。
