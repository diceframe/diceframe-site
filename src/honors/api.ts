/**
 * DiceFrame Honors API mounted at `/badge/api/*` on `diceframe-official`.
 *
 * - Validates display names against length, URL/domain, phone/QQ digit runs,
 *   invisible/control characters, and optional secret blocked terms.
 * - Issues offline Ed25519 credentials immediately (`DFB1.<b64url>.<sig>`).
 * - Places public wall submissions in `wall_status = 'pending'` until approved
 *   via the private organizer repository (`GITHUB_REVIEW_REPO`).
 */

import { buildSiteBadgeSvg } from "../components/honors/badgeArtwork";
import type { PublicCampaign } from "../config/honors";

export interface HonorsEnv {
  HONORS_DB?: D1DatabaseLike;
  /** PKCS#8 DER Ed25519 private key encoded as base64url (Cloudflare Secret). */
  BADGE_PRIVATE_KEY?: string;
  /** Optional Bearer token for legacy POST /badge/api/admin/codes (disabled by default unless ENABLE_LEGACY_ADMIN_API="true"). */
  ADMIN_SECRET?: string;
  /** Explicit opt-in flag ("true") required to enable legacy POST /badge/api/admin/codes. Official production minting uses private honors-ops Actions. */
  ENABLE_LEGACY_ADMIN_API?: string;
  /** Optional remote badge catalog JSON URL (e.g. from diceframe-content). */
  HONORS_CATALOG_URL?: string;
  /** Optional comma-separated blocked terms for display name filtering (Cloudflare Secret). */
  HONORS_BLOCKED_TERMS?: string;
  /** Private GitHub repo receiving pending wall-review issues, e.g. "diceframe/honors-ops". */
  GITHUB_REVIEW_REPO?: string;
  /** Fine-grained GitHub token scoped ONLY to Issues:Write on GITHUB_REVIEW_REPO (Cloudflare Secret). */
  GITHUB_REVIEW_TOKEN?: string;
  /** Cloudflare Turnstile secret key (Cloudflare Secret, never exposed to client). */
  TURNSTILE_SECRET?: string;
  /** Public Cloudflare Turnstile sitekey. */
  TURNSTILE_SITEKEY?: string;
  /** Comma-separated allowed hostnames returned by Turnstile siteverify (production must omit localhost). */
  TURNSTILE_HOSTNAMES?: string;
  /** Badge id that may be self-claimed without a code. Empty disables self-service. */
  SELF_CLAIM_BADGE?: string;
  /** Max number of self-claims for that badge (empty/0 = unlimited). */
  SELF_CLAIM_CAP?: string;
  /** Unix seconds after which the claim window closes (empty = no window). Codes already issued stay redeemable. */
  SELF_CLAIM_UNTIL?: string;
}

export interface ExecutionContextLike {
  waitUntil?(promise: Promise<unknown>): void;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<D1ResultLike<T>[]>;
}

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1ResultLike<T>>;
  run(): Promise<D1ResultLike>;
}

interface D1ResultLike<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: {
    changes?: number;
    last_row_id?: number;
  };
}

interface HolderRow {
  seq: number;
  holder_id: string;
  display_name: string;
  badges_json: string;
  is_public: number;
  wall_status?: string;
  revoked: number;
  issued_at: number;
  updated_at: number;
}

interface CodeRow {
  code_hash: string;
  badge_ids_json: string;
  batch: string;
  status: string;
  holder_id: string | null;
  claimed_at: number | null;
  max_uses?: number;
  used_count?: number;
  expires_at?: number | null;
}

interface BadgeCatalogEntry {
  id: string;
  category?: string;
  shape: string;
  wall_mode: "listed" | "counter";
  theme: string;
  craft?: Record<string, string>;
  name: Record<string, string>;
  subtitle?: Record<string, string>;
  description?: Record<string, string>;
  obtain_hint?: Record<string, string>;
  image_url?: string;
  mask_url?: string;
}

const TOKEN_PREFIX = "DFB1";
const MAX_DISPLAY_NAME_CHARS = 20;
const BADGE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
// Badges whose artwork ships inside the desktop client: the client renders these
// locally (offline-friendly), so the API must not override them with an image URL.
// Any badge NOT listed here gets a server-rendered `/badge/badges/<id>.svg`, which
// the client already displays via <img>, so new badges need no client code change.
const CLIENT_LOCAL_ARTWORK = new Set([
  "pioneer",
  "world_weaver",
  "chronicler",
  "arcane_forger",
  "voyage_mark",
  "core_dev",
  "lantern_keeper",
  "bug_hunter",
]);
const HOLDER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

// eslint-disable-next-line no-control-regex
const CONTROL_OR_INVISIBLE_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const URL_OR_DOMAIN_RE =
  /(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|cn|net|org|io|top|xyz|cc|tv|me|gg|app|dev|site|shop|vip|info|biz|co|uk|jp|ru|de)\b)/i;
const LONG_DIGIT_RUN_RE = /\d{7,}/;
const CONTACT_HANDLE_RE = /@|\b(?:vx|wechat|wx|qq|tg|telegram)\s*[:：]?\s*[a-z0-9_-]{4,}/i;

const BUILTIN_CATALOG: readonly BadgeCatalogEntry[] = [
  {
    id: "pioneer",
    category: "milestone",
    shape: "shield",
    wall_mode: "listed",
    theme: "starlight",
    craft: { "zh-CN": "星尘深蓝珐琅 × 拉丝香槟金", en: "Starlight Enamel × Brushed Gold" },
    name: { "zh-CN": "先驱者", en: "Pioneer" },
    subtitle: { "zh-CN": "早期启航限量纪念", en: "Early Voyage Edition" },
    description: {
      "zh-CN": "授予早期参与公测、反馈关键体验并陪伴 DiceFrame 启航的限量冒险者。",
      en: "Awarded to early adventurers who tested milestones and helped launch DiceFrame.",
    },
    obtain_hint: {
      "zh-CN": "参与早期公测、大版本启航活动或官方限量纪念抽奖获得。",
      en: "Earned via early testing, major launch events, or limited giveaways.",
    },
  },
  {
    id: "world_weaver",
    category: "creation",
    shape: "coin",
    wall_mode: "listed",
    theme: "celestial",
    craft: { "zh-CN": "星穹深蓝釉环 × 浮雕古金", en: "Celestial Ring × Relief Gold" },
    name: { "zh-CN": "世界编织者", en: "World Weaver" },
    subtitle: { "zh-CN": "模组与世界观创作奖", en: "World & Adventure Award" },
    description: {
      "zh-CN": "授予模组与世界观创作活动获奖者，以及优质世界书与设定集作者。",
      en: "Awarded to adventure contest winners and creators of memorable worlds and lorebooks.",
    },
    obtain_hint: {
      "zh-CN": "参与模组/世界观创作征集活动，或分享优质开源世界书与设定集获得。",
      en: "Earned by winning world/adventure contests or publishing featured lorebooks.",
    },
  },
  {
    id: "chronicler",
    category: "creation",
    shape: "wax-seal",
    wall_mode: "listed",
    theme: "crimson",
    craft: { "zh-CN": "绯红火漆浮雕 × 烫金印纹", en: "Crimson Wax Seal × Gilded Crest" },
    name: { "zh-CN": "吟游诗人", en: "Chronicler" },
    subtitle: { "zh-CN": "精彩战报与二创精选", en: "Featured Campaign Chronicle" },
    description: {
      "zh-CN": "授予分享精彩跑团战报、创意二创与深度攻略的社区记录者。",
      en: "Awarded to storytellers sharing campaign chronicles, guides, and creative works.",
    },
    obtain_hint: {
      "zh-CN": "在社区分享精彩跑团战报、深度教程或精选二创作品获得。",
      en: "Earned by sharing featured campaign chronicles, guides, or fan creations.",
    },
  },
  {
    id: "arcane_forger",
    category: "community",
    shape: "hexagon",
    wall_mode: "listed",
    theme: "jade",
    craft: { "zh-CN": "秘林翡翠珐琅 × 雅致铂香槟", en: "Jade Enamel × Platinum Champagne" },
    name: { "zh-CN": "工坊匠人", en: "Arcane Forger" },
    subtitle: { "zh-CN": "代码、翻译与插件共建", en: "Code, Translation & Plugins" },
    description: {
      "zh-CN": "授予为 DiceFrame 贡献代码、多语言翻译、社区插件或关键缺陷定位的共建者。",
      en: "Awarded to contributors of code, translations, plugins, and critical bug reports.",
    },
    obtain_hint: {
      "zh-CN": "向仓库贡献代码 PR、维护多语言翻译、开发社区插件或定位关键缺陷获得。",
      en: "Earned through merged PRs, translations, community plugins, or critical bug reports.",
    },
  },
  {
    id: "bug_hunter",
    category: "community",
    shape: "hexagon",
    wall_mode: "listed",
    theme: "verdigris",
    craft: { "zh-CN": "冷翠青铜珐琅 × 复古锻铜", en: "Verdigris Enamel × Forged Bronze" },
    name: { "zh-CN": "捉虫人", en: "Bug Hunter" },
    subtitle: { "zh-CN": "问题反馈与缺陷排查", en: "Bug Reports & Issue Triage" },
    description: {
      "zh-CN": "授予细心发现并反馈有效 Bug、协助复现与定位问题，守护 DiceFrame 稳定运行的社区侦查者。",
      en: "Awarded to keen-eyed reporters who uncover bugs, verify reproductions, and help keep DiceFrame rock-solid.",
    },
    obtain_hint: {
      "zh-CN": "通过 GitHub Issues 或社区渠道提交有效 Bug 反馈、复现步骤或关键体验问题定位获得。",
      en: "Earned by filing actionable bug reports, clear repro steps, or key issue diagnoses on GitHub or in the community.",
    },
  },
  {
    id: "stargazer",
    category: "community",
    shape: "star",
    wall_mode: "counter",
    theme: "solaris",
    craft: { "zh-CN": "星夜蓝金珐琅 × 耀金星辉", en: "Starry Indigo Enamel × Radiant Gold" },
    name: { "zh-CN": "点星人", en: "Stargazer" },
    subtitle: { "zh-CN": "GitHub Star 纪念章", en: "GitHub Star Tribute" },
    description: {
      "zh-CN": "授予在 GitHub 为 DiceFrame 点亮 Star、助力开源桌游引擎被更多人看见的星光同行者。",
      en: "Awarded to supporters who star DiceFrame on GitHub and help more tabletop players discover the project.",
    },
    obtain_hint: {
      "zh-CN": "在官网荣誉殿堂点击前往 GitHub 仓库首页点亮 Star，即可解锁公开兑换码并免费领取。",
      en: "Click the GitHub Star button on the Honors page to visit the repository and unlock the public redemption code.",
    },
  },
  {
    id: "voyage_mark",
    category: "milestone",
    shape: "compass",
    wall_mode: "counter",
    theme: "bronze",
    craft: { "zh-CN": "古铜星辰罗盘 × 哑光精钢", en: "Antique Bronze × Brushed Steel" },
    name: { "zh-CN": "启航印记", en: "Voyage Mark" },
    subtitle: { "zh-CN": "全服活动纪念章", en: "Community Milestone Mark" },
    description: {
      "zh-CN": "全服活动纪念印记：个人点亮专属编号并收藏于陈列柜，社区荣誉墙汇总展示点亮总人数。",
      en: "Community-wide milestone mark with a personal serial number; counted in aggregate on the wall.",
    },
    obtain_hint: {
      "zh-CN": "参与官方大版本发布或全服庆典纪念活动即可领取。",
      en: "Claimable during major release celebrations and community milestone events.",
    },
  },
  {
    id: "core_dev",
    category: "tribute",
    shape: "octagon",
    wall_mode: "listed",
    theme: "amethyst",
    craft: { "zh-CN": "曜石紫罗兰珐琅 × 浮雕耀金", en: "Obsidian Amethyst Enamel × Relief Gold" },
    name: { "zh-CN": "核心开发者", en: "Core Developer" },
    subtitle: { "zh-CN": "核心架构与长期维护", en: "Core Architecture & Maintainer" },
    description: {
      "zh-CN": "授予主导 DiceFrame 核心架构、引擎研发与长期版本维护的官方核心开发者。",
      en: "Awarded to core maintainers leading DiceFrame's architecture, engine engineering, and releases.",
    },
    obtain_hint: {
      "zh-CN": "由 DiceFrame 官方授予项目核心开发与维护成员。",
      en: "Awarded directly to core DiceFrame maintainers and lead developers.",
    },
  },
  {
    id: "lantern_keeper",
    category: "tribute",
    shape: "diamond",
    wall_mode: "listed",
    theme: "lantern",
    craft: { "zh-CN": "酒红琥珀星尘珐琅 × 温润玫瑰金", en: "Amber Crimson Enamel × Rose Gold" },
    name: { "zh-CN": "提灯人", en: "Lantern Keeper" },
    subtitle: { "zh-CN": "项目赞助与长明守护", en: "Project Patron & Sponsor" },
    description: {
      "zh-CN": "授予慷慨赞助服务器、研发与社区运营，为 DiceFrame 旅途点亮长明灯的特别支持者。",
      en: "Awarded to generous sponsors supporting DiceFrame's infrastructure, development, and community.",
    },
    obtain_hint: {
      "zh-CN": "通过官方赞助渠道支持 DiceFrame 持续开发与运营即可获赠。",
      en: "Awarded to sponsors who support DiceFrame's ongoing development and hosting.",
    },
  },
];

