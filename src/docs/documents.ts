/**
 * Documentation catalog for the GitHub-sourced help pages.
 *
 * Every entry names one document per language. The paths are the only contract
 * between this site and the source repositories, so keep them pointing at a
 * file that actually exists on `main`: a language must never read the other
 * language's file.
 *
 * The catalog doubles as the routing table (`/docs/{id}`, `/en/docs/{id}`),
 * the sitemap & llms.txt generator input, and the legacy `?doc=` redirect map.
 */

export type DocGroup = "use" | "deploy" | "extend" | "maintain";

export interface DocDefinition {
  /** Stable URL segment used by `/docs/{id}` and legacy `?doc={id}` links. */
  id: string;
  /** Repository path of the Simplified Chinese source. */
  zh: string;
  /** Repository path of the English source. */
  en: string;
  /** Navigation label per language. */
  title: { zh: string; en: string };
  /** Navigation subtitle and meta description per language. */
  description: { zh: string; en: string };
  /** Sidebar section. */
  group: DocGroup;
  /** Source repository under the `diceframe` owner. */
  repo: string;
}

export const DOC_GROUPS: readonly DocGroup[] = [
  "use",
  "deploy",
  "extend",
  "maintain",
];

export const DEFAULT_DOC_ID = "guide";

export const documents: readonly DocDefinition[] = [
  {
    id: "guide",
    zh: "docs/zh/guide.md",
    en: "docs/en/guide.md",
    title: { zh: "用户手册", en: "User guide" },
    description: {
      zh: "开第一局、多人玩法、掷骰、状态与群聊 Bot",
      en: "First session, multiplayer, dice, state, and chat bots",
    },
    group: "use",
    repo: "diceframe-content",
  },
  {
    id: "install",
    zh: "docs/zh/install.md",
    en: "docs/en/install.md",
    title: { zh: "安装与多端", en: "Installation & privacy" },
    description: {
      zh: "Windows、Android、Docker 与源码安装及数据目录",
      en: "Windows, Android, Docker, source setup, and local data privacy",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    id: "ai-settings",
    zh: "docs/zh/ai-settings.md",
    en: "docs/en/ai-settings.md",
    title: { zh: "AI 与界面设置", en: "AI & interface settings" },
    description: {
      zh: "服务商目录、模型路由、推理强度与 DF Agent 预算",
      en: "Providers, model routing, reasoning effort, and DF Agent budgets",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    id: "content-and-play",
    zh: "docs/zh/content-and-play.md",
    en: "docs/en/content-and-play.md",
    title: { zh: "内容、世界书与游玩", en: "Content, lorebooks & play" },
    description: {
      zh: "世界、资料册、角色卡、模组导入、战术场景与常见问题",
      en: "Worlds, lorebooks, character cards, module imports, tactical boards, and troubleshooting",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    id: "character-dialogue",
    zh: "docs/zh/character-dialogue.md",
    en: "docs/en/character-dialogue.md",
    title: { zh: "角色对话模式", en: "Character dialogue mode" },
    description: {
      zh: "NPC 台词气泡、人物头像管理与重复说话人合并",
      en: "Speech-bubble narration, character avatars, and duplicate speaker merging",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    id: "rules-and-dice",
    zh: "docs/zh/rules-and-dice.md",
    en: "docs/en/rules-and-dice.md",
    title: { zh: "规则与骰子", en: "Rules & dice" },
    description: {
      zh: "D&D 2024、CoC 7e、自定义规则判定与战斗扩展",
      en: "D&D 2024, CoC 7e, custom rule adjudication, and combat extensions",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    id: "run-story-and-finale",
    zh: "docs/zh/run-story-and-finale.md",
    en: "docs/en/run-story-and-finale.md",
    title: { zh: "剧情计划与结团", en: "Story plans & finales" },
    description: {
      zh: "自由局剧情计划、CoC 幕间成长、结团与角色带入",
      en: "Run story plans, CoC development, finales, and carrying characters forward",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    id: "resource-recovery",
    zh: "docs/zh/resource-recovery.md",
    en: "docs/en/resource-recovery.md",
    title: { zh: "恢复与幕间资源", en: "Resource recovery" },
    description: {
      zh: "短休长休、治疗申请、剧情奖励与幕间恢复",
      en: "Rests, healing requests, story rewards, and intermission recovery",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    id: "voice",
    zh: "docs/zh/voice.md",
    en: "docs/en/voice.md",
    title: { zh: "语音与朗读", en: "Voice & narration" },
    description: {
      zh: "内置离线 Kokoro、浏览器/Edge 朗读、GPT-SoVITS 与语音输入",
      en: "Built-in offline Kokoro, browser/Edge TTS, GPT-SoVITS, and speech input",
    },
    group: "use",
    repo: "diceframe-content",
  },
  {
    id: "plugins",
    zh: "docs/zh/plugins.md",
    en: "docs/en/plugins.md",
    title: { zh: "插件与群聊", en: "Plugins & chat bots" },
    description: {
      zh: "OneBot / QQ 群聊适配器接入、插件安装与隐私边界",
      en: "OneBot / QQ chat adapters, plugin management, and privacy boundaries",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    id: "direct-connect",
    zh: "docs/zh/direct-connect.md",
    en: "docs/en/direct-connect.md",
    title: { zh: "玩家直连（实验）", en: "Player Direct Connect" },
    description: {
      zh: "无需公网服务器的 WebRTC 一次性直连码联机",
      en: "Experimental WebRTC direct multiplayer via one-time link codes",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    // The main repository publishes English as the default README. The Chinese
    // overview therefore has to read README_zh-CN.md explicitly.
    id: "readme",
    zh: "README_zh-CN.md",
    en: "README.md",
    title: { zh: "项目总览", en: "Project overview" },
    description: {
      zh: "功能概览、快速开始、数据与项目结构",
      en: "Features, quick start, plugins, and data privacy",
    },
    group: "use",
    repo: "diceframe",
  },
  {
    id: "docker",
    zh: "docs/zh/deploy.md",
    en: "docs/en/deploy.md",
    title: { zh: "Docker 部署", en: "Docker deployment" },
    description: {
      zh: "Docker、NAS、Linux 与本地启动方式",
      en: "Docker, NAS, Linux, and local launch options",
    },
    group: "deploy",
    repo: "diceframe-content",
  },
  {
    id: "standalone",
    zh: "docs/zh/standalone-webui.md",
    en: "docs/en/standalone-webui.md",
    title: { zh: "独立部署 WebUI", en: "Standalone WebUI" },
    description: {
      zh: "静态托管、后端 HTTPS 与跨域配置",
      en: "Static hosting, backend HTTPS, and CORS setup",
    },
    group: "deploy",
    repo: "diceframe-content",
  },
  {
    id: "updater",
    zh: "docs/zh/updates.md",
    en: "docs/en/updates.md",
    title: { zh: "应用更新", en: "Application updates" },
    description: {
      zh: "主程序、前端热更新与插件的升级与回滚流程",
      en: "Updating and rolling back DiceFrame, UI bundles, and plugins",
    },
    group: "deploy",
    repo: "diceframe",
  },
  {
    id: "plugin-dev",
    zh: "docs/zh/plugin-development.md",
    en: "docs/en/plugin-development.md",
    title: { zh: "插件开发", en: "Plugin development" },
    description: {
      zh: "插件结构、能力、打包与本地测试",
      en: "Plugin structure, capabilities, packaging, and local testing",
    },
    group: "extend",
    repo: "diceframe-content",
  },
  {
    id: "content-pack-v2",
    zh: "docs/zh/content-pack-format-v2.md",
    en: "docs/en/content-pack-format-v2.md",
    title: { zh: "Content Pack V2", en: "Content Pack V2" },
    description: {
      zh: "内容包 V2 格式、资源身份、本地化 overlay 与 V1 迁移",
      en: "Content Pack V2 format, ResourceRef identity, localization, and V1 migration",
    },
    group: "extend",
    repo: "diceframe-content",
  },
  {
    id: "community-store",
    zh: "docs/zh/community-store.md",
    en: "docs/en/community-store.md",
    title: { zh: "社区集市架设指南", en: "Open a community store" },
    description: {
      zh: "架设静态或互动社区集市，发布内容包并验证订阅与更新",
      en: "Build and host a static catalog, then test subscriptions and updates",
    },
    group: "extend",
    repo: "diceframe-content",
  },
  {
    id: "plugin-registry",
    zh: "docs/zh/plugin-registry.md",
    en: "docs/en/plugin-registry.md",
    title: { zh: "插件索引与审核", en: "Plugin registry and review" },
    description: {
      zh: "插件中心投稿、审核与安全边界",
      en: "Registry submissions, review, and security boundaries",
    },
    group: "extend",
    repo: "diceframe-content",
  },
  {
    id: "bot-bridge",
    zh: "docs/zh/bot-bridge-core.md",
    en: "docs/en/bot-bridge-core.md",
    title: { zh: "Bot Bridge 核心", en: "Bot Bridge core" },
    description: {
      zh: "群聊适配器与 Web 服务之间的接口",
      en: "The interface between chat adapters and the Web service",
    },
    group: "extend",
    repo: "diceframe-content",
  },
  {
    id: "voice-pack-publishing",
    zh: "docs/zh/voice-pack-publishing.md",
    en: "docs/en/voice-pack-publishing.md",
    title: { zh: "发布音色预设（进阶）", en: "Publish voice presets (advanced)" },
    description: {
      zh: "外部 TTS 与 GPT-SoVITS 音色预设的授权、打包与投稿",
      en: "Licensing, packaging, and submission for external TTS / GPT-SoVITS presets",
    },
    group: "extend",
    repo: "diceframe-content",
  },
  {
    id: "release-notes",
    zh: "RELEASE_NOTES.md",
    en: "RELEASE_NOTES.md",
    title: { zh: "发布说明", en: "Release notes" },
    description: {
      zh: "当前版本变化与历史发布记录",
      en: "Current changes and previous release history",
    },
    group: "maintain",
    repo: "diceframe",
  },
  {
    id: "translations",
    zh: "docs/zh/translations.md",
    en: "docs/en/translations.md",
    title: { zh: "翻译维护", en: "Translation policy" },
    description: {
      zh: "官方双语与社区多语言翻译的维护与回退规则",
      en: "Official bilingual coverage, community locales, and fallback rules",
    },
    group: "maintain",
    repo: "diceframe",
  },
];

export function findDoc(id: string | undefined | null): DocDefinition | undefined {
  if (!id) return undefined;
  return documents.find((doc) => doc.id === id);
}

/** Resolve a legacy `?doc=` value (id or repo path fragment) to a catalog entry. */
export function findDocByLegacyValue(
  value: string | undefined | null,
): DocDefinition | undefined {
  if (!value) return undefined;
  const direct = findDoc(value);
  if (direct) return direct;
  return documents.find(
    (doc) => doc.zh.endsWith(value) || doc.en.endsWith(value),
  );
}
