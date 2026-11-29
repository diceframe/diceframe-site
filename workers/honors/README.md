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

`schema.sql` 只描述新库的完整结构。线上库的结构变更一律放进 `workers/honors/migrations/`，按文件名顺序执行，并且**改了 `schema.sql` 就要同时新增一份迁移**（语句之间用 `--> statement-breakpoint` 分隔）。应用方式：

```bash
npx wrangler d1 migrations list HONORS_DB --remote     # 先看有哪些待执行
npx wrangler d1 migrations apply HONORS_DB --remote    # 执行前先备份
```
