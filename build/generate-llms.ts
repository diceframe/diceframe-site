/**
 * Generates public/llms.txt from the documentation catalog and site metadata so
 * AI assistants always see the exact live documentation index without manual drift.
 * Run by the `prebuild` npm script alongside generate-sitemap.ts.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { documents } from "../src/docs/documents.ts";
import {
  LATEST_RELEASE,
  SITE_PUBLISHED,
  SITE_UPDATED,
} from "../src/config/site.ts";

const HOST = "https://diceframe.com";

const zhLines = documents.map(
  (doc) => `- [${doc.title.zh}](${HOST}/docs/${doc.id})：${doc.description.zh}`,
);

const enLines = documents.map(
  (doc) => `- [${doc.title.en}](${HOST}/en/docs/${doc.id}): ${doc.description.en}`,
);

const content = `# DiceFrame

> DiceFrame is an open-source (AGPL-3.0), self-hosted AI tabletop role-playing (TRPG) platform. It connects an AI Game Master, a multiplayer WebUI, character sheets, lorebooks (world books), dice, state tracking, and QQ group-chat bots into one persistent online campaign. DiceFrame（骰框）是一个开源自托管的 AI 跑团（TRPG）平台：AI GM、多人 WebUI、角色卡、世界书、骰子与状态追踪共享同一场线上跑团。

## Core facts

- Product: DiceFrame — AI TRPG / tabletop RPG campaign platform (AI GM + engine)
- License: AGPL-3.0, fully open source
- Hosting model: self-hosted. Users deploy on their own Windows PC, Android phone, Docker, Linux, or NAS; saves, config, and API keys stay local. It is not a hosted SaaS.
- Supported rulesets: D&D 2024 / DND 5e (core SRD monsters, monster spellcasting, magic items, 2D tactical grid with Fog of War & lighting), Call of Cthulhu (CoC 7e Lite & Advanced), and freeform custom rules with editable rules, character templates, and world settings
- Key capabilities: Rebuilt 5.0 V3 interface (light/dark modes, multi-genre skins, UI bundle hot-updates); AI GM narration separated from a validated game-state engine; built-in offline Kokoro multi-voice TTS & ASR; real-time multiplayer WebUI (SSE) with Table Talk, AI-hosted seats & experimental WebRTC Direct Connect; Creator Studio & PDF module importer; lorebook keyword injection, long-campaign history compression, and semantic recall via embeddings; QQ / NapCat group-chat bridge; plugin system, third-party community stores & DF Agent
- Model access: bring your own LLM API keys
- Languages: 5 UI languages (Simplified Chinese, English, Japanese, German, Russian); Chinese & English documentation
- Source code: https://github.com/diceframe/diceframe
- Android client: https://github.com/diceframe/diceframe-android
- Documentation sources: https://github.com/diceframe/diceframe-content (docs live in the repositories; the website renders them live)
- Community: QQ group 1060613588
- Website: ${HOST} (Chinese) · ${HOST}/en (English)
- Windows download: https://github.com/diceframe/diceframe/releases/latest
- Quick start (Docker): \`docker run -d -p 9876:9876 -v ./data:/app/data ghcr.io/diceframe/diceframe:latest\` then open http://localhost:9876
- Full Context: ${HOST}/llms-full.txt

## Documentation (中文)

${zhLines.join("\n")}

## Documentation (English)

${enLines.join("\n")}

## About, contact, and policies

- [About DiceFrame](${HOST}/en/about): who maintains the project (DiceFrame Contributors), license, and data boundaries
- [Contact](${HOST}/en/contact): GitHub Issues, community chat, private security reports
- [Privacy Policy](${HOST}/en/privacy): no cookies or trackers; self-hosted data stays on your server
- [Terms of Use](${HOST}/en/terms): AGPL-3.0 license, provided as-is
- Content last updated: ${SITE_UPDATED} (first published ${SITE_PUBLISHED}; latest stable release v${LATEST_RELEASE})
`;

const target = fileURLToPath(new URL("../public/llms.txt", import.meta.url));
writeFileSync(target, content, "utf8");
console.log(`llms.txt: wrote ${documents.length} bilingual doc entries`);
