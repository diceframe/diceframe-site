import type { InfoPageId, SiteLanguage } from "~/config/site";

export interface InfoSection {
  heading: string;
  /** Paragraphs rendered in order. */
  paragraphs?: string[];
  /** Optional bullet list rendered after the paragraphs. */
  points?: string[];
  /** Optional links rendered as a list after the bullets. */
  links?: Array<{ label: string; href: string }>;
}

export interface InfoPageContent {
  title: string;
  description: string;
  heading: string;
  lead: string;
  sections: InfoSection[];
}

const REPO = "https://github.com/diceframe/diceframe";
const SITE_REPO = "https://github.com/diceframe/diceframe-site";

const zh: Record<InfoPageId, InfoPageContent> = {
  about: {
    title: "关于 DiceFrame — 开源 AI 跑团平台与维护团队",
    description:
      "了解 DiceFrame 是什么、由谁维护、如何开源协作，以及项目的许可证与数据边界。",
    heading: "关于 DiceFrame",
    lead: "DiceFrame（骰框）是一个开源、自托管的 AI 跑团（TRPG）平台，由 DiceFrame Contributors 社区开发与维护。",
    sections: [
      {
        heading: "项目是什么",
        paragraphs: [
          "DiceFrame 把 AI GM、多人 WebUI、角色卡、世界书、骰子、状态追踪和群聊 Bot 放进同一场持续的线上跑团里，支持 DND 5e、COC 与自定义规则。",
          "AI 负责叙事，游戏状态由经过校验的规则引擎维护，让长战役里的数值与设定保持一致。",
        ],
      },
      {
        heading: "谁在维护",
        paragraphs: [
          "项目由开源社区 DiceFrame Contributors 维护。所有代码、文档与发布记录都公开在 GitHub，贡献者与提交历史可以直接核查。",
        ],
        links: [
          { label: "源代码仓库（GitHub）", href: REPO },
          { label: "提交与贡献者记录", href: `${REPO}/graphs/contributors` },
          { label: "版本发布记录", href: `${REPO}/releases` },
        ],
      },
      {
        heading: "许可证与数据边界",
        points: [
          "许可证：AGPL-3.0，完全开源。",
          "部署方式：自托管（Windows、Docker、Linux、NAS），不是托管的 SaaS 服务。",
          "数据：存档、配置与 API Key 都保存在你自己的设备上，项目方不收集遥测数据。",
          "模型：自带 LLM API Key，请求由你的服务器直接发往所选的模型服务商。",
        ],
      },
      {
        heading: "官网内容从哪里来",
        paragraphs: [
          "本站的使用文档实时同步自 GitHub 上的项目仓库，每个页面都标注了原文位置，可对照核实。",
        ],
      },
    ],
  },
  contact: {
    title: "联系 DiceFrame — 反馈问题与加入社区",
    description:
      "通过 GitHub Issues 或 QQ 群联系 DiceFrame 项目：反馈缺陷、提出建议、报告安全问题。",
    heading: "联系我们",
    lead: "DiceFrame 是社区项目，没有商业客服热线。下面是响应最快的几种方式。",
    sections: [
      {
        heading: "反馈问题与建议",
        paragraphs: [
          "缺陷报告、功能建议和使用问题请在 GitHub Issues 提出，便于其他用户检索与跟进。",
        ],
        links: [{ label: "GitHub Issues", href: `${REPO}/issues` }],
      },
      {
        heading: "社区交流",
        points: ["QQ 群：1060613588（玩家与部署经验交流）"],
      },
      {
        heading: "作品投稿与纪念勋章申请",
        paragraphs: [
          "如果你分享了跑团战报、创作了世界书与模组，或贡献了代码与翻译，可直接在荣誉墙页面私密提交链接与接收邮箱。",
        ],
        links: [{ label: "前往投稿与申请", href: "/honors#submit" }],
      },
      {
        heading: "安全问题",
        paragraphs: [
          "如发现安全漏洞，请不要公开发帖，使用 GitHub 的私密安全公告（Security → Report a vulnerability）提交。",
        ],
        links: [
          { label: "提交私密安全报告", href: `${REPO}/security/advisories/new` },
        ],
      },
      {
        heading: "关于本网站",
        paragraphs: [
          "官网内容错误、链接失效等问题，请在官网仓库提交 Issue 或 Pull Request。",
        ],
        links: [{ label: "官网仓库 Issues", href: `${SITE_REPO}/issues` }],
      },
    ],
  },
  privacy: {
    title: "隐私政策 — DiceFrame",
    description:
      "区分自托管 DiceFrame 主程序与官网在线荣誉服务的数据边界、公开与私有数据范围、第三方处理方及人工隐私请求流程。",
    heading: "隐私政策",
    lead: "DiceFrame 主程序是开源、自托管软件；官网同时提供可选的在线纪念荣誉服务。两者的数据处理边界相互独立，说明如下。",
    sections: [
      {
        heading: "1. 自托管主程序（本地运行）",
        paragraphs: [
          "你在自己设备上部署 DiceFrame 后，游戏存档、角色卡、API Key、聊天记录等数据全部留在你自己的基础设施中。项目方无法访问你的实例，也不收集任何遥测数据。你接入第三方大模型服务时，请求由你的服务器直接发往对应服务商，请查阅其隐私政策。",
        ],
      },
      {
        heading: "2. 官网与在线荣誉服务处理的数据",
        paragraphs: [
          "diceframe.com 不使用广告 Cookie 或第三方统计追踪脚本。当你主动使用荣誉墙、兑换码领取、找回或作品投稿功能时，我们会按最小必要原则处理以下数据：",
        ],
        points: [
          "公开数据（仅在你主动勾选公开并通过审核后）：自选署名、所获勋章、藏品编号与铭牌号（DF-xxxx）。署名仅为用户自选昵称，不代表实名认证。已撤销铭牌仅公开最小化的 holder_id 列表用于离线撤销核验，不公开署名或邮箱。",
          "私有数据（存储在私有 Cloudflare D1，不对外公开）：兑换与恢复记录、兑换码 SHA-256 哈希、自助领取加密恢复凭据、审核状态（pending/approved/rejected/private/revoked），以及用于限流和防重复领取的 IP 哈希与作品链接哈希（注意：IP 哈希仅作弱防刷去重信号，并非完全匿名）。",
          "作品投稿数据（/honors#submit）：你提交的作品链接、联系邮箱、申请类别与简短说明会发送至维护者私有 GitHub 审核仓库（diceframe/honors-ops），仅用于审核与私发兑换码。关闭 Issue 并不等同于物理删除其中内容。",
          "凭据安全提示：DFB1. 领取码与个人一次性兑换码可用于授权合并或找回铭牌，请勿公开分享或截图；全服公开活动码不能证明个人归属，也不能用于找回。",
        ],
      },
      {
        heading: "3. 第三方处理方",
        points: [
          "Cloudflare：提供官网托管、Workers、D1 数据库及标准 HTTP 访问日志。",
          "Cloudflare Turnstile：在兑换、自助领取与作品投稿入口提供人机安全验证。",
          "GitHub：维护者私有仓库用于接收荣誉署名审核与作品投稿 Issue。",
        ],
        links: [
          {
            label: "Cloudflare 隐私政策",
            href: "https://www.cloudflare.com/privacypolicy/",
          },
          {
            label: "GitHub 隐私声明",
            href: "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement",
          },
        ],
      },
      {
        heading: "4. 数据留存期限",
        points: [
          "签发账本、领取编号、防重领哈希与撤销记录：随官方荣誉服务持续保留，用于维持凭据核验、找回与撤销约束，避免编号复用与重复领取；在已签发凭据仍然有效的前提下，这些记录无法按固定周期整体清除。",
          "临时投稿记录、私有审核通知、运行日志与发码 Artifacts：按平台及运维默认保留周期定期清理。",
          "受控备份：按标准备份生命周期自然到期。",
          "你可以随时通过下方隐私联系渠道，请求隐藏或去标识化你的公开署名。",
        ],
      },
      {
        heading: "5. 隐私更正、隐藏与删除请求",
        paragraphs: [
          "荣誉系统不建立用户账号，隐私请求由维护者人工核验处理。请通过联系页面的私密渠道发起请求，切勿在公开 Issue 或群聊中贴出 DFB1. 凭据或个人兑换码。核验对铭牌的控制权后，维护者可为你隐藏或去标识化处理指定记录（保留必要的防复用占位标记，不重新分配历史编号），并同步处理关联的私有审核/投稿 Issue 与待发队列；既有备份将随生命周期自然到期。",
        ],
      },
    ],
  },
  terms: {
    title: "服务条款 — DiceFrame",
    description:
      "DiceFrame 官网使用条款与软件许可说明：AGPL-3.0 开源许可、按现状提供、自托管责任。",
    heading: "服务条款",
    lead: "使用本网站或 DiceFrame 软件，即表示你同意以下条款。",
    sections: [
      {
        heading: "软件许可",
        paragraphs: [
          "DiceFrame 软件以 AGPL-3.0 许可证发布。你可以按该许可证的条件使用、修改与分发；若通过网络向他人提供修改后的版本，需要按许可证要求公开对应源代码。",
        ],
        links: [{ label: "查看许可证全文", href: `${REPO}/blob/main/LICENSE` }],
      },
      {
        heading: "按现状提供",
        paragraphs: [
          "本网站内容与 DiceFrame 软件均“按现状”提供，不附带任何明示或默示的担保。在适用法律允许的范围内，维护者不对使用本软件造成的损失承担责任。",
        ],
      },
      {
        heading: "自托管与内容责任",
        points: [
          "你自行负责所部署实例的安全、备份与合规。",
          "你自行负责通过 DiceFrame 创作、分享的内容，以及所接入的大模型服务的使用条款与费用。",
          "请勿将本项目用于违法用途或侵害他人权益。",
        ],
      },
      {
        heading: "第三方内容与链接",
        paragraphs: [
          "本站文档同步自 GitHub，并链接到第三方网站。这些内容由其各自的所有者负责，本站不对其准确性或可用性作出保证。",
        ],
      },
      {
        heading: "条款变更",
        paragraphs: [
          "条款可能不定期更新，更新后继续使用即视为接受。最新版本以本页为准。",
        ],
      },
    ],
  },
};