function b64urlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64urlDecode(text: string): Uint8Array {
  const cleaned = text.trim().replace(/-/g, "+").replace(/_/g, "/");
  const pad = cleaned.length % 4 === 0 ? "" : "=".repeat(4 - (cleaned.length % 4));
  const binary = atob(cleaned + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

function validateDisplayName(
  raw: unknown,
  blockedTermsCsv?: string,
): { ok: true; value: string } | { ok: false; code: string; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, code: "invalid_name", error: "Display name is required." };
  }
  const cleaned = raw.replace(CONTROL_OR_INVISIBLE_RE, "").replace(/\s+/g, " ").trim();
  const charCount = Array.from(cleaned).length;
  if (charCount < 1 || charCount > MAX_DISPLAY_NAME_CHARS) {
    return {
      ok: false,
      code: "invalid_name_length",
      error: `Display name must be between 1 and ${MAX_DISPLAY_NAME_CHARS} characters.`,
    };
  }
  if (URL_OR_DOMAIN_RE.test(cleaned)) {
    return {
      ok: false,
      code: "name_contains_url",
      error: "Display name cannot contain URLs or domain names.",
    };
  }
  if (LONG_DIGIT_RUN_RE.test(cleaned) || CONTACT_HANDLE_RE.test(cleaned)) {
    return {
      ok: false,
      code: "name_contains_contact",
      error: "Display name cannot contain contact handles or long numeric IDs.",
    };
  }
  if (blockedTermsCsv) {
    const folded = cleaned.toLowerCase().replace(/\s+/g, "");
    const terms = blockedTermsCsv
      .split(",")
      .map((item) => item.trim().toLowerCase().replace(/\s+/g, ""))
      .filter(Boolean);
    if (terms.some((term) => folded.includes(term))) {
      return {
        ok: false,
        code: "name_not_allowed",
        error: "Display name contains unsupported wording. Please choose another name.",
      };
    }
  }
  return { ok: true, value: cleaned };
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeEditions(ed?: Record<string, number>): Record<string, number> | undefined {
  if (!ed) return undefined;
  const keys = Object.keys(ed)
    .filter((k) => BADGE_ID_RE.test(k) && Number.isInteger(ed[k]) && ed[k] > 0)
    .sort();
  if (!keys.length) return undefined;
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = ed[k];
  return out;
}

function canonicalPayloadJson(payload: {
  id: string;
  name: string;
  badges: string[];
  iat: number;
  ed?: Record<string, number>;
}): string {
  const ed = normalizeEditions(payload.ed);
  if (ed) {
    return JSON.stringify({
      badges: payload.badges,
      ed,
      iat: payload.iat,
      id: payload.id,
      name: payload.name,
    });
  }
  return JSON.stringify({
    badges: payload.badges,
    iat: payload.iat,
    id: payload.id,
    name: payload.name,
  });
}

async function signToken(
  payload: { id: string; name: string; badges: string[]; iat: number; ed?: Record<string, number> },
  privateKeyB64Url: string,
): Promise<string> {
  const keyBytes = b64urlDecode(privateKeyB64Url);
  const key = await crypto.subtle.importKey(
    "pkcs8",
    keyBytes.buffer as ArrayBuffer,
    { name: "Ed25519" },
    false,
    ["sign"],
  );
  const payloadBytes = new TextEncoder().encode(canonicalPayloadJson(payload));
  const payloadSegment = b64urlEncode(payloadBytes);
  const signingInput = new TextEncoder().encode(`${TOKEN_PREFIX}.${payloadSegment}`);
  const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", key, signingInput));
  return `${TOKEN_PREFIX}.${payloadSegment}.${b64urlEncode(signature)}`;
}

/** Constant-time comparison for equal-length byte strings. */
function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

interface BadgeTokenPayload {
  id: string;
  name: string;
  badges: string[];
  iat: number;
  ed?: Record<string, number>;
}

/**
 * Verify a `DFB1.` credential without trusting the current database state.
 *
 * Ed25519 signatures are deterministic, so re-signing the exact payload
 * segment reproduces the signature that was issued with it. A match proves the
 * private key signed this token, and the token's `id` is therefore an identity
 * claim we can check against `badge_holders`. Verifying the token's own payload
 * (instead of re-signing whatever the database holds now) keeps credentials
 * issued before a serial renumber, a rename or a badge change usable.
 */
async function verifyBadgeToken(
  token: string,
  privateKeyB64Url: string,
): Promise<BadgeTokenPayload | null> {
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) return null;
  const payloadSegment = parts[1] || "";
  let parsed: Record<string, unknown>;
  try {
    const json = JSON.parse(new TextDecoder().decode(b64urlDecode(payloadSegment)));
    if (!json || typeof json !== "object" || Array.isArray(json)) return null;
    parsed = json as Record<string, unknown>;
  } catch {
    return null;
  }

  const id = typeof parsed.id === "string" ? parsed.id.trim() : "";
  if (!HOLDER_ID_RE.test(id)) return null;
  if (typeof parsed.name !== "string") return null;
  if (!Array.isArray(parsed.badges)) return null;
  if (!parsed.badges.every((badge) => typeof badge === "string" && BADGE_ID_RE.test(badge))) return null;
  if (!Number.isInteger(parsed.iat)) return null;

  let signature: Uint8Array;
  try {
    signature = b64urlDecode(parts[2]);
  } catch {
    return null;
  }

  try {
    const key = await crypto.subtle.importKey(
      "pkcs8",
      b64urlDecode(privateKeyB64Url).buffer as ArrayBuffer,
      { name: "Ed25519" },
      false,
      ["sign"],
    );
    const signingInput = new TextEncoder().encode(`${TOKEN_PREFIX}.${payloadSegment}`);
    const expected = new Uint8Array(await crypto.subtle.sign("Ed25519", key, signingInput));
    if (!bytesEqual(signature, expected)) return null;
  } catch {
    return null;
  }

  const edRaw = parsed.ed;
  const ed =
    edRaw && typeof edRaw === "object" && !Array.isArray(edRaw)
      ? normalizeEditions(edRaw as Record<string, number>)
      : undefined;
  return {
    id,
    name: parsed.name,
    badges: parsed.badges as string[],
    iat: parsed.iat as number,
    ...(ed ? { ed } : {}),
  };
}

// ---------------------------------------------------------------------------
// Self-claim re-fetch: the browser generates the claim secret, the server
// stores the code sealed with a key derived from it. A retry with the same
// secret can therefore return the same code even after a lost response, and a
// leaked database dump never exposes plaintext codes.
// ---------------------------------------------------------------------------

const CLAIM_SECRET_RE = /^[A-Za-z0-9_-]{16,128}$/;

function normalizeClaimSecret(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const secret = raw.trim();
  return CLAIM_SECRET_RE.test(secret) ? secret : "";
}

function newClaimSecret(): string {
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(32)));
}

async function claimSecretHash(secret: string): Promise<string> {
  return sha256Hex(`claim-secret:${secret}`);
}

async function claimCipherKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`diceframe-claim:${secret}`),
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function sealClaimCode(secret: string, code: string): Promise<{ cipher: string; iv: string }> {
  const key = await claimCipherKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as unknown as BufferSource },
    key,
    new TextEncoder().encode(code),
  );
  return { cipher: b64urlEncode(new Uint8Array(sealed)), iv: b64urlEncode(iv) };
}

async function openClaimCode(secret: string, cipher: string, iv: string): Promise<string | null> {
  try {
    const key = await claimCipherKey(secret);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64urlDecode(iv) as unknown as BufferSource },
      key,
      b64urlDecode(cipher) as unknown as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

/** Raised when an edition serial cannot be allocated; callers answer 503. */
class EditionUnavailableError extends Error {}

async function loadHolderEditions(
  db: D1DatabaseLike,
  holderId: string,
): Promise<Record<string, number>> {
  try {
    const res = await db
      .prepare("SELECT badge_id, edition_no FROM badge_editions WHERE holder_id = ?")
      .bind(holderId)
      .all<{ badge_id: string; edition_no: number }>();
    const out: Record<string, number> = {};
    for (const row of res.results || []) {
      if (row.badge_id && Number(row.edition_no) > 0) {
        out[row.badge_id] = Number(row.edition_no);
      }
    }
    return out;
  } catch (exc) {
    // A missing table/column must not silently mint serial-less credentials.
    console.error(`[honors] failed to load editions for holder ${holderId}`, exc);
    return {};
  }
}

async function ensureHolderEditions(
  db: D1DatabaseLike,
  holderId: string,
  badges: string[],
  now: number,
): Promise<Record<string, number>> {
  const existing = await loadHolderEditions(db, holderId);
  for (const bid of badges) {
    if (existing[bid]) continue;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const maxRow = await db
        .prepare("SELECT COALESCE(MAX(edition_no), 0) AS max_ed FROM badge_editions WHERE badge_id = ?")
        .bind(bid)
        .first<{ max_ed: number }>();
      const nextEd = Number(maxRow?.max_ed || 0) + 1;
      try {
        await db
          .prepare(
            "INSERT INTO badge_editions (badge_id, holder_id, edition_no, awarded_at) VALUES (?, ?, ?, ?)",
          )
          .bind(bid, holderId, nextEd, now)
          .run();
        existing[bid] = nextEd;
        break;
      } catch (exc) {
        console.error(
          `[honors] edition insert conflict badge=${bid} holder=${holderId} attempt=${attempt + 1}`,
          exc,
        );
        const recheck = await loadHolderEditions(db, holderId);
        if (recheck[bid]) {
          existing[bid] = recheck[bid];
          break;
        }
      }
    }
    if (!existing[bid]) {
      // Retries exhausted: fail loudly so redeem/recover answer 503 instead of
      // issuing a credential whose serial is missing.
      throw new EditionUnavailableError(
        `could not allocate an edition serial for badge ${bid} (holder ${holderId})`,
      );
    }
  }
  return existing;
}

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

async function loadCatalog(env: HonorsEnv): Promise<BadgeCatalogEntry[]> {
  const base = BUILTIN_CATALOG.map((item) => ({ ...item }));
  const url = (env.HONORS_CATALOG_URL || "").trim();
  if (!url) return base;
  try {
    const res = await fetch(url, { cf: { cacheTtl: 1800, cacheEverything: true } } as RequestInit);
    if (!res.ok) return base;
    const remote = (await res.json()) as unknown;
    if (!Array.isArray(remote)) return base;
    const map = new Map<string, BadgeCatalogEntry>(base.map((b) => [b.id, b]));
    const order = base.map((b) => b.id);
    for (const item of remote) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Partial<BadgeCatalogEntry>;
      const id = typeof entry.id === "string" ? entry.id.trim() : "";
      if (!BADGE_ID_RE.test(id)) continue;
      if (!map.has(id)) order.push(id);
      map.set(id, {
        ...(map.get(id) ?? {
          id,
          shape: "coin",
          wall_mode: "listed" as const,
          theme: "starlight",
          name: { "zh-CN": id, en: id },
        }),
        ...entry,
        id,
      });
    }
    return order.map((id) => map.get(id)!);
  } catch {
    return base;
  }
}

