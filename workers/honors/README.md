# DiceFrame Honors D1 & Code Generation Tools

荣誉接口已整合在主站 `diceframe-official` Worker 的 `/badge/api/*` 下（见 `src/honors/api.ts` 与根目录 `wrangler.jsonc`），合并 PR 至 `main` 后由 Cloudflare Workers Builds 自动部署，无需维护第二个 Worker。

## 已有 Cloudflare 资源
- **D1 数据库**：`diceframe-honors`（绑定名 `HONORS_DB`）
- **加密环境变量**：`BADGE_PRIVATE_KEY`（已写入 `diceframe-official` Worker Secret）

## 日常发放一次性兑换码（不触发任何重新部署）

```bash
node workers/honors/scripts/gen-codes.mjs --badges pioneer --count 50 --batch launch_v3
```

- 明文兑换码会保存在 `workers/honors/out/codes_*.txt`（已被 `.gitignore` 忽略，发给获奖者/渠道）；
- 哈希 SQL 保存在 `workers/honors/out/insert_*.sql`（D1 仅存 SHA-256 哈希）：
  - 在 Cloudflare 网页后台打开 **D1 → `diceframe-honors` → 控制台** 粘贴执行，或在本地执行时加 `--apply` 自动导入。