const en: Record<InfoPageId, InfoPageContent> = {
  about: {
    title: "About DiceFrame — open-source AI TRPG platform and its maintainers",
    description:
      "What DiceFrame is, who maintains it, how it is developed in the open, and where its license and data boundaries lie.",
    heading: "About DiceFrame",
    lead: "DiceFrame is an open-source, self-hosted AI tabletop role-playing (TRPG) platform developed and maintained by the DiceFrame Contributors community.",
    sections: [
      {
        heading: "What the project is",
        paragraphs: [
          "DiceFrame combines an AI Game Master, a multiplayer WebUI, character sheets, lorebooks, dice, state tracking, and chat bots into one persistent online campaign, with support for DND 5e, Call of Cthulhu (COC), and custom rules.",
          "The AI narrates while a validated rules engine owns the game state, so numbers and canon stay consistent across long campaigns.",
        ],
      },
      {
        heading: "Who maintains it",
        paragraphs: [
          "The project is maintained by the open-source community DiceFrame Contributors. All code, documentation, and release history are public on GitHub, so contributors and commit history can be verified directly.",
        ],
        links: [
          { label: "Source repository (GitHub)", href: REPO },
          {
            label: "Commits and contributors",
            href: `${REPO}/graphs/contributors`,
          },
          { label: "Release history", href: `${REPO}/releases` },
        ],
      },
      {
        heading: "License and data boundaries",
        points: [
          "License: AGPL-3.0, fully open source.",
          "Hosting: self-hosted (Windows, Docker, Linux, NAS). It is not a hosted SaaS.",
          "Data: saves, configuration, and API keys stay on your own machine; the project collects no telemetry.",
          "Models: bring your own LLM API keys; requests go from your server directly to the provider you choose.",
        ],
      },
      {
        heading: "Where this site's content comes from",
        paragraphs: [
          "The documentation on this site is rendered live from the project repositories on GitHub, and every page links to its original source so you can verify it.",
        ],
      },
    ],
  },
  contact: {
    title: "Contact DiceFrame — report issues and join the community",
    description:
      "Reach the DiceFrame project through GitHub Issues or the community chat: report bugs, suggest features, or disclose security issues.",
    heading: "Contact",
    lead: "DiceFrame is a community project with no commercial support line. These are the fastest ways to reach us.",
    sections: [
      {
        heading: "Bugs and suggestions",
        paragraphs: [
          "Please file bug reports, feature requests, and usage questions on GitHub Issues so other users can find and follow them.",
        ],
        links: [{ label: "GitHub Issues", href: `${REPO}/issues` }],
      },
      {
        heading: "Community",
        points: ["QQ group: 1060613588 (players and deployment tips)"],
      },
      {
        heading: "Submissions & Commemorative Badges",
        paragraphs: [
          "Share your campaign chronicles, adventures, lorebooks, or open-source contributions privately on our Honors page to request a badge.",
        ],
        links: [{ label: "Open Submission Form", href: "/en/honors#submit" }],
      },
      {
        heading: "Security issues",
        paragraphs: [
          "If you find a vulnerability, please do not post it publicly. Use GitHub's private security advisory (Security → Report a vulnerability).",
        ],
        links: [
          {
            label: "Report a vulnerability privately",
            href: `${REPO}/security/advisories/new`,
          },
        ],
      },
      {
        heading: "About this website",
        paragraphs: [
          "For wrong content or broken links on this site, open an issue or pull request in the website repository.",
        ],
        links: [
          { label: "Website repository issues", href: `${SITE_REPO}/issues` },
        ],
      },
    ],
  },
  privacy: {
    title: "Privacy Policy — DiceFrame",
    description:
      "Data boundaries between self-hosted DiceFrame software and the official online Honors service, public vs. private data, third-party processors, and manual privacy requests.",
    heading: "Privacy Policy",
    lead: "DiceFrame software is open-source and self-hosted; this website also operates the optional official Honors service. Their data boundaries are separate and documented below.",
    sections: [
      {
        heading: "1. Self-hosted DiceFrame software",
        paragraphs: [
          "When you deploy DiceFrame on your own server, all game saves, character sheets, LLM API keys, and chat logs stay on your own infrastructure. The project has no access to your instance and collects no telemetry. Requests to third-party LLM providers go directly from your server under those providers' privacy policies.",
        ],
      },
      {
        heading: "2. Official website & online Honors service",
        paragraphs: [
          "diceframe.com uses no advertising cookies or analytics trackers. When you voluntarily use the Honors wall, code redemption, recovery, or work submission form, we process only the minimum data needed:",
        ],
        points: [
          "Public data (only if you opt in and pass review): your chosen display name, awarded badges, collector edition numbers, and plaque ID (DF-xxxx). Display names are user-chosen handles, not verified real identities. Revoked plaques are published only as a minimal holder_id list for offline revocation checks, without display names or emails.",
          "Private data (stored in private Cloudflare D1, never published): redemption and recovery records, SHA-256 hashes of codes, encrypted self-claim recovery secrets, moderation status (pending/approved/rejected/private/revoked), and SHA-256 hashes of IP addresses and submission URLs for anti-abuse deduplication (note: IP hashes are weak deduplication signals, not true anonymization).",
          "Work submissions (/honors#submit): your work URL, contact email, badge category, and optional note are sent to the maintainers' private GitHub repository (diceframe/honors-ops) solely for review and sending a redemption code. Closing a GitHub issue does not automatically erase personal data inside it.",
          "Credential safety: DFB1. badge credentials and personal redemption codes can authorize merging or recovering your plaque — never share or screenshot them publicly. Shared campaign codes cannot prove personal ownership or recover a plaque.",
        ],
      },
      {
        heading: "3. Third-party processors",
        points: [
          "Cloudflare: website hosting, Workers, D1 database, and standard HTTP access logs.",
          "Cloudflare Turnstile: bot/abuse verification on redemption, self-claim, and submission forms.",
          "GitHub: private maintainer repository receiving wall-review and work-submission issues.",
        ],
        links: [
          {
            label: "Cloudflare privacy policy",
            href: "https://www.cloudflare.com/privacypolicy/",
          },
          {
            label: "GitHub privacy statement",
            href: "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement",
          },
        ],
      },
      {
        heading: "4. Data retention",
        points: [
          "Issuance ledger, claim identifiers, anti-duplicate claim hashes, and revocation records: retained for as long as the official Honors service operates, to preserve credential verification, recovery, and revocation constraints and to prevent plaque ID reuse and duplicate claims; while issued credentials remain valid, these records cannot be cleared on a fixed schedule.",
          "Temporary submission records, private review notifications, server logs, and code-issuance artifacts: cleaned up periodically according to the platform's and the operations team's default retention cycles.",
          "Controlled backups: retained until natural expiration under the standard backup lifecycle.",
          "You may request hiding or de-identification of your public attribution at any time through the privacy contact channel described below.",
        ],
      },
      {
        heading: "5. Privacy requests (hide, correct, or delete)",
        paragraphs: [
          "Because Honors has no account system, privacy requests are handled manually by maintainers. Reach us through a private channel on the Contact page and NEVER post your DFB1. credential or personal redemption code publicly. After verifying plaque control privately, maintainers can hide or de-identify the record (keeping necessary tombstones so IDs and edition numbers are never reused) and handle associated private GitHub issues and outbox rows; historical backups expire naturally.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms of Use — DiceFrame",
    description:
      "Terms for using the DiceFrame website and software: AGPL-3.0 license, provided as-is, and self-hosting responsibilities.",
    heading: "Terms of Use",
    lead: "By using this website or the DiceFrame software, you agree to the following terms.",
    sections: [
      {
        heading: "Software license",
        paragraphs: [
          "DiceFrame is released under the AGPL-3.0 license. You may use, modify, and distribute it under that license; if you offer a modified version to others over a network, the license requires you to make the corresponding source code available.",
        ],
        links: [{ label: "Read the full license", href: `${REPO}/blob/main/LICENSE` }],
      },
      {
        heading: "Provided as-is",
        paragraphs: [
          "This website and the DiceFrame software are provided “as is” without warranties of any kind, express or implied. To the extent permitted by law, the maintainers are not liable for losses arising from their use.",
        ],
      },
      {
        heading: "Self-hosting and content responsibility",
        points: [
          "You are responsible for the security, backups, and compliance of the instance you deploy.",
          "You are responsible for content you create or share with DiceFrame, and for the terms and costs of any LLM service you connect.",
          "Do not use the project for unlawful purposes or to infringe the rights of others.",
        ],
      },
      {
        heading: "Third-party content and links",
        paragraphs: [
          "Documentation here is synced from GitHub and links to third-party sites. Those materials are the responsibility of their owners, and this site makes no guarantee of their accuracy or availability.",
        ],
      },
      {
        heading: "Changes to these terms",
        paragraphs: [
          "These terms may be updated from time to time; continued use after an update means you accept it. The current version is the one on this page.",
        ],
      },
    ],
  },
};

export const infoContent: Record<
  SiteLanguage,
  Record<InfoPageId, InfoPageContent>
> = { zh, en };