function dedupeBadges(lists: string[][]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    for (const item of list) {
      const id = String(item || "").trim();
      if (BADGE_ID_RE.test(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

function generateReadableCode(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let chars = "";
  for (let i = 0; i < bytes.length; i += 1) {
    chars += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `DF-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

/**
 * Escape user-supplied text before embedding it into a GitHub Issue title/body
 * so it is strictly display data and cannot inject Markdown, HTML comments,
 * control markers, or `@mentions`.
 */
function sanitizeIssueDisplayText(raw: string): string {
  return String(raw || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/<!--|-->/g, "")
    .replace(/@/g, "@\u200B")
    .replace(/[\\`*_{}[\]()#+\-.!<>|]/g, "\\$&")
    .trim();
}

function sanitizeIssueTitleText(raw: string): string {
  return String(raw || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/<!--|-->/g, "")
    .replace(/@/g, "@\u200B")
    .trim();
}

/**
 * Escape a server-side value embedded inside a Markdown code span. Unlike a
 * display name, this value is not user-authored, but it is still stored data
 * (the redemption batch label) and must not be able to break out of the code
 * span, start a new line, or close an HTML comment in the issue body.
 */
function sanitizeIssueInlineCode(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/`/g, "'")
    .replace(/<!--|-->/g, "")
    .trim();
}

async function notifyPrivateReviewIssue(
  env: HonorsEnv,
  info: {
    holderId: string;
    displayName: string;
    badges: string[];
    batch: string;
    isUpdate: boolean;
    issuedAt?: number;
    opId?: string;
    reviewRevision?: number;
    taskId?: string | null;
    /** True when the caller persists a task that must be bound to the issue number. */
    requireIssueNumber?: boolean;
  },
): Promise<{ delivered: boolean; issueNumber: number | null }> {
  const repo = (env.GITHUB_REVIEW_REPO || "").trim();
  const token = (env.GITHUB_REVIEW_TOKEN || "").trim();
  // Without a review repository there is nowhere to send it; treat the outbox
  // row as handled instead of retrying forever.
  if (!repo || !token) return { delivered: true, issueNumber: null };

  const safeTitleName = sanitizeIssueTitleText(info.displayName);
  const safeBodyName = sanitizeIssueDisplayText(info.displayName);
  const title = `[待审] ${info.holderId} · ${safeTitleName}`;
  const reviewRevision = Number.isInteger(info.reviewRevision) && (info.reviewRevision as number) > 0
    ? (info.reviewRevision as number)
    : 1;
  const structuredMarker = info.opId
    ? `<!-- honors-review-v1:${JSON.stringify({
        task_id: info.taskId || info.opId,
        op_id: info.opId,
        holder_id: info.holderId,
        review_revision: reviewRevision,
      })} -->`
    : "";

  const body = [
    "### 荣誉墙署名待审核",
    "",
    `- **holder_id**: \`${info.holderId}\``,
    `- **review_revision**: \`${reviewRevision}\``,
    `- **display_name**: ${safeBodyName}`,
    `- **badges**: \`${info.badges.join(", ")}\``,
    `- **batch**: \`${sanitizeIssueInlineCode(info.batch)}\``,
    `- **type**: ${info.isUpdate ? "合并/更新铭牌" : "首次兑换"}`,
    ...(info.issuedAt ? [`- **issued_at**: \`${info.issuedAt}\``] : []),
    ...(info.opId
      ? [
          `- **op_id**: \`${info.opId}\``,
          ...(info.taskId ? [`- **task_id**: \`${info.taskId}\``] : []),
          "",
          structuredMarker,
          `<!-- honors-op:${info.opId} -->`,
        ]
      : []),
    "",
    "---",
    "- 评论区回复 **`通过`**（或 `approved`），或给本 Issue 打上 **`approved`** 标签 → 自动审核通过并公开上墙，随后自动关闭 Issue。",
    "- 评论区回复 **`驳回`**（或 `rejected`），或打上 **`rejected`** 标签 / 直接关闭 → 驳回，不会展示在公开荣誉墙。",
  ].join("\n");

  const ghHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "diceframe-honors-worker",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  // A worker that died after GitHub created the issue but before deleting the
  // outbox row must not create a duplicate. The stable marker lets the next
  // attempt find the existing issue and backfill its trusted issue number.
  if (info.opId) {
    try {
      const query = encodeURIComponent(`repo:${repo} is:issue in:body "honors-op:${info.opId}"`);
      const found = await fetch(`https://api.github.com/search/issues?q=${query}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "diceframe-honors-worker",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
      if (found.ok) {
        const json = (await found.json()) as {
          total_count?: number;
          items?: Array<{ number?: number; pull_request?: unknown }>;
        };
        if (Number(json.total_count || 0) > 0) {
          const matched = Array.isArray(json.items)
            ? json.items.find((item) => !item?.pull_request && Number.isInteger(item?.number) && (item.number as number) > 0)
            : null;
          if (matched) {
            return { delivered: true, issueNumber: matched.number as number };
          }
          // A stale/reused marker with an unparseable item must not be treated
          // as "already delivered": without a trusted issue number the task can
          // never be bound, so the outbox row is kept for a later retry.
          return info.requireIssueNumber
            ? { delivered: false, issueNumber: null }
            : { delivered: true, issueNumber: null };
        }
      }
    } catch {
      // Best effort; proceed to create rather than drop the notification.
    }
  }

  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify({
        title,
        body,
        labels: ["pending"],
      }),
    });
    if (!res.ok) return { delivered: false, issueNumber: null };
    let issueNumber: number | null = null;
    try {
      const created = (await res.json()) as { number?: number };
      if (Number.isInteger(created?.number) && (created.number as number) > 0) {
        issueNumber = created.number as number;
      }
    } catch {
      issueNumber = null;
    }
    if (info.requireIssueNumber && issueNumber === null) {
      // GitHub accepted the issue but the response carried no usable number.
      // Keep the outbox row so the next attempt finds the issue via its stable
      // marker and backfills the trusted number instead of silently unbinding.
      return { delivered: false, issueNumber: null };
    }
    return { delivered: true, issueNumber };
  } catch {
    // The outbox row stays and a replay/drain retries the notification.
    return { delivered: false, issueNumber: null };
  }
}

interface ReviewOutboxRow {
  op_id: string;
  holder_id: string;
  display_name: string;
  badges_json: string;
  batch: string;
  is_update: number;
  issued_at: number;
  created_at: number;
  attempts: number;
  next_retry_at: number;
  lease_until: number;
  review_revision?: number;
  task_id?: string | null;
}

const REVIEW_OUTBOX_LEASE_SECONDS = 90;

/**
 * Resolve whether an outbox row still belongs to a pending review task. A
 * superseded/approved/rejected revision (or a row whose task no longer exists)
 * must not create a GitHub issue: the review is already over.
 */
async function reviewOutboxTaskIsPending(
  db: D1DatabaseLike,
  row: ReviewOutboxRow,
): Promise<boolean> {
  const taskId = typeof row.task_id === "string" ? row.task_id.trim() : "";
  const task = taskId
    ? await db
        .prepare("SELECT status FROM honors_review_tasks WHERE task_id = ?")
        .bind(taskId)
        .first<{ status: string }>()
    : await db
        .prepare(
          "SELECT status FROM honors_review_tasks WHERE holder_id = ? AND review_revision = ?",
        )
        .bind(row.holder_id, Number(row.review_revision || 1))
        .first<{ status: string }>();
  return task?.status === "pending";
}

/** Keep an outbox row for a later drain after a failed or incomplete delivery. */
async function scheduleReviewOutboxRetry(
  env: HonorsEnv,
  opId: string,
  attempts: number,
  now: number,
): Promise<void> {
  if (!env.HONORS_DB) return;
  const backoff = Math.min(60 * 2 ** Math.min(attempts - 1, 6), 3600);
  try {
    await env.HONORS_DB.prepare(
      "UPDATE honors_review_outbox SET lease_until = 0, next_retry_at = ? WHERE op_id = ?",
    )
      .bind(now + backoff, opId)
      .run();
  } catch (exc) {
    console.error(`[honors] could not schedule review outbox retry ${opId}`, exc);
  }
}

/**
 * Deliver the review notification for one operation. The row is leased before
 * the network call and deleted only after GitHub accepted the issue; a failure
 * records attempts/backoff instead of dropping the row. A worker crash leaves
 * the lease behind, which a later replay or drain reclaims after it expires.
 *
 * `force` is used when the holder is waiting on a replay and should not be held
 * back by the retry backoff; the lease is still respected so two attempts do
 * not send at the same time.
 */
async function flushReviewOutbox(
  env: HonorsEnv,
  opId: string,
  { force = true }: { force?: boolean } = {},
): Promise<void> {
  if (!env.HONORS_DB || !opId) return;
  const now = Math.floor(Date.now() / 1000);
  let row: ReviewOutboxRow | null = null;
  const supportsTasks = await holderSupportsReviewTasks(env.HONORS_DB);
  try {
    const selectCols = supportsTasks
      ? "op_id, holder_id, display_name, badges_json, batch, is_update, issued_at, created_at, attempts, next_retry_at, lease_until, review_revision, task_id"
      : "op_id, holder_id, display_name, badges_json, batch, is_update, issued_at, created_at, attempts, next_retry_at, lease_until";
    row = await env.HONORS_DB.prepare(
      `SELECT ${selectCols} FROM honors_review_outbox WHERE op_id = ?`,
    )
      .bind(opId)
      .first<ReviewOutboxRow>();
  } catch (exc) {
    console.error(`[honors] could not read review outbox for ${opId}`, exc);
    return;
  }
  if (!row) return;

  // A queued notification can outlive its review revision (the holder renamed
  // again, went private, or a reviewer already resolved it). Re-check the task
  // before sending so a stale issue is never created; the row is dropped
  // because the revision it represents can never become current again.
  if (supportsTasks) {
    let taskPending: boolean;
    try {
      taskPending = await reviewOutboxTaskIsPending(env.HONORS_DB, row);
    } catch (exc) {
      console.error(`[honors] could not verify review task for ${opId}; keeping outbox`, exc);
      return;
    }
    if (!taskPending) {
      try {
        await env.HONORS_DB.prepare("DELETE FROM honors_review_outbox WHERE op_id = ?")
          .bind(opId)
          .run();
      } catch (exc) {
        console.error(`[honors] could not delete stale review outbox row ${opId}`, exc);
      }
      return;
    }
  }

  const attempts = Number(row.attempts || 0) + 1;
  const leaseUntil = now + REVIEW_OUTBOX_LEASE_SECONDS;
  try {
    const claimed = await env.HONORS_DB.prepare(
      force
        ? "UPDATE honors_review_outbox SET lease_until = ?, attempts = attempts + 1 " +
            "WHERE op_id = ? AND lease_until <= ?"
        : "UPDATE honors_review_outbox SET lease_until = ?, attempts = attempts + 1 " +
            "WHERE op_id = ? AND lease_until <= ? AND next_retry_at <= ?",
    )
      .bind(...(force ? [leaseUntil, opId, now] : [leaseUntil, opId, now, now]))
      .run();
    if (Number(claimed.meta.changes || 0) !== 1) return;
  } catch (exc) {
    console.error(`[honors] could not lease review outbox row ${opId}`, exc);
    return;
  }

  let badges: string[] = [];
  try {
    badges = JSON.parse(row.badges_json) as string[];
  } catch {
    badges = [];
  }
  const delivery = await notifyPrivateReviewIssue(env, {
    holderId: row.holder_id,
    displayName: row.display_name,
    badges,
    batch: row.batch || "default",
    isUpdate: Number(row.is_update) === 1,
    issuedAt: Number(row.issued_at),
    opId: row.op_id,
    reviewRevision: Number(row.review_revision || 1),
    taskId: row.task_id || null,
    requireIssueNumber: supportsTasks,
  });
  if (delivery.delivered) {
    if (supportsTasks && delivery.issueNumber !== null) {
      try {
        // Bind by op_id, falling back to (holder_id, review_revision) so a
        // legacy backfilled task whose op_id predates the outbox row is still
        // updated. A failure keeps the outbox row for a later retry.
        await env.HONORS_DB.prepare(
          "UPDATE honors_review_tasks SET github_issue_number = ?, updated_at = ? " +
            "WHERE github_issue_number IS NULL " +
            "AND (op_id = ? OR (holder_id = ? AND review_revision = ?))",
        )
          .bind(
            delivery.issueNumber,
            now,
            opId,
            row.holder_id,
            Number(row.review_revision || 1),
          )
          .run();
      } catch (exc) {
        console.error(`[honors] could not backfill github_issue_number for ${opId}`, exc);
        await scheduleReviewOutboxRetry(env, opId, attempts, now);
        return;
      }
    }
    try {
      await env.HONORS_DB.prepare("DELETE FROM honors_review_outbox WHERE op_id = ?")
        .bind(opId)
        .run();
    } catch (exc) {
      // The row (with its lease) remains; a later attempt finds the marker and
      // deletes it without creating a duplicate.
      console.error(`[honors] could not delete delivered review outbox row ${opId}`, exc);
    }
    return;
  }

  await scheduleReviewOutboxRetry(env, opId, attempts, now);
}

/**
 * Background drain for notifications whose holder may never replay the
 * operation. Runs from the wall handler via waitUntil, so ordinary site traffic
 * eventually delivers a row left by a crash or a failed send.
 */
async function drainReviewOutbox(env: HonorsEnv, limit = 10): Promise<void> {
  if (!env.HONORS_DB) return;
  const now = Math.floor(Date.now() / 1000);
  try {
    const rows = await env.HONORS_DB.prepare(
      "SELECT op_id FROM honors_review_outbox " +
        "WHERE lease_until <= ? AND next_retry_at <= ? ORDER BY created_at ASC LIMIT ?",
    )
      .bind(now, now, limit)
      .all<{ op_id: string }>();
    for (const row of rows.results || []) {
      await flushReviewOutbox(env, row.op_id, { force: false });
    }
  } catch (exc) {
    console.error("[honors] review outbox drain failed", exc);
  }
}

/**
 * Fold text the way every wordlist comparison works: lowercase, invisible and
 * bidi control characters removed, whitespace removed. The private sync
 * workflow folds the terms it loads with the same rule, so a term cannot match
 * on one side and fail on the other (for example a zero-width character typed
 * into the middle of a word).
 */
function foldForModeration(value: unknown): string {
  return String(value || "")
    .toLowerCase()
    .replace(CONTROL_OR_INVISIBLE_RE, "")
    .replace(/\s+/g, "");
}

interface NameModeration {
  /** A `hard` term matched: the name is refused at the door. */
  hard: boolean;
  /** Any term matched (hard or soft), or wordlist query failed closed: the holder is flagged for human review. */
  flagged: boolean;
  /** True when the wordlist table could not be queried (distinguishes D1 failure from a genuine empty table). */
  wordlistUnavailable: boolean;
}

/**
 * Match a display name against the private D1 wordlist. `hard` terms reject,
 * `soft` terms only flag.
 *
 * H04 fail-closed protection:
 * - A genuinely empty `honors_blocked_terms` table returns `{ hard: false, flagged: false, wordlistUnavailable: false }`.
 * - A pre-migration database missing `honors_blocked_terms` stays quiet so redeem keeps working.
 * - Any other D1 query error sets `flagged: true, wordlistUnavailable: true` so a pending
 *   plaque is NEVER silently auto-approved when moderation could not run.
 */
async function moderateDisplayName(db: D1DatabaseLike, displayName: string): Promise<NameModeration> {
  try {
    const termRows = await db.prepare("SELECT term, kind FROM honors_blocked_terms").all<{
      term: string;
      kind: string;
    }>();
    const folded = foldForModeration(displayName);
    let hard = false;
    let flagged = false;
    for (const row of termRows.results) {
      const term = foldForModeration(row.term);
      if (!term || !folded.includes(term)) continue;
      flagged = true;
      // The column defaults to 'hard'; only an explicit 'soft' merely flags.
      if (String(row.kind || "hard").trim().toLowerCase() !== "soft") hard = true;
    }
    return { hard, flagged, wordlistUnavailable: false };
  } catch (exc) {
    const msg = exc instanceof Error ? exc.message : String(exc);
    const missingTable = /no such table:\s*honors_blocked_terms/i.test(msg);
    console.error("[honors] wordlist unavailable while checking a display name", exc);
    return {
      hard: false,
      flagged: !missingTable,
      wordlistUnavailable: true,
    };
  }
}

/** Whether the deployed schema has the moderation column (2026-11-29 migration). */
async function holderSupportsFlagged(db: D1DatabaseLike): Promise<boolean> {
  try {
    await db.prepare("SELECT flagged FROM badge_holders LIMIT 1").first();
    return true;
  } catch {
    return false;
  }
}

/**
 * True only for SQLite's "object does not exist yet" errors. Any other D1
 * failure (timeout, connection reset, permissions) must not be mistaken for an
 * unmigrated database: doing so would skip review_revision bumps and task
 * writes while reporting success (fail open).
 */
function isMissingSchemaObjectError(exc: unknown): boolean {
  const message = exc instanceof Error ? exc.message : String(exc);
  return /no such (table|column)/i.test(message);
}

/**
 * Whether the deployed schema has review_revision, honors_review_tasks, and the
 * outbox task binding columns (2026-12-01 migration). The three probes run in
 * one statement to avoid serial round trips; a transient D1 error propagates.
 */
async function holderSupportsReviewTasks(db: D1DatabaseLike): Promise<boolean> {
  try {
    await db
      .prepare(
        "SELECT (SELECT review_revision FROM badge_holders LIMIT 1) AS holder_review_revision, " +
          "(SELECT task_id FROM honors_review_tasks LIMIT 1) AS task_id, " +
          "(SELECT task_id FROM honors_review_outbox LIMIT 1) AS outbox_task_id",
      )
      .first();
    return true;
  } catch (exc) {
    if (isMissingSchemaObjectError(exc)) return false;
    throw exc;
  }
}

/** Whether self-service claim is open right now, for both pages. */
function selfClaimStatus(env: HonorsEnv): { badge_id: string; until: number | null; open: boolean } {
  const badgeId = (env.SELF_CLAIM_BADGE || "").trim();
  if (!BADGE_ID_RE.test(badgeId)) return { badge_id: "", until: null, open: false };
  const untilRaw = (env.SELF_CLAIM_UNTIL || "").trim();
  const until = untilRaw && Number.isFinite(Number(untilRaw)) ? Number(untilRaw) : null;
  const open = until === null || Math.floor(Date.now() / 1000) <= until;
  return { badge_id: badgeId, until, open };
}

/**
 * Re-issue the credential of an already-committed redemption. This is the
 * replay half of the idempotent redeem protocol: if the HTTP response was lost
 * after the D1 batch committed, the client retries with the same `redeem_id`
 * and gets a freshly signed token for the plaque that operation created.
 */
async function respondWithExistingHolder(
  env: HonorsEnv,
  holderId: string,
  replayed: boolean,
  opId?: string,
): Promise<Response> {
  if (!env.HONORS_DB || !env.BADGE_PRIVATE_KEY) {
    return jsonResponse({ ok: false, error: "Honors issuer is not configured." }, 503);
  }
  const holder = await env.HONORS_DB.prepare(
    "SELECT holder_id, display_name, badges_json, is_public, wall_status, revoked, issued_at, updated_at FROM badge_holders WHERE holder_id = ?",
  )
    .bind(holderId)
    .first<HolderRow>();
  if (!holder || holder.revoked) {
    return jsonResponse(
      { ok: false, code: "existing_holder_not_found", error: "Existing honor plaque not found or revoked." },
      404,
    );
  }
  // A committed pending plaque may still have its review notification queued
  // (edition/signing failure, lost response); replay repairs it.
  if (opId) await flushReviewOutbox(env, opId);
  const badges = JSON.parse(holder.badges_json) as string[];
  let editions: Record<string, number>;
  try {
    editions = await ensureHolderEditions(env.HONORS_DB, holder.holder_id, badges, holder.issued_at);
  } catch (exc) {
    console.error(`[honors] edition allocation failed while replaying redeem for ${holder.holder_id}`, exc);
    return jsonResponse(
      {
        ok: false,
        code: "edition_unavailable",
        error:
          "Could not allocate edition serials right now. Your redemption is already recorded — retry this same request in a moment.",
      },
      503,
    );
  }
  const token = await signToken(
    { id: holder.holder_id, name: holder.display_name, badges, iat: holder.issued_at, ed: editions },
    env.BADGE_PRIVATE_KEY,
  );
  return jsonResponse({
    ok: true,
    replayed,
    token,
    holder: {
      id: holder.holder_id,
      name: holder.display_name,
      badges,
      editions,
      is_public: holder.is_public === 1,
      wall_status: holder.wall_status || "pending",
      iat: holder.issued_at,
    },
  });
}

async function handleRedeem(
  request: Request,
  env: HonorsEnv,
  ctx?: ExecutionContextLike,
): Promise<Response> {
  if (!env.HONORS_DB || !env.BADGE_PRIVATE_KEY) {
    return jsonResponse({ ok: false, error: "Honors issuer is not configured." }, 503);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("not object");
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const turnstileGate = await requireTurnstile(request, body, env);
  if (turnstileGate) return turnstileGate;

  const rawCode = typeof body.code === "string" ? normalizeCode(body.code) : "";
  if (rawCode.length < 6 || rawCode.length > 64) {
    return jsonResponse({ ok: false, code: "invalid_code", error: "Invalid redemption code." }, 400);
  }

  const nameCheck = validateDisplayName(body.display_name, env.HONORS_BLOCKED_TERMS);
  if (!nameCheck.ok) {
    return jsonResponse({ ok: false, code: nameCheck.code, error: nameCheck.error }, 400);
  }
  const displayName = nameCheck.value;
  // The private wordlist is the second gate: a `hard` term refuses the name
  // here, a `soft` one only flags the holder for review further below.
  const moderation = await moderateDisplayName(env.HONORS_DB, displayName);
  if (moderation.hard) {
    return jsonResponse(
      { ok: false, code: "name_not_allowed", error: "This display name cannot be used. Please choose another." },
      400,
    );
  }

  // `null` means "not specified": fresh plaques default to public, merges
  // preserve whatever the existing plaque already chose.
  const requestedPublic = typeof body.is_public === "boolean" ? (body.is_public ? 1 : 0) : null;
  const existingToken = typeof body.existing_token === "string" ? body.existing_token.trim() : "";
  const redeemIdRaw = typeof body.redeem_id === "string" ? body.redeem_id.trim() : "";
  const redeemId = /^[A-Za-z0-9_-]{8,64}$/.test(redeemIdRaw) ? redeemIdRaw : "";

  const codeHash = await sha256Hex(rawCode);
  const codeRow = await env.HONORS_DB.prepare(
    "SELECT code_hash, badge_ids_json, batch, status, holder_id, claimed_at, max_uses, used_count, expires_at FROM redemption_codes WHERE code_hash = ?",
  )
    .bind(codeHash)
    .first<CodeRow>();

  if (!codeRow) {
    return jsonResponse({ ok: false, code: "code_not_found", error: "Redemption code not found." }, 404);
  }

  // Idempotent replay: a client-generated operation id that already completed
  // returns the same plaque even when the original response never arrived.
  if (redeemId) {
    const existingOp = await env.HONORS_DB.prepare(
      "SELECT op_id, code_hash, holder_id FROM honors_redeem_ops WHERE op_id = ?",
    )
      .bind(redeemId)
      .first<{ op_id: string; code_hash: string; holder_id: string | null }>();
    if (existingOp) {
      if (existingOp.code_hash !== codeHash || !existingOp.holder_id) {
        return jsonResponse(
          { ok: false, code: "redeem_conflict", error: "This redemption id belongs to a different code." },
          409,
        );
      }
      return respondWithExistingHolder(env, existingOp.holder_id, true, redeemId);
    }
  }

  const now = Math.floor(Date.now() / 1000);
  const maxUses = codeRow.max_uses === undefined || codeRow.max_uses === null ? 1 : Number(codeRow.max_uses);
  const usedCount = Number(codeRow.used_count || 0);
  const isMultiUse = maxUses !== 1;
  const selfClaimBatch = codeRow.batch === "self_claim";

  if (codeRow.expires_at && now > Number(codeRow.expires_at)) {
    return jsonResponse(
      {
        ok: false,
        code: "code_expired",
        error: "This event redemption code has expired.",
      },
      410,
    );
  }

  if (codeRow.status === "disabled") {
    return jsonResponse(
      { ok: false, code: "code_expired", error: "This redemption code is no longer active." },
      410,
    );
  }

  if (!isMultiUse && codeRow.status !== "unused") {
    return jsonResponse(
      {
        ok: false,
        code: "code_already_claimed",
        error: "This redemption code has already been claimed. Use Recover to retrieve your credential.",
      },
      409,
    );
  }

  if (isMultiUse && maxUses > 0 && usedCount >= maxUses) {
    return jsonResponse(
      {
        ok: false,
        code: "code_exhausted",
        error: "This campaign code has reached its redemption limit.",
      },
      409,
    );
  }

let newBadges: string[];
  try {
    newBadges = JSON.parse(codeRow.badge_ids_json) as string[];
  } catch {
    return jsonResponse({ ok: false, code: "invalid_code", error: "This redemption code is malformed." }, 400);
  }
  if (!Array.isArray(newBadges) || !newBadges.length || !newBadges.every((badge) => typeof badge === "string" && BADGE_ID_RE.test(badge))) {
    return jsonResponse({ ok: false, code: "invalid_code", error: "This redemption code has no valid badges." }, 400);
  }
  newBadges = dedupeBadges([newBadges]);

  // The old credential is verified against the payload it was issued with, not
  // against whatever the database holds today. That is what keeps a code valid
  // across a serial renumber, a rename or an edition backfill.
  let holderRow: HolderRow | null = null;
  if (existingToken) {
    const verified = await verifyBadgeToken(existingToken, env.BADGE_PRIVATE_KEY);
    if (!verified) {
      return jsonResponse(
        { ok: false, code: "invalid_existing_token", error: "Existing credential signature verification failed." },
        403,
      );
    }
    const candidate = await env.HONORS_DB.prepare(
      "SELECT seq, holder_id, display_name, badges_json, is_public, wall_status, revoked, issued_at, updated_at FROM badge_holders WHERE holder_id = ? AND revoked = 0",
    )
      .bind(verified.id)
      .first<HolderRow>();
    if (!candidate) {
      return jsonResponse(
        { ok: false, code: "existing_holder_not_found", error: "Existing honor plaque not found or revoked." },
        404,
      );
    }
    // Bind the credential to the plaque's creation version. Even if a holder id
    // were ever reused, a token signed for the earlier plaque carries a
    // different `iat` and cannot authorize the new one.
    if (Number(verified.iat) !== Number(candidate.issued_at)) {
      return jsonResponse(
        { ok: false, code: "invalid_existing_token", error: "Existing credential does not match this plaque." },
        403,
      );
    }
    holderRow = candidate;
  }

  const opId = redeemId || b64urlEncode(crypto.getRandomValues(new Uint8Array(18)));
  // Per-attempt nonce: every guarded statement must match the op row created by
  // *this* attempt. A retry that loses the race to another attempt can never
  // match the other attempt's row, so the whole batch stays a no-op.
  const opToken = b64urlEncode(crypto.getRandomValues(new Uint8Array(18)));
  // Explicit schema gate: the flag column is added by the 2026-11-29
  // migration. A pre-migration database skips it once, with a log, instead of
  // swallowing every error from an unrelated UPDATE.
  const supportsFlagged = await holderSupportsFlagged(env.HONORS_DB);
  if (!supportsFlagged) {
    console.error(
      "[honors] badge_holders.flagged is missing; moderation flags are not recorded (apply 2026-11-29-flagged-and-blocked-terms.sql)",
    );
  }
  const supportsReviewTasks = await holderSupportsReviewTasks(env.HONORS_DB);
  const reviewTaskId = `rt_${b64urlEncode(crypto.getRandomValues(new Uint8Array(18)))}`;
  const reviewTaskSource = selfClaimBatch ? "self_claim" : isMultiUse ? "campaign" : "personal";

  let finalHolderId: string;
  let nextSeq = 0;
  if (holderRow) {
    finalHolderId = holderRow.holder_id;
  } else {
    const maxRow = await env.HONORS_DB.prepare(
      "SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'badge_holders'), 0) AS last_seq, " +
        "COALESCE((SELECT MAX(seq) FROM badge_holders), 0) AS max_seq",
    ).first<{ last_seq: number; max_seq: number }>();
    // sqlite_sequence never shrinks, so a physically deleted last plaque does
    // not hand its id to the next holder.
    nextSeq = Math.max(Number(maxRow?.last_seq || 0), Number(maxRow?.max_seq || 0)) + 1;
    finalHolderId = `DF-${String(nextSeq).padStart(4, "0")}`;
  }

  // Multi-use campaign codes enforce 1 claim per holder / per IP (for fresh plaques)
  // and never flood the public honors wall review queue.
  const clientIp =
    (request.headers.get("CF-Connecting-IP") || "").trim() ||
    (request.headers.get("X-Forwarded-For") || "").split(",")[0]?.trim() ||
    "";
  let campaignClaimantHash = "";
  if (isMultiUse) {
    campaignClaimantHash = holderRow
      ? `holder:${holderRow.holder_id}`
      : `ip:${await sha256Hex(`campaign-ip:${clientIp || "unknown"}`)}`;
    const dupClaim = await env.HONORS_DB.prepare(
      "SELECT claimant_hash FROM campaign_code_claims WHERE code_hash = ? AND claimant_hash = ? LIMIT 1",
    )
      .bind(codeHash, campaignClaimantHash)
      .first<{ claimant_hash: string }>();
    if (dupClaim) {
      return jsonResponse(
        {
          ok: false,
          code: "already_claimed_campaign",
          error: "You have already redeemed this event code.",
        },
        409,
      );
    }
  }

  // Every write of a redemption happens in one D1 batch. The operation row is
  // inserted only while the code is still redeemable (and the campaign claimant
  // has no claim yet); each later write is guarded on that row, so a lost race
  // makes the whole batch a no-op instead of consuming a code for nothing.
  const buildStatements = (): D1PreparedStatementLike[] => {
    const db = env.HONORS_DB as D1DatabaseLike;
    const statements: D1PreparedStatementLike[] = [];
    const opGuard = isMultiUse
      ? "EXISTS (SELECT 1 FROM redemption_codes c WHERE c.code_hash = ? AND c.status != 'disabled' AND (c.max_uses = 0 OR c.used_count < c.max_uses)) " +
        "AND NOT EXISTS (SELECT 1 FROM campaign_code_claims k WHERE k.code_hash = ? AND k.claimant_hash = ?)"
      : "EXISTS (SELECT 1 FROM redemption_codes c WHERE c.code_hash = ? AND c.status = 'unused')";
    const opArgs: unknown[] = isMultiUse
      ? [opId, opToken, codeHash, finalHolderId, now, codeHash, codeHash, campaignClaimantHash]
      : [opId, opToken, codeHash, finalHolderId, now, codeHash];
    statements.push(
      db
        .prepare(
          `INSERT INTO honors_redeem_ops (op_id, op_token, code_hash, holder_id, created_at) SELECT ?, ?, ?, ?, ? WHERE ${opGuard}`,
        )
        .bind(...opArgs),
    );

    if (isMultiUse) {
      statements.push(
        db
          .prepare(
            "INSERT INTO campaign_code_claims (code_hash, claimant_hash, claimed_at) " +
              "SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(codeHash, campaignClaimantHash, now, opId, opToken),
      );
    }

    if (holderRow) {
      // The badge set is merged in SQL so two concurrent redemptions of
      // different personal codes both keep their badge: whoever writes second
      // unions into the row as it stands, instead of overwriting a stale copy.
      // When supportsReviewTasks is true, review_revision bumps monotonically
      // ONLY when display_name, publicity intent, or wall_status changes; adding
      // badges to an already-approved plaque with unchanged name/publicity keeps
      // both `approved` and the existing review_revision.
      if (supportsReviewTasks) {
        statements.push(
          db
            .prepare(
              "UPDATE badge_holders SET display_name = ?, badges_json = (" +
                "SELECT json_group_array(value) FROM (" +
                "SELECT DISTINCT value FROM (" +
                "SELECT value FROM json_each(badge_holders.badges_json) " +
                "UNION ALL SELECT value FROM json_each(?)" +
                ") ORDER BY value))" +
                ", is_public = COALESCE(?, is_public)" +
                ", wall_status = CASE WHEN COALESCE(?, is_public) = 0 THEN 'private' " +
                "WHEN wall_status = 'approved' AND display_name = ? THEN 'approved' ELSE 'pending' END" +
                ", review_revision = CASE " +
                "WHEN display_name != ? OR COALESCE(?, is_public) != is_public " +
                "OR (CASE WHEN COALESCE(?, is_public) = 0 THEN 'private' " +
                "WHEN wall_status = 'approved' AND display_name = ? THEN 'approved' ELSE 'pending' END) != wall_status " +
                "OR (wall_status = 'pending' AND ? = 0 AND EXISTS (" +
                "SELECT 1 FROM honors_review_tasks t " +
                "WHERE t.holder_id = badge_holders.holder_id AND t.review_revision = badge_holders.review_revision " +
                "AND t.status = 'pending' AND t.source = 'self_claim')) " +
                "THEN review_revision + 1 ELSE review_revision END" +
                ", updated_at = ? WHERE holder_id = ? AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
            )
            .bind(
              displayName,
              JSON.stringify(newBadges),
              requestedPublic,
              requestedPublic,
              displayName,
              displayName,
              requestedPublic,
              requestedPublic,
              displayName,
              selfClaimBatch ? 1 : 0,
              now,
              finalHolderId,
              opId,
              opToken,
            ),
        );
      } else {
        statements.push(
          db
            .prepare(
              "UPDATE badge_holders SET display_name = ?, badges_json = (" +
                "SELECT json_group_array(value) FROM (" +
                "SELECT DISTINCT value FROM (" +
                "SELECT value FROM json_each(badge_holders.badges_json) " +
                "UNION ALL SELECT value FROM json_each(?)" +
                ") ORDER BY value))" +
                ", is_public = COALESCE(?, is_public)" +
                ", wall_status = CASE WHEN COALESCE(?, is_public) = 0 THEN 'private' " +
                "WHEN wall_status = 'approved' AND display_name = ? THEN 'approved' ELSE 'pending' END" +
                ", updated_at = ? WHERE holder_id = ? AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
            )
            .bind(
              displayName,
              JSON.stringify(newBadges),
              requestedPublic,
              requestedPublic,
              displayName,
              now,
              finalHolderId,
              opId,
              opToken,
            ),
        );
      }
    } else {
      const effectivePublic = isMultiUse ? 0 : requestedPublic ?? 1;
      const wallStatus = effectivePublic === 1 ? "pending" : "private";
      statements.push(
        db
          .prepare(
            "INSERT INTO badge_holders (seq, holder_id, display_name, badges_json, is_public, wall_status, revoked, issued_at, updated_at) " +
              "SELECT ?, ?, ?, ?, ?, ?, 0, ?, ? WHERE EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(
            nextSeq,
            finalHolderId,
            displayName,
            JSON.stringify(newBadges),
            effectivePublic,
            wallStatus,
            now,
            now,
            opId,
            opToken,
          ),
      );
    }

    if (supportsFlagged) {
      // Same transaction as the display name / wall status it describes.
      statements.push(
        db
          .prepare(
            // Sticky: a moderation flag (a soft term, or a wordlist outage)
            // must never be cleared by a later clean rename.
            "UPDATE badge_holders SET flagged = CASE WHEN ? = 1 THEN 1 ELSE COALESCE(flagged, 0) END " +
              "WHERE holder_id = ? AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(moderation.flagged ? 1 : 0, finalHolderId, opId, opToken),
      );
    }

    if (isMultiUse) {
      statements.push(
        db
          .prepare(
            "UPDATE redemption_codes SET used_count = used_count + 1, " +
              "status = CASE WHEN max_uses > 0 AND used_count + 1 >= max_uses THEN 'claimed' ELSE 'unused' END, " +
              "claimed_at = ? WHERE code_hash = ? AND status != 'disabled' " +
              "AND (max_uses = 0 OR used_count < max_uses) " +
              "AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(now, codeHash, opId, opToken),
      );
    } else {
      statements.push(
        db
          .prepare(
            "UPDATE redemption_codes SET status = 'claimed', used_count = 1, holder_id = ?, claimed_at = ? " +
              "WHERE code_hash = ? AND status = 'unused' " +
              "AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(finalHolderId, now, codeHash, opId, opToken),
      );
    }

    for (const badgeId of newBadges) {
      statements.push(
        db
          .prepare(
            "INSERT INTO badge_editions (badge_id, holder_id, edition_no, awarded_at) " +
              "SELECT ?, ?, (SELECT COALESCE(MAX(edition_no), 0) + 1 FROM badge_editions WHERE badge_id = ?), ? " +
              "WHERE EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?) " +
              "AND NOT EXISTS (SELECT 1 FROM badge_editions WHERE badge_id = ? AND holder_id = ?)",
          )
          .bind(badgeId, finalHolderId, badgeId, now, opId, opToken, badgeId, finalHolderId),
      );
    }

    if (supportsReviewTasks) {
      // Supersede any stale pending review tasks for older revisions or holders
      // that moved out of pending (e.g. switched to private).
      statements.push(
        db
          .prepare(
            "UPDATE honors_review_tasks SET status = 'superseded', updated_at = ? " +
              "WHERE holder_id = ? AND status = 'pending' " +
              "AND (review_revision < (SELECT review_revision FROM badge_holders WHERE holder_id = ?) " +
              "OR EXISTS (SELECT 1 FROM badge_holders WHERE holder_id = ? AND wall_status != 'pending')) " +
              "AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(now, finalHolderId, finalHolderId, finalHolderId, opId, opToken),
      );
      // Drop queued notifications whose revision was just superseded (or whose
      // task is no longer pending). Without this, a stale outbox row would
      // create a review Issue for a revision that can never become current.
      // An outbox row that still points at the current pending revision (e.g.
      // another personal code merged without a rename) is left untouched.
      statements.push(
        db
          .prepare(
            "DELETE FROM honors_review_outbox " +
              "WHERE holder_id = ? AND op_id != ? " +
              "AND (review_revision < (SELECT review_revision FROM badge_holders WHERE holder_id = ?) " +
              "OR NOT EXISTS (SELECT 1 FROM honors_review_tasks t " +
              "WHERE t.holder_id = honors_review_outbox.holder_id " +
              "AND t.review_revision = honors_review_outbox.review_revision " +
              "AND t.status = 'pending')) " +
              "AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(finalHolderId, opId, finalHolderId, opId, opToken),
      );
      // Create a persistent server-generated review task for the current pending
      // revision (covers both personal and self_claim sources).
      statements.push(
        db
          .prepare(
            "INSERT OR IGNORE INTO honors_review_tasks " +
              "(task_id, op_id, holder_id, review_revision, source, status, created_at, updated_at) " +
              "SELECT ?, ?, h.holder_id, h.review_revision, ?, 'pending', ?, ? " +
              "FROM badge_holders h " +
              "WHERE h.holder_id = ? AND h.wall_status = 'pending' " +
              "AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(reviewTaskId, opId, reviewTaskSource, now, now, finalHolderId, opId, opToken),
      );
    }

    // Queue the review issue inside the same transaction. The row is only
    // created for a pending, non-self-claim plaque, and it is removed after
    // GitHub accepts the issue; a replay retries a row left behind.
    if (supportsReviewTasks) {
      statements.push(
        db
          .prepare(
            "INSERT INTO honors_review_outbox " +
              "(op_id, holder_id, display_name, badges_json, batch, is_update, issued_at, created_at, review_revision, task_id) " +
              "SELECT ?, h.holder_id, h.display_name, h.badges_json, ?, ?, h.issued_at, ?, h.review_revision, " +
              "(SELECT t.task_id FROM honors_review_tasks t WHERE t.holder_id = h.holder_id AND t.review_revision = h.review_revision LIMIT 1) " +
              "FROM badge_holders h " +
              "WHERE h.holder_id = ? AND h.wall_status = 'pending' AND ? = 0 " +
              "AND EXISTS (SELECT 1 FROM honors_review_tasks t WHERE t.op_id = ?) " +
              "AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(
            opId,
            codeRow.batch || "default",
            holderRow ? 1 : 0,
            now,
            finalHolderId,
            selfClaimBatch ? 1 : 0,
            opId,
            opId,
            opToken,
          ),
      );
    } else {
      statements.push(
        db
          .prepare(
            "INSERT INTO honors_review_outbox " +
              "(op_id, holder_id, display_name, badges_json, batch, is_update, issued_at, created_at) " +
              "SELECT ?, h.holder_id, h.display_name, h.badges_json, ?, ?, h.issued_at, ? " +
              "FROM badge_holders h " +
              "WHERE h.holder_id = ? AND h.wall_status = 'pending' AND ? = 0 " +
              "AND EXISTS (SELECT 1 FROM honors_redeem_ops WHERE op_id = ? AND op_token = ?)",
          )
          .bind(
            opId,
            codeRow.batch || "default",
            holderRow ? 1 : 0,
            now,
            finalHolderId,
            selfClaimBatch ? 1 : 0,
            opId,
            opToken,
          ),
      );
    }
    return statements;
  };

  let batchResults: D1ResultLike[] = [];
  let batchFailed = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      batchResults = await env.HONORS_DB.batch(buildStatements());
      batchFailed = false;
      break;
    } catch (exc) {
      batchFailed = true;
      // A concurrent retry of the same operation can beat us to the op row;
      // then the replay path hands back the same plaque.
      if (redeemId) {
        const existingOp = await env.HONORS_DB.prepare(
          "SELECT op_id, code_hash, holder_id FROM honors_redeem_ops WHERE op_id = ?",
        )
          .bind(redeemId)
          .first<{ op_id: string; code_hash: string; holder_id: string | null }>();
        if (existingOp && existingOp.code_hash === codeHash && existingOp.holder_id) {
          return respondWithExistingHolder(env, existingOp.holder_id, true, redeemId);
        }
      }
      const message = exc instanceof Error ? exc.message : String(exc);
      if (!holderRow && /UNIQUE constraint failed: badge_holders/i.test(message)) {
        // Another redemption took the plaque id we computed. Recompute and retry.
        const maxRow = await env.HONORS_DB.prepare(
          "SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'badge_holders'), 0) AS last_seq, " +
            "COALESCE((SELECT MAX(seq) FROM badge_holders), 0) AS max_seq",
        ).first<{ last_seq: number; max_seq: number }>();
        nextSeq = Math.max(Number(maxRow?.last_seq || 0), Number(maxRow?.max_seq || 0)) + 1;
        finalHolderId = `DF-${String(nextSeq).padStart(4, "0")}`;
        continue;
      }
      console.error("[honors] redeem batch failed", exc);
      break;
    }
  }

  if (batchFailed) {
    return jsonResponse(
      { ok: false, code: "redeem_failed", error: "Could not complete the redemption right now. Please try again." },
      503,
    );
  }

  const consumeIndex = isMultiUse ? 3 : 2;
  const opChanges = Number(batchResults[0]?.meta?.changes || 0);
  const consumeChanges = Number(batchResults[consumeIndex]?.meta?.changes || 0);
  if (opChanges !== 1 || consumeChanges !== 1) {
    // Nothing was written by *this* attempt (the nonce guards no-opped). If a
    // concurrent attempt already completed the same operation, replay it.
    if (redeemId) {
      const existingOp = await env.HONORS_DB.prepare(
        "SELECT code_hash, holder_id FROM honors_redeem_ops WHERE op_id = ?",
      )
        .bind(redeemId)
        .first<{ code_hash: string; holder_id: string | null }>();
      if (existingOp && existingOp.code_hash === codeHash && existingOp.holder_id) {
        return respondWithExistingHolder(env, existingOp.holder_id, true, redeemId);
      }
    }
    // Explain why.
    if (isMultiUse) {
      const latest = await env.HONORS_DB.prepare(
        "SELECT status, max_uses, used_count FROM redemption_codes WHERE code_hash = ?",
      )
        .bind(codeHash)
        .first<{ status: string; max_uses: number; used_count: number }>();
      if (
        latest &&
        latest.status !== "disabled" &&
        Number(latest.max_uses || 0) > 0 &&
        Number(latest.used_count || 0) >= Number(latest.max_uses)
      ) {
        return jsonResponse(
          { ok: false, code: "code_exhausted", error: "This campaign code has reached its redemption limit." },
          409,
        );
      }
      return jsonResponse(
        { ok: false, code: "already_claimed_campaign", error: "You have already redeemed this event code." },
        409,
      );
    }
    return jsonResponse(
      {
        ok: false,
        code: "code_already_claimed",
        error: "This redemption code has already been claimed. Use Recover to retrieve your credential.",
      },
      409,
    );
  }

  const finalRow = await env.HONORS_DB.prepare(
    "SELECT holder_id, display_name, badges_json, is_public, wall_status, revoked, issued_at, updated_at FROM badge_holders WHERE holder_id = ?",
  )
    .bind(finalHolderId)
    .first<HolderRow>();
  if (!finalRow || finalRow.revoked) {
    return jsonResponse(
      { ok: false, code: "existing_holder_not_found", error: "Existing honor plaque not found or revoked." },
      404,
    );
  }
  let finalBadges: string[];
  try {
    finalBadges = JSON.parse(finalRow.badges_json) as string[];
  } catch {
    finalBadges = newBadges;
  }
  const wallStatus = finalRow.wall_status || (finalRow.is_public === 1 ? "pending" : "private");

  // Deliver the review notification queued in the batch now, before the
  // fallible edition/signing work. If the send fails, the outbox row stays and
  // the same redeem_id replays it later.
  const flushPromise = flushReviewOutbox(env, opId);
  if (ctx?.waitUntil) {
    ctx.waitUntil(flushPromise);
  } else {
    await flushPromise;
  }

  // The moderation flag was written inside the redeem batch, together with
  // the display name it was computed from.

  let editions: Record<string, number>;
  try {
    // The batch already allocated serials for the incoming badges; this fills
    // in any older badge that predates the editions feature. A failure here is
    // recoverable: the same redeem_id replays into the committed plaque.
    editions = await ensureHolderEditions(env.HONORS_DB, finalHolderId, finalBadges, now);
  } catch (exc) {
    console.error(`[honors] edition allocation failed during redeem for ${finalHolderId}`, exc);
    return jsonResponse(
      {
        ok: false,
        code: "edition_unavailable",
        error:
          "Could not allocate edition serials right now. Your redemption is already recorded — retry this same request in a moment.",
      },
      503,
    );
  }

  const token = await signToken(
    {
      id: finalHolderId,
      name: finalRow.display_name,
      badges: finalBadges,
      iat: finalRow.issued_at,
      ed: editions,
    },
    env.BADGE_PRIVATE_KEY,
  );

  return jsonResponse({
    ok: true,
    token,
    holder: {
      id: finalHolderId,
      name: finalRow.display_name,
      badges: finalBadges,
      editions,
      // Reflect the real post-redeem state: merges from private plaques and
      // campaign fresh plaques stay private even though isPublic was requested.
      is_public: wallStatus !== "private",
      wall_status: wallStatus,
      iat: finalRow.issued_at,
    },
  });
}

async function handleRecover(request: Request, env: HonorsEnv): Promise<Response> {
  if (!env.HONORS_DB || !env.BADGE_PRIVATE_KEY) {
    return jsonResponse({ ok: false, error: "Honors issuer is not configured." }, 503);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("not object");
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const turnstileGate = await requireTurnstile(request, body, env);
  if (turnstileGate) return turnstileGate;

  const rawCode = typeof body.code === "string" ? normalizeCode(body.code) : "";
  if (rawCode.length < 6 || rawCode.length > 64) {
    return jsonResponse({ ok: false, code: "invalid_code", error: "Invalid redemption code." }, 400);
  }

  const codeHash = await sha256Hex(rawCode);
  const codeRow = await env.HONORS_DB.prepare(
    "SELECT status, holder_id, max_uses FROM redemption_codes WHERE code_hash = ?",
  )
    .bind(codeHash)
    .first<Pick<CodeRow, "status" | "holder_id" | "max_uses">>();

  if (codeRow && codeRow.max_uses !== undefined && codeRow.max_uses !== null && Number(codeRow.max_uses) !== 1) {
    return jsonResponse(
      {
        ok: false,
        code: "campaign_code_no_recover",
        error: "Shared campaign codes cannot be used to recover a personal plaque.",
      },
      400,
    );
  }

  if (!codeRow || codeRow.status !== "claimed" || !codeRow.holder_id) {
    return jsonResponse({ ok: false, code: "not_claimed", error: "No claimed credential found for this code." }, 404);
  }

  const holder = await env.HONORS_DB.prepare(
    "SELECT holder_id, display_name, badges_json, is_public, wall_status, revoked, issued_at FROM badge_holders WHERE holder_id = ?",
  )
    .bind(codeRow.holder_id)
    .first<HolderRow>();

  if (!holder || holder.revoked) {
    return jsonResponse({ ok: false, code: "revoked", error: "This credential is no longer active." }, 403);
  }

  const badges = JSON.parse(holder.badges_json) as string[];
  let editions: Record<string, number>;
  try {
    editions = await ensureHolderEditions(env.HONORS_DB, holder.holder_id, badges, holder.issued_at);
  } catch (exc) {
    // Recover consumes nothing, so a simple retry works once D1 recovers.
    console.error(`[honors] edition allocation failed during recover for ${holder.holder_id}`, exc);
    return jsonResponse(
      {
        ok: false,
        code: "edition_unavailable",
        error: "Could not allocate edition serials right now. Please try again in a moment.",
      },
      503,
    );
  }
  const token = await signToken(
    { id: holder.holder_id, name: holder.display_name, badges, iat: holder.issued_at, ed: editions },
    env.BADGE_PRIVATE_KEY,
  );

  return jsonResponse({
    ok: true,
    token,
    holder: {
      id: holder.holder_id,
      name: holder.display_name,
      badges,
      editions,
      is_public: Boolean(holder.is_public),
      wall_status: holder.wall_status || "pending",
      iat: holder.issued_at,
    },
  });
}

interface CampaignRow {
  slug: string;
  badge_id: string;
  code: string;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  expires_at: number | null;
}

function escapeSqlLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function getDefaultEdgeCache(): Cache | null {
  try {
    const storage = (globalThis as unknown as { caches?: { default?: Cache } }).caches;
    return storage?.default ?? null;
  } catch {
    return null;
  }
}

async function handleHonorsWall(
  request: Request,
  env: HonorsEnv,
  ctx?: ExecutionContextLike,
): Promise<Response> {
  const url = new URL(request.url);
  const page = Math.max(1, Math.min(200, Number(url.searchParams.get("page") || "1") || 1));
  const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit") || "120") || 120));
  const badgeFilter = (url.searchParams.get("badge") || "").trim().slice(0, 48);
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, MAX_DISPLAY_NAME_CHARS);
  const sortMode = url.searchParams.get("sort") === "most" ? "most" : "newest";

  // Serve standard non-search pages from Cloudflare Edge Cache when available.
  const edgeCache = !q ? getDefaultEdgeCache() : null;
  let edgeCacheKey: Request | null = null;
  if (edgeCache) {
    try {
      const canonical = new URL(url.origin + url.pathname);
      canonical.searchParams.set("page", String(page));
      canonical.searchParams.set("limit", String(limit));
      canonical.searchParams.set("sort", sortMode);
      if (badgeFilter) canonical.searchParams.set("badge", badgeFilter);
      edgeCacheKey = new Request(canonical.toString(), { method: "GET" });
      const cached = await edgeCache.match(edgeCacheKey);
      if (cached) return cached;
    } catch {
      edgeCacheKey = null;
    }
  }

  const catalog = await loadCatalog(env);
  const catalogWithImages = catalog.map((item) =>
    CLIENT_LOCAL_ARTWORK.has(item.id) || item.image_url
      ? item
      : { ...item, image_url: `${url.origin}/badge/badges/${item.id}.svg` },
  );
  if (!env.HONORS_DB) {
    return jsonResponse(
      { ok: true, page, limit, total: 0, items: [], counters: {}, campaigns: [], catalog: catalogWithImages, revoked: [], self_claim: selfClaimStatus(env) },
      200,
      { "Cache-Control": "public, max-age=60" },
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const modeById = new Map(catalog.map((b) => [b.id, b.wall_mode]));
  const counterIds = catalog.filter((b) => b.wall_mode === "counter").map((b) => b.id);

  // 1. Fetch revoked list, active public campaigns, and counter aggregates in parallel (all indexed).
  // Failures are NOT degraded to empty data: a broken counter or campaign query
  // must not render as "0 badges" or "no live event" on the wall.
  const counterQuery = counterIds.length
    ? env.HONORS_DB.prepare(
        `SELECT e.badge_id, COUNT(*) AS cnt
         FROM badge_editions e
         WHERE e.badge_id IN (${counterIds.map(() => "?").join(", ")})
           AND NOT EXISTS (
             SELECT 1 FROM badge_holders h
             WHERE h.holder_id = e.holder_id AND h.revoked = 1
           )
         GROUP BY e.badge_id`,
      )
        .bind(...counterIds)
        .all<{ badge_id: string; cnt: number }>()
    : Promise.resolve({ results: [] as Array<{ badge_id: string; cnt: number }> });

  const campaignsQuery = env.HONORS_DB.prepare(
    `SELECT slug, badge_id, code, title_zh, title_en, summary_zh, summary_en, expires_at
     FROM honors_campaigns
     WHERE enabled = 1 AND (expires_at IS NULL OR expires_at > ?)
     ORDER BY updated_at DESC
     LIMIT 6`,
  )
    .bind(now)
    .all<CampaignRow>();

  const revokedQuery = env.HONORS_DB.prepare(
    "SELECT holder_id FROM badge_holders WHERE revoked = 1",
  ).all<Pick<HolderRow, "holder_id">>();

  // 2. Build SQL-pushed filters + pagination over approved public wall holders only.
  const isCounterFilter = Boolean(badgeFilter) && modeById.get(badgeFilter) === "counter";
  const whereClauses: string[] = [
    "is_public = 1",
    "wall_status = 'approved'",
    "revoked = 0",
  ];
  const whereParams: unknown[] = [];

  if (badgeFilter && !isCounterFilter) {
    whereClauses.push(
      "EXISTS (SELECT 1 FROM badge_editions e WHERE e.holder_id = badge_holders.holder_id AND e.badge_id = ?)",
    );
    whereParams.push(badgeFilter);
  } else if (!badgeFilter && counterIds.length > 0) {
    whereClauses.push(
      `EXISTS (SELECT 1 FROM badge_editions e WHERE e.holder_id = badge_holders.holder_id AND e.badge_id NOT IN (${counterIds.map(() => "?").join(", ")}))`,
    );
    whereParams.push(...counterIds);
  }

  if (q) {
    const likePattern = `%${escapeSqlLike(q)}%`;
    whereClauses.push(
      "(LOWER(display_name) LIKE ? ESCAPE '\\' OR LOWER(holder_id) LIKE ? ESCAPE '\\')",
    );
    whereParams.push(likePattern, likePattern);
  }

  const whereSql = whereClauses.join(" AND ");
  const offset = (page - 1) * limit;

  const orderByClause =
    sortMode === "most"
      ? counterIds.length > 0
        ? `(SELECT COUNT(*) FROM badge_editions e WHERE e.holder_id = badge_holders.holder_id AND e.badge_id NOT IN (${counterIds.map(() => "?").join(", ")})) DESC, seq DESC`
        : "(SELECT COUNT(*) FROM badge_editions e WHERE e.holder_id = badge_holders.holder_id) DESC, seq DESC"
      : "seq DESC";
  const orderParams = sortMode === "most" && counterIds.length > 0 ? [...counterIds] : [];

  const totalQuery = isCounterFilter
    ? Promise.resolve({ total: 0 } as { total: number } | null)
    : env.HONORS_DB.prepare(`SELECT COUNT(*) AS total FROM badge_holders WHERE ${whereSql}`)
        .bind(...whereParams)
        .first<{ total: number }>();

  const pageQuery = isCounterFilter
    ? Promise.resolve({ results: [] as Array<Pick<HolderRow, "holder_id" | "display_name" | "badges_json">> })
    : env.HONORS_DB.prepare(
        `SELECT holder_id, display_name, badges_json
         FROM badge_holders
         WHERE ${whereSql}
         ORDER BY ${orderByClause}
         LIMIT ? OFFSET ?`,
      )
        .bind(...whereParams, ...orderParams, limit, offset)
        .all<Pick<HolderRow, "holder_id" | "display_name" | "badges_json">>();

  let wallData: [
    { results?: Array<Pick<HolderRow, "holder_id">> },
    { results?: CampaignRow[] },
    { results?: Array<{ badge_id: string; cnt: number }> },
    { total: number } | null,
    { results?: Array<Pick<HolderRow, "holder_id" | "display_name" | "badges_json">> },
  ];
  try {
    wallData = await Promise.all([revokedQuery, campaignsQuery, counterQuery, totalQuery, pageQuery]);
  } catch (exc) {
    console.error("[honors] wall statistics/campaign query failed", exc);
    return jsonResponse(
      {
        ok: false,
        code: "wall_unavailable",
        error: "Community honors data is temporarily unavailable. Please try again shortly.",
      },
      503,
    );
  }
  const [revokedRes, campaignsRes, counterRes, totalRow, pageRes] = wallData;

  const counters: Record<string, number> = {};
  for (const cRow of counterRes.results || []) {
    if (cRow.badge_id && Number(cRow.cnt) > 0) {
      counters[cRow.badge_id] = Number(cRow.cnt);
    }
  }

  const pageRows = pageRes.results || [];
  const editionsByHolder = new Map<string, Record<string, number>>();
  // 3. Fetch edition serials ONLY for the current page's holders (chunked <=50 to stay well under D1 100-param limit).
  if (pageRows.length > 0) {
    const holderIds = pageRows.map((r) => r.holder_id);
    const chunkQueries: Array<Promise<{ results?: Array<{ holder_id: string; badge_id: string; edition_no: number }> }>> = [];
    for (let i = 0; i < holderIds.length; i += 50) {
      const chunk = holderIds.slice(i, i + 50);
      chunkQueries.push(
        env.HONORS_DB.prepare(
          `SELECT holder_id, badge_id, edition_no
           FROM badge_editions
           WHERE holder_id IN (${chunk.map(() => "?").join(", ")})`,
        )
          .bind(...chunk)
          .all<{ holder_id: string; badge_id: string; edition_no: number }>()
          .catch((exc: unknown) => {
            console.error("[honors] failed to read wall edition serials", exc);
            return { results: [] };
          }),
      );
    }
    const editionChunks = await Promise.all(chunkQueries);
    for (const chunkRes of editionChunks) {
      for (const edRow of chunkRes.results || []) {
        if (!edRow.holder_id || !edRow.badge_id || !Number(edRow.edition_no)) continue;
        let map = editionsByHolder.get(edRow.holder_id);
        if (!map) {
          map = {};
          editionsByHolder.set(edRow.holder_id, map);
        }
        map[edRow.badge_id] = Number(edRow.edition_no);
      }
    }
  }

  const items: Array<{ id: string; name: string; badges: string[]; editions?: Record<string, number> }> = [];
  for (const row of pageRows) {
    let badges: string[] = [];
    try {
      badges = JSON.parse(row.badges_json) as string[];
    } catch {
      continue;
    }
    const publicBadges = badges.filter((bid) => modeById.get(bid) !== "counter");
    if (!publicBadges.length) continue;

    const holderEds = editionsByHolder.get(row.holder_id);
    const filteredEds: Record<string, number> = {};
    if (holderEds) {
      for (const bid of publicBadges) {
        if (holderEds[bid]) filteredEds[bid] = holderEds[bid];
      }
    }
    items.push({
      id: row.holder_id,
      name: row.display_name,
      badges: publicBadges,
      ...(Object.keys(filteredEds).length ? { editions: filteredEds } : {}),
    });
  }

  const total = Number(totalRow?.total ?? items.length);
  const revoked = (revokedRes.results || []).map((r) => r.holder_id);
  const campaigns: Array<PublicCampaign> = (campaignsRes.results || []).map((c) => ({
    slug: c.slug,
    badge_id: c.badge_id,
    // A multi-badge campaign keeps its ids comma-joined in D1; the array is the normalized form.
    badge_ids: c.badge_id.split(",").map((id) => id.trim()).filter(Boolean),
    code: c.code,
    title_zh: c.title_zh,
    title_en: c.title_en,
    summary_zh: c.summary_zh || "",
    summary_en: c.summary_en || "",
    expires_at: c.expires_at ? Number(c.expires_at) : null,
  }));

  // The self-claim activity rides in the campaigns list so the redeem strip and
  // the wall banner advertise it like any campaign; `claim` marks it codeless
  // (the button claims directly instead of filling a code).
  const claim = selfClaimStatus(env);
  if (claim.open) {
    const entry = catalogWithImages.find((item) => item.id === claim.badge_id);
    const entryName = (entry?.name ?? {}) as Record<string, string>;
    const nameZh = entryName["zh-CN"] || claim.badge_id;
    const nameEn = entryName.en || claim.badge_id;
    campaigns.push({
      slug: `self_claim_${claim.badge_id}`,
      badge_id: claim.badge_id,
      badge_ids: [claim.badge_id],
      code: "",
      title_zh: `${nameZh}限时领取`,
      title_en: `${nameEn} Limited-Time Claim`,
      summary_zh: `完成人机验证即可直接领取「${nameZh}」纪念勋章，同一网络限领一份。`,
      summary_en: `Pass the human check and claim your ${nameEn} badge directly, one per network.`,
      expires_at: claim.until,
      claim: true,
    });
  }

  // Keep the catalog/wall fresh: browsers always revalidate so a redeploy shows
  // new badges on a normal refresh, while the edge still absorbs bursts.
  const cacheHeader = q
    ? "public, max-age=0, s-maxage=15"
    : "public, max-age=0, s-maxage=60";

  const response = jsonResponse(
    { ok: true, page, limit, total, items, counters, campaigns, catalog: catalogWithImages, revoked, self_claim: selfClaimStatus(env) },
    200,
    { "Cache-Control": cacheHeader },
  );

  if (edgeCache && edgeCacheKey) {
    try {
      const putPromise = edgeCache.put(edgeCacheKey, response.clone());
      if (ctx?.waitUntil) {
        ctx.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    } catch {
      // Ignore edge cache write failures
    }
  }

  // Background drain: a notification left by a crash or failed send is
  // retried on ordinary site traffic, even if its holder never replays.
  if (ctx?.waitUntil) {
    ctx.waitUntil(drainReviewOutbox(env, 5));
  }

  return response;
}

/** Byte-level constant-time comparison (via fixed-length SHA-256 digests). */
async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(digestA);
  const bytesB = new Uint8Array(digestB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i]! ^ bytesB[i]!;
  }
  return diff === 0;
}

async function handleAdminCreateCodes(request: Request, env: HonorsEnv): Promise<Response> {
  // H05: Official production code minting is consolidated in private honors-ops Actions.
  // Public Worker admin minting is fail-closed disabled by default unless explicitly opted in.
  const explicitlyEnabled = String(env.ENABLE_LEGACY_ADMIN_API || "").trim().toLowerCase() === "true";
  const secret = (env.ADMIN_SECRET || "").trim();
  if (!explicitlyEnabled || !secret || !env.HONORS_DB) {
    return jsonResponse(
      { ok: false, code: "admin_disabled", error: "Admin code minting endpoint is disabled." },
      403,
    );
  }
  const auth = request.headers.get("Authorization") || "";
  if (!(await timingSafeEqual(auth, `Bearer ${secret}`))) {
    return jsonResponse({ ok: false, error: "Unauthorized." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const rawBadges = Array.isArray(body.badges) ? body.badges.map(String) : [];
  const badges = dedupeBadges([rawBadges]);
  const knownIds = new Set(BUILTIN_CATALOG.map((b) => b.id));
  if (!badges.length || badges.some((id) => !knownIds.has(id))) {
    return jsonResponse({ ok: false, error: "At least one valid published badge ID is required." }, 400);
  }
  // Reject booleans explicitly: Number(true) would otherwise pass as 1.
  const rawCount =
    body.count === undefined
      ? 1
      : typeof body.count === "number"
        ? body.count
        : typeof body.count === "string" && /^\d+$/.test(body.count.trim())
          ? Number(body.count.trim())
          : Number.NaN;
  if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > 200) {
    return jsonResponse({ ok: false, error: "count must be an integer between 1 and 200." }, 400);
  }
  const count = rawCount;

  // Restrict batch labels to a safe charset and reserve the internal
  // self-claim batch so admin minting cannot impersonate the review flow.
  let batch = "admin";
  if (body.batch !== undefined && body.batch !== null) {
    if (typeof body.batch !== "string") {
      return jsonResponse({ ok: false, error: "batch must be a string." }, 400);
    }
    const trimmedBatch = body.batch.trim();
    if (trimmedBatch) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,47}$/.test(trimmedBatch)) {
        return jsonResponse(
          {
            ok: false,
            error: "batch may only use letters, digits, dot, underscore, or hyphen (max 48 characters).",
          },
          400,
        );
      }
      if (trimmedBatch.toLowerCase() === "self_claim") {
        return jsonResponse({ ok: false, error: "batch 'self_claim' is reserved." }, 400);
      }
      batch = trimmedBatch;
    }
  }
  const now = Math.floor(Date.now() / 1000);
  const badgeJson = JSON.stringify(badges);

  const codes: string[] = [];
  const statements: D1PreparedStatementLike[] = [];
  for (let i = 0; i < count; i += 1) {
    const code = generateReadableCode();
    const hash = await sha256Hex(code);
    codes.push(code);
    statements.push(
      env.HONORS_DB.prepare(
        "INSERT INTO redemption_codes (code_hash, badge_ids_json, batch, status, created_at) VALUES (?, ?, ?, 'unused', ?)",
      ).bind(hash, badgeJson, batch, now),
    );
  }

  await env.HONORS_DB.batch(statements);
  return jsonResponse({ ok: true, batch, badges, count: codes.length, codes });
}

const SUBMITTABLE_BADGES = new Set(["world_weaver", "chronicler", "arcane_forger", "bug_hunter", "pioneer", "other"]);
const SUBMIT_ACTION = "honors_submit";
const SUBMIT_MAX_BODY_BYTES = 4096;
const SUBMIT_MAX_PER_IP_24H = 3;
const SUBMIT_MAX_GLOBAL_24H = 100;
const SUBMIT_URL_DEDUPE_SECONDS = 7 * 86400;

function sanitizeInlineText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(CONTROL_OR_INVISIBLE_RE, " ")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function sanitizeMultilineText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw
    // Keep \n, strip all other control/bidi chars
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, maxLen);
}

function neutralizeMarkdownCode(text: string): string {
  return text.replace(/`/g, "'").replace(/@/g, "@\u200B");
}

function validateSubmissionUrl(raw: unknown): { ok: true; url: string; host: string } | { ok: false; error: string } {
  const cleaned = sanitizeInlineText(raw, 320);
  if (!cleaned || cleaned.length < 10 || cleaned.length > 300) {
    return { ok: false, error: "Please provide a valid https:// link (10–300 characters)." };
  }
  if (/[\s<>[\]`"'\\]/.test(cleaned)) {
    return { ok: false, error: "Work link contains unsupported characters." };
  }
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return { ok: false, error: "Work link must be a valid https:// URL." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Work link must start with https://." };
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".") || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return { ok: false, error: "Work link must point to a public website." };
  }
  return { ok: true, url: parsed.toString(), host };
}

async function verifyTurnstileToken(
  token: string,
  clientIp: string,
  env: HonorsEnv,
): Promise<boolean> {
  const secret = (env.TURNSTILE_SECRET || "").trim();
  const expectedHostnames = new Set(
    (env.TURNSTILE_HOSTNAMES || "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
  if (!secret || expectedHostnames.size === 0) return false;
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return false;

  const form = new URLSearchParams({
    secret,
    response: token,
  });
  if (clientIp) form.set("remoteip", clientIp);

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: form,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
    };
    const hostname = String(data.hostname || "").toLowerCase();
    return Boolean(
      data.success === true &&
        data.action === SUBMIT_ACTION &&
        expectedHostnames.has(hostname),
    );
  } catch {
    // Fail closed on network/timeout/JSON errors
    return false;
  }
}

/** Gate a public endpoint on Turnstile before it touches D1. Returns an error response when blocked. */
async function requireTurnstile(
  request: Request,
  body: Record<string, unknown>,
  env: HonorsEnv,
): Promise<Response | null> {
  if (!(env.TURNSTILE_SECRET || "").trim()) {
    return jsonResponse(
      { ok: false, code: "turnstile_unavailable", error: "Human verification is not configured." },
      503,
    );
  }
  const token = typeof body.turnstile_token === "string" ? body.turnstile_token.trim() : "";
  const clientIp = (request.headers.get("CF-Connecting-IP") || "").trim();
  if (!(await verifyTurnstileToken(token, clientIp, env))) {
    return jsonResponse(
      { ok: false, code: "turnstile_failed", error: "Human verification failed or expired. Please verify again." },
      403,
    );
  }
  return null;
}

async function handleSubmitWork(request: Request, env: HonorsEnv): Promise<Response> {
  const repo = (env.GITHUB_REVIEW_REPO || "").trim();
  const ghToken = (env.GITHUB_REVIEW_TOKEN || "").trim();
  if (!env.HONORS_DB || !env.TURNSTILE_SECRET || !repo || !ghToken) {
    return jsonResponse(
      {
        ok: false,
        code: "submission_unavailable",
        error: "Submission channel is temporarily unavailable. Please reach us via GitHub or QQ group.",
      },
      503,
    );
  }

  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > SUBMIT_MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, code: "payload_too_large", error: "Request body is too large." }, 413);
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid request body." }, 400);
  }
  if (new TextEncoder().encode(rawText).byteLength > SUBMIT_MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, code: "payload_too_large", error: "Request body is too large." }, 413);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object") throw new Error("not object");
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
  }

  // Honeypot trap for simple automated bots
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return jsonResponse({ ok: false, code: "invalid_request", error: "Invalid request." }, 400);
  }

  const badgeId = sanitizeInlineText(body.badge_id, 48);
  if (!SUBMITTABLE_BADGES.has(badgeId)) {
    return jsonResponse({ ok: false, code: "invalid_badge", error: "Please choose a valid badge category." }, 400);
  }

  const urlCheck = validateSubmissionUrl(body.work_url);
  if (!urlCheck.ok) {
    return jsonResponse({ ok: false, code: "invalid_url", error: urlCheck.error }, 400);
  }

  const contact = sanitizeInlineText(body.contact, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact)) {
    return jsonResponse(
      { ok: false, code: "invalid_contact", error: "Please provide a valid email address." },
      400,
    );
  }

  const note = sanitizeMultilineText(body.note, 300);
  const turnstileToken = typeof body.turnstile_token === "string" ? body.turnstile_token.trim() : "";
  const clientIp =
    (request.headers.get("CF-Connecting-IP") || "").trim() ||
    (request.headers.get("X-Forwarded-For") || "").split(",")[0]?.trim() ||
    "";

  const verified = await verifyTurnstileToken(turnstileToken, clientIp, env);
  if (!verified) {
    return jsonResponse(
      {
        ok: false,
        code: "turnstile_failed",
        error: "Human verification failed or expired. Please complete the check and try again.",
      },
      403,
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const ipHash = await sha256Hex(`submit-ip:${clientIp || "unknown"}`);
  const urlHash = await sha256Hex(`submit-url:${urlCheck.url.toLowerCase()}`);

  // Known limitation: this quota is a COUNT-then-INSERT without a transaction,
  // so concurrent submissions can slip a few entries past the daily cap. Not
  // worth a D1 transaction today — a Turnstile token is single-use, so
  // exploiting it requires solving one per submission.
  const [ipCountRow, urlDupRow, globalCountRow] = await Promise.all([
    env.HONORS_DB.prepare(
      "SELECT COUNT(*) AS cnt FROM honors_submissions WHERE ip_hash = ? AND created_at > ?",
    )
      .bind(ipHash, now - 86400)
      .first<{ cnt: number }>(),
    env.HONORS_DB.prepare(
      "SELECT id FROM honors_submissions WHERE work_url_hash = ? AND created_at > ? LIMIT 1",
    )
      .bind(urlHash, now - SUBMIT_URL_DEDUPE_SECONDS)
      .first<{ id: number }>(),
    env.HONORS_DB.prepare(
      "SELECT COUNT(*) AS cnt FROM honors_submissions WHERE created_at > ?",
    )
      .bind(now - 86400)
      .first<{ cnt: number }>(),
  ]);

  if ((ipCountRow?.cnt ?? 0) >= SUBMIT_MAX_PER_IP_24H) {
    return jsonResponse(
      {
        ok: false,
        code: "rate_limited",
        error: "Too many submissions from your network today. Please try again tomorrow.",
      },
      429,
    );
  }
  if (urlDupRow) {
    return jsonResponse(
      {
        ok: false,
        code: "duplicate_submission",
        error: "This work link was already submitted recently and is awaiting review.",
      },
      409,
    );
  }
  if ((globalCountRow?.cnt ?? 0) >= SUBMIT_MAX_GLOBAL_24H) {
    return jsonResponse(
      {
        ok: false,
        code: "global_limit",
        error: "Submission queue is busy today. Please try again later.",
      },
      429,
    );
  }

  const safeBadge = neutralizeMarkdownCode(badgeId);
  const safeHost = neutralizeMarkdownCode(urlCheck.host);
  const safeContact = neutralizeMarkdownCode(contact);
  const safeNote = (note || "(无)").replace(/```/g, "'''").replace(/@/g, "@\u200B");

  const issueTitle = `[投稿] ${safeBadge} · ${safeHost}`;
  const issueBody = [
    "### 社区作品投稿 / 勋章申请",
    "",
    `- **申请勋章**: \`${safeBadge}\``,
    `- **作品/贡献链接**: ${urlCheck.url}`,
    `- **接收邮箱**: \`${safeContact}\``,
    `- **提交时间 (UTC)**: \`${new Date(now * 1000).toISOString()}\``,
    "",
    "#### 补充说明",
    "```text",
    safeNote,
    "```",
    "",
    "---",
    "审核通过后，请在 `Actions → Generate Redemption Codes` 生成对应勋章兑换码，并私发给上面的联系方式，完成后手动关闭本 Issue。",
  ].join("\n");

  const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ghToken}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "diceframe-honors-worker",
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      title: issueTitle,
      body: issueBody,
      labels: ["submission"],
    }),
  });

  if (!ghRes.ok) {
    return jsonResponse(
      {
        ok: false,
        code: "upstream_error",
        error: "Failed to record submission. Please try again later.",
      },
      502,
    );
  }

  await env.HONORS_DB.prepare(
    "INSERT INTO honors_submissions (ip_hash, badge_id, work_url_hash, created_at) VALUES (?, ?, ?, ?)",
  )
    .bind(ipHash, badgeId, urlHash, now)
    .run();

  return jsonResponse({ ok: true }, 201);
}

function randomCode(len: number): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i += 1) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

async function handleSelfClaim(request: Request, env: HonorsEnv): Promise<Response> {
  if (!env.HONORS_DB) {
    return jsonResponse({ ok: false, error: "Honors issuer is not configured." }, 503);
  }
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("not object");
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
  }
  const gate = await requireTurnstile(request, body, env);
  if (gate) return gate;

  const rawSecret = typeof body.claim_secret === "string" ? body.claim_secret.trim() : "";
  const normalizedSecret = normalizeClaimSecret(rawSecret);
  if (rawSecret && !normalizedSecret) {
    return jsonResponse(
      { ok: false, code: "invalid_claim_secret", error: "Invalid claim secret." },
      400,
    );
  }
  const secret = normalizedSecret || newClaimSecret();
  const secretHash = await claimSecretHash(secret);

  // A retry (or a new device) that presents the same secret gets the same
  // code back, even after a lost HTTP response. The secret is the credential;
  // the requesting IP is irrelevant for re-fetch, so a shared network cannot
  // read someone else's code.
  const storedClaim = await env.HONORS_DB.prepare(
    "SELECT badge_id, code_cipher, code_iv, secret_hash FROM honors_claim_secrets WHERE secret_hash = ?",
  )
    .bind(secretHash)
    .first<{ badge_id: string; code_cipher: string; code_iv: string; secret_hash: string }>();
  if (storedClaim) {
    // Recovery only needs the secret: the activity may have closed, switched
    // badge or been disabled since the code was issued, and that must not take
    // away a code the holder already earned.
    const recovered = await openClaimCode(secret, storedClaim.code_cipher, storedClaim.code_iv);
    if (!recovered) {
      console.error("[honors] stored self-claim code could not be opened");
      return jsonResponse(
        { ok: false, code: "claim_failed", error: "Could not re-open the issued code. Please contact us." },
        500,
      );
    }
    const codeRow = await env.HONORS_DB.prepare(
      "SELECT status FROM redemption_codes WHERE code_hash = ?",
    )
      .bind(await sha256Hex(recovered))
      .first<{ status: string }>();
    return jsonResponse({
      ok: true,
      code: recovered,
      claim_secret: secret,
      used: Boolean(codeRow && codeRow.status !== "unused"),
      replayed: true,
    });
  }

  const badgeId = (env.SELF_CLAIM_BADGE || "").trim();
  if (!BADGE_ID_RE.test(badgeId)) {
    return jsonResponse({ ok: false, code: "claim_disabled", error: "Self-service claim is not open." }, 403);
  }

  const now = Math.floor(Date.now() / 1000);
  const untilRaw = (env.SELF_CLAIM_UNTIL || "").trim();
  const until = untilRaw && Number.isFinite(Number(untilRaw)) ? Number(untilRaw) : null;
  if (until !== null && now > until) {
    return jsonResponse({ ok: false, code: "claim_closed", error: "This claim has closed." }, 410);
  }
  // 0 means "no cap". The cap counts claims, not redemptions: an issued code
  // that was never redeemed still used up one of the slots.
  const capRaw = (env.SELF_CLAIM_CAP || "").trim();
  const parsedCap = capRaw && Number.isFinite(Number(capRaw)) ? Math.floor(Number(capRaw)) : 0;
  const cap = Math.max(0, parsedCap);

  const clientIp =
    (request.headers.get("CF-Connecting-IP") || "").trim() ||
    ((request.headers.get("X-Forwarded-For") || "").split(",")[0] || "").trim() ||
    "unknown";
  const claimantHash = await sha256Hex(`self-claim:${clientIp}`);

  // A friendly pre-check for the common case. The batch below enforces both
  // rules again inside one transaction, so two simultaneous requests can
  // neither both claim for one address nor take the last slot twice.
  const existing = await env.HONORS_DB.prepare(
    "SELECT 1 FROM honors_self_claims WHERE claimant_hash = ? AND badge_id = ? LIMIT 1",
  )
    .bind(claimantHash, badgeId)
    .first();
  if (existing) {
    return jsonResponse(
      { ok: false, code: "already_claimed", error: "You have already claimed; please use the code you received." },
      409,
    );
  }

  // The window only closes *claiming*: a code that was already issued stays
  // redeemable, so no `expires_at` is written here.
  const code = `DF-${randomCode(16)}`;
  // A claim row's `created_at` carries a per-request stamp (microsecond
  // resolution, random sub-second part) instead of whole seconds: the code and
  // secret statements below have to address exactly the row the first
  // statement inserted in *this* batch, never an earlier claim by the same
  // person that shares the same second.
  const claimStamp = now * 1_000_000 + Math.floor(Math.random() * 1_000_000);
  const codeHash = await sha256Hex(code);
  const sealed = await sealClaimCode(secret, code);
  try {
    const [claimResult, codeResult, secretResult] = await env.HONORS_DB.batch([
      // 1. Record the claim, but only while the badge is under its cap. The
      //    (claimant_hash, badge_id) primary key is the per-person lock.
      env.HONORS_DB.prepare(
        "INSERT INTO honors_self_claims (claimant_hash, badge_id, created_at) " +
          "SELECT ?, ?, ? WHERE ? = 0 OR (SELECT COUNT(*) FROM honors_self_claims WHERE badge_id = ?) < ?",
      ).bind(claimantHash, badgeId, claimStamp, cap, badgeId, cap),
      // 2. Mint the personal code, and only if step 1 really recorded the
      //    claim. Either both rows exist afterwards or neither does, so a
      //    lost race never leaves an orphan code behind.
      env.HONORS_DB.prepare(
        "INSERT INTO redemption_codes (code_hash, badge_ids_json, batch, status, created_at, max_uses, used_count) " +
          "SELECT ?, ?, 'self_claim', 'unused', ?, 1, 0 " +
          "WHERE EXISTS (SELECT 1 FROM honors_self_claims WHERE claimant_hash = ? AND badge_id = ? AND created_at = ?)",
      ).bind(codeHash, JSON.stringify([badgeId]), now, claimantHash, badgeId, claimStamp),
      // 3. Store the sealed code under a hash of the browser-generated secret.
      //    A later retry with the same secret can reopen exactly this code; the
      //    database alone never holds it in plaintext.
      env.HONORS_DB.prepare(
        "INSERT INTO honors_claim_secrets (claimant_hash, badge_id, secret_hash, code_cipher, code_iv, created_at) " +
          "SELECT ?, ?, ?, ?, ?, ? " +
          "WHERE EXISTS (SELECT 1 FROM honors_self_claims WHERE claimant_hash = ? AND badge_id = ? AND created_at = ?)",
      ).bind(
        claimantHash,
        badgeId,
        secretHash,
        sealed.cipher,
        sealed.iv,
        now,
        claimantHash,
        badgeId,
        claimStamp,
      ),
    ]);
    if (
      Number(claimResult?.meta?.changes || 0) !== 1 ||
      Number(codeResult?.meta?.changes || 0) !== 1 ||
      Number(secretResult?.meta?.changes || 0) !== 1
    ) {
      return jsonResponse(
        { ok: false, code: "claim_full", error: "All available claims have been taken." },
        409,
      );
    }
  } catch (exc) {
    const message = exc instanceof Error ? exc.message : String(exc);
    if (/UNIQUE constraint failed/i.test(message) && /honors_self_claims/i.test(message)) {
      return jsonResponse(
        { ok: false, code: "already_claimed", error: "You have already claimed; please use the code you received." },
        409,
      );
    }
    console.error("[honors] self-claim could not issue a code", exc);
    return jsonResponse({ ok: false, code: "claim_failed", error: "Could not issue a code right now." }, 500);
  }
  return jsonResponse({ ok: true, code, claim_secret: secret });
}

async function handleBadgeImage(
  id: string,
  env: HonorsEnv,
  headOnly = false,
): Promise<Response> {
  if (!BADGE_ID_RE.test(id)) return new Response("Not found", { status: 404 });
  const catalog = await loadCatalog(env);
  const entry = catalog.find((item) => item.id === id);
  if (!entry) return new Response("Not found", { status: 404 });
  const svg = buildSiteBadgeSvg(
    entry as Parameters<typeof buildSiteBadgeSvg>[0],
    `img-${id}`,
  );
  return new Response(headOnly ? null : svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

export async function handleHonorsApi(
  request: Request,
  env: HonorsEnv,
  ctx?: ExecutionContextLike,
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/^\/badge(?=\/|$)/, "") || "/";

  const badgeImage = /^\/badges\/([a-z0-9][a-z0-9_-]{0,47})\.svg$/.exec(pathname);
  if ((request.method === "GET" || request.method === "HEAD") && badgeImage) {
    return handleBadgeImage(badgeImage[1], env, request.method === "HEAD");
  }
  if (request.method === "POST" && pathname === "/api/claim") {
    return handleSelfClaim(request, env);
  }

  if (request.method === "GET" && pathname === "/api/health") {
    return jsonResponse({ ok: true, service: "diceframe-honors" });
  }
  if (request.method === "GET" && pathname === "/api/honors") {
    return handleHonorsWall(request, env, ctx);
  }
  if (request.method === "POST" && pathname === "/api/redeem") {
    return handleRedeem(request, env, ctx);
  }
  if (request.method === "POST" && pathname === "/api/recover") {
    return handleRecover(request, env);
  }
  if (request.method === "POST" && pathname === "/api/submit") {
    return handleSubmitWork(request, env);
  }
  if (request.method === "POST" && pathname === "/api/admin/codes") {
    return handleAdminCreateCodes(request, env);
  }
  return jsonResponse({ ok: false, error: "Not found" }, 404);
}
