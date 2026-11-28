/**
 * DiceFrame Honors API mounted at `/badge/api/*` on `diceframe-official`.
 *
 * - Validates display names against length, URL/domain, phone/QQ digit runs,
 *   invisible/control characters, and optional secret blocked terms.
 * - Issues offline Ed25519 credentials immediately (`DFB1.<b64url>.<sig>`).
 * - Places public wall submissions in `wall_status = 'pending'` until approved
 *   via the private organizer repository (`GITHUB_REVIEW_REPO`).
 */

export interface HonorsEnv {
  HONORS_DB?: D1DatabaseLike;
  /** PKCS#8 DER Ed25519 private key encoded as base64url (Cloudflare Secret). */
  BADGE_PRIVATE_KEY?: string;
  /** Optional Bearer token for POST /badge/api/admin/codes (Cloudflare Secret). */
  ADMIN_SECRET?: string;
  /** Optional remote badge catalog JSON URL (e.g. from diceframe-content). */
  HONORS_CATALOG_URL?: string;
  /** Optional comma-separated blocked terms for display name filtering (Cloudflare Secret). */
  HONORS_BLOCKED_TERMS?: string;
  /** Private GitHub repo receiving pending wall-review issues, e.g. "diceframe/honors-ops". */
  GITHUB_REVIEW_REPO?: string;
  /** Fine-grained GitHub token scoped ONLY to Issues:Write on GITHUB_REVIEW_REPO (Cloudflare Secret). */
  GITHUB_REVIEW_TOKEN?: string;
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
    id: "lantern_keeper",
    category: "tribute",
    shape: "diamond",
    wall_mode: "listed",
    theme: "lantern",
    craft: { "zh-CN": "绯红曜石釉面 × 暖调玫瑰金", en: "Crimson Glaze × Warm Rose Gold" },
    name: { "zh-CN": "灯火守护者", en: "Lantern Keeper" },
    subtitle: { "zh-CN": "灯火港湾 · 特别致谢", en: "Lantern Harbor Tribute" },
    description: {
      "zh-CN": "呼应官方入门模组「灯火港湾」，授予长期守护与特别支持社区的灯塔。",
      en: "Inspired by Lantern Harbor, honoring those who keep the community lantern lit.",
    },
    obtain_hint: {
      "zh-CN": "长期陪伴、特别支持项目发展或参与官方特别致谢活动获得。",
      en: "Awarded for sustained support and special community appreciation.",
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

function canonicalPayloadJson(payload: {
  id: string;
  name: string;
  badges: string[];
  iat: number;
}): string {
  return JSON.stringify({
    badges: payload.badges,
    iat: payload.iat,
    id: payload.id,
    name: payload.name,
  });
}

async function signToken(
  payload: { id: string; name: string; badges: string[]; iat: number },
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

function extractHolderIdFromToken(token: string): string | null {
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) return null;
  try {
    const json = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]))) as Record<
      string,
      unknown
    >;
    const id = typeof json.id === "string" ? json.id.trim() : "";
    return HOLDER_ID_RE.test(id) ? id : null;
  } catch {
    return null;
  }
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

async function notifyPrivateReviewIssue(
  env: HonorsEnv,
  info: {
    holderId: string;
    displayName: string;
    badges: string[];
    batch: string;
    isUpdate: boolean;
  },
): Promise<void> {
  const repo = (env.GITHUB_REVIEW_REPO || "").trim();
  const token = (env.GITHUB_REVIEW_TOKEN || "").trim();
  if (!repo || !token) return;

  const title = `[待审] ${info.holderId} · ${info.displayName}`;
  const body = [
    "### 荣誉墙署名待审核",
    "",
    `- **holder_id**: \`${info.holderId}\``,
    `- **display_name**: ${info.displayName}`,
    `- **badges**: \`${info.badges.join(", ")}\``,
    `- **batch**: \`${info.batch}\``,
    `- **type**: ${info.isUpdate ? "合并/更新铭牌" : "首次兑换"}`,
    "",
    "---",
    "- 给本 Issue 打上 **`approved`** 标签 → 自动审核通过并公开上墙，随后自动关闭 Issue。",
    "- 给本 Issue 打上 **`rejected`** 标签或直接关闭 → 驳回，不会展示在公开荣誉墙。",
  ].join("\n");

  try {
    await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "diceframe-honors-worker",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({
        title,
        body,
        labels: ["pending"],
      }),
    });
  } catch {
    // Non-fatal: D1 still retains wall_status = 'pending' for manual review
  }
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

  const rawCode = typeof body.code === "string" ? normalizeCode(body.code) : "";
  if (rawCode.length < 6 || rawCode.length > 64) {
    return jsonResponse({ ok: false, code: "invalid_code", error: "Invalid redemption code." }, 400);
  }

  const nameCheck = validateDisplayName(body.display_name, env.HONORS_BLOCKED_TERMS);
  if (!nameCheck.ok) {
    return jsonResponse({ ok: false, code: nameCheck.code, error: nameCheck.error }, 400);
  }
  const displayName = nameCheck.value;

  const isPublic = body.is_public === false ? 0 : 1;
  const existingToken = typeof body.existing_token === "string" ? body.existing_token.trim() : "";

  const codeHash = await sha256Hex(rawCode);
  const codeRow = await env.HONORS_DB.prepare(
    "SELECT code_hash, badge_ids_json, batch, status, holder_id, claimed_at FROM redemption_codes WHERE code_hash = ?",
  )
    .bind(codeHash)
    .first<CodeRow>();

  if (!codeRow) {
    return jsonResponse({ ok: false, code: "code_not_found", error: "Redemption code not found." }, 404);
  }

  if (codeRow.status !== "unused") {
    return jsonResponse(
      {
        ok: false,
        code: "code_already_claimed",
        error: "This redemption code has already been claimed. Use Recover to retrieve your credential.",
      },
      409,
    );
  }

  const newBadges = JSON.parse(codeRow.badge_ids_json) as string[];
  const now = Math.floor(Date.now() / 1000);

  let holderRow: HolderRow | null = null;
  if (existingToken) {
    const existingHolderId = extractHolderIdFromToken(existingToken);
    if (!existingHolderId) {
      return jsonResponse(
        { ok: false, code: "invalid_existing_token", error: "Existing credential format is invalid." },
        400,
      );
    }
    const candidate = await env.HONORS_DB.prepare(
      "SELECT seq, holder_id, display_name, badges_json, is_public, wall_status, revoked, issued_at, updated_at FROM badge_holders WHERE holder_id = ? AND revoked = 0",
    )
      .bind(existingHolderId)
      .first<HolderRow>();
    if (!candidate) {
      return jsonResponse(
        { ok: false, code: "existing_holder_not_found", error: "Existing honor plaque not found or revoked." },
        404,
      );
    }
    const candidateBadges = JSON.parse(candidate.badges_json) as string[];
    const expectedExisting = await signToken(
      {
        id: candidate.holder_id,
        name: candidate.display_name,
        badges: candidateBadges,
        iat: candidate.issued_at,
      },
      env.BADGE_PRIVATE_KEY,
    );
    if (expectedExisting !== existingToken) {
      return jsonResponse(
        { ok: false, code: "invalid_existing_token", error: "Existing credential signature verification failed." },
        403,
      );
    }
    holderRow = candidate;
  }

  let finalHolderId: string;
  let finalBadges: string[];
  let finalIssuedAt: number;
  let wallStatus: "pending" | "approved" | "private";
  let shouldNotifyReview = false;

  if (holderRow) {
    finalHolderId = holderRow.holder_id;
    const prevBadges = JSON.parse(holderRow.badges_json) as string[];
    finalBadges = dedupeBadges([prevBadges, newBadges]);
    finalIssuedAt = holderRow.issued_at;

    // Keep already-approved status only if display name is unchanged and still public.
    const unchangedApproved =
      isPublic === 1 &&
      holderRow.wall_status === "approved" &&
      holderRow.display_name === displayName;
    wallStatus = isPublic === 0 ? "private" : unchangedApproved ? "approved" : "pending";
    shouldNotifyReview = wallStatus === "pending";

    const claimResult = await env.HONORS_DB.prepare(
      "UPDATE redemption_codes SET status = 'claimed', holder_id = ?, claimed_at = ? WHERE code_hash = ? AND status = 'unused'",
    )
      .bind(finalHolderId, now, codeHash)
      .run();

    if (!claimResult.meta.changes) {
      return jsonResponse({ ok: false, code: "code_already_claimed", error: "Redemption code already claimed." }, 409);
    }

    await env.HONORS_DB.prepare(
      "UPDATE badge_holders SET display_name = ?, badges_json = ?, is_public = ?, wall_status = ?, updated_at = ? WHERE holder_id = ?",
    )
      .bind(displayName, JSON.stringify(finalBadges), isPublic, wallStatus, now, finalHolderId)
      .run();
  } else {
    finalBadges = dedupeBadges([newBadges]);
    finalIssuedAt = now;
    wallStatus = isPublic === 1 ? "pending" : "private";
    shouldNotifyReview = wallStatus === "pending";

    const tempId = `TMP-${crypto.randomUUID().slice(0, 12)}`;
    const insertRes = await env.HONORS_DB.prepare(
      "INSERT INTO badge_holders (holder_id, display_name, badges_json, is_public, wall_status, revoked, issued_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
    )
      .bind(tempId, displayName, JSON.stringify(finalBadges), isPublic, wallStatus, finalIssuedAt, now)
      .run();

    const seq = Number(insertRes.meta.last_row_id || 1);
    finalHolderId = `DF-${String(seq).padStart(4, "0")}`;

    const claimResult = await env.HONORS_DB.prepare(
      "UPDATE redemption_codes SET status = 'claimed', holder_id = ?, claimed_at = ? WHERE code_hash = ? AND status = 'unused'",
    )
      .bind(finalHolderId, now, codeHash)
      .run();

    if (!claimResult.meta.changes) {
      await env.HONORS_DB.prepare("DELETE FROM badge_holders WHERE holder_id = ?").bind(tempId).run();
      return jsonResponse({ ok: false, code: "code_already_claimed", error: "Redemption code already claimed." }, 409);
    }

    await env.HONORS_DB.prepare("UPDATE badge_holders SET holder_id = ? WHERE seq = ?")
      .bind(finalHolderId, seq)
      .run();
  }

  const token = await signToken(
    { id: finalHolderId, name: displayName, badges: finalBadges, iat: finalIssuedAt },
    env.BADGE_PRIVATE_KEY,
  );

  if (shouldNotifyReview) {
    const notifyPromise = notifyPrivateReviewIssue(env, {
      holderId: finalHolderId,
      displayName,
      badges: finalBadges,
      batch: codeRow.batch || "default",
      isUpdate: Boolean(holderRow),
    });
    if (ctx?.waitUntil) {
      ctx.waitUntil(notifyPromise);
    } else {
      await notifyPromise;
    }
  }

  return jsonResponse({
    ok: true,
    token,
    holder: {
      id: finalHolderId,
      name: displayName,
      badges: finalBadges,
      is_public: Boolean(isPublic),
      wall_status: wallStatus,
      iat: finalIssuedAt,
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

  const rawCode = typeof body.code === "string" ? normalizeCode(body.code) : "";
  if (rawCode.length < 6 || rawCode.length > 64) {
    return jsonResponse({ ok: false, code: "invalid_code", error: "Invalid redemption code." }, 400);
  }

  const codeHash = await sha256Hex(rawCode);
  const codeRow = await env.HONORS_DB.prepare(
    "SELECT status, holder_id FROM redemption_codes WHERE code_hash = ?",
  )
    .bind(codeHash)
    .first<Pick<CodeRow, "status" | "holder_id">>();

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
  const token = await signToken(
    { id: holder.holder_id, name: holder.display_name, badges, iat: holder.issued_at },
    env.BADGE_PRIVATE_KEY,
  );

  return jsonResponse({
    ok: true,
    token,
    holder: {
      id: holder.holder_id,
      name: holder.display_name,
      badges,
      is_public: Boolean(holder.is_public),
      wall_status: holder.wall_status || "pending",
      iat: holder.issued_at,
    },
  });
}

async function handleHonorsWall(request: Request, env: HonorsEnv): Promise<Response> {
  const url = new URL(request.url);
  const page = Math.max(1, Math.min(200, Number(url.searchParams.get("page") || "1") || 1));
  const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit") || "120") || 120));
  const badgeFilter = (url.searchParams.get("badge") || "").trim().slice(0, 48);
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, MAX_DISPLAY_NAME_CHARS);

  const catalog = await loadCatalog(env);
  if (!env.HONORS_DB) {
    return jsonResponse(
      { ok: true, page, limit, total: 0, items: [], counters: {}, catalog, revoked: [] },
      200,
      { "Cache-Control": "public, max-age=60" },
    );
  }

  const modeById = new Map(catalog.map((b) => [b.id, b.wall_mode]));
  const [holdersRes, revokedRes] = await Promise.all([
    env.HONORS_DB.prepare(
      "SELECT holder_id, display_name, badges_json, is_public, wall_status FROM badge_holders WHERE revoked = 0 ORDER BY seq DESC",
    ).all<Pick<HolderRow, "holder_id" | "display_name" | "badges_json" | "is_public" | "wall_status">>(),
    env.HONORS_DB.prepare("SELECT holder_id FROM badge_holders WHERE revoked = 1").all<
      Pick<HolderRow, "holder_id">
    >(),
  ]);

  const counters: Record<string, number> = {};
  const listed: Array<{ id: string; name: string; badges: string[] }> = [];

  for (const row of holdersRes.results || []) {
    let badges: string[] = [];
    try {
      badges = JSON.parse(row.badges_json) as string[];
    } catch {
      continue;
    }

    for (const bid of badges) {
      if (modeById.get(bid) === "counter") {
        counters[bid] = (counters[bid] || 0) + 1;
      }
    }

    // Only approved public entries appear on the community wall.
    if (!row.is_public || row.wall_status !== "approved") continue;

    const publicBadges = badges.filter((bid) => modeById.get(bid) !== "counter");
    if (!publicBadges.length) continue;
    if (badgeFilter && !publicBadges.includes(badgeFilter)) continue;
    if (
      q &&
      !row.display_name.toLowerCase().includes(q) &&
      !row.holder_id.toLowerCase().includes(q)
    ) {
      continue;
    }
    listed.push({ id: row.holder_id, name: row.display_name, badges: publicBadges });
  }

  const total = listed.length;
  const start = (page - 1) * limit;
  const items = listed.slice(start, start + limit);
  const revoked = (revokedRes.results || []).map((r) => r.holder_id);

  // Cache standard unfiltered / badge-filtered pages aggressively at Cloudflare edge.
  const cacheHeader = q
    ? "public, max-age=30"
    : "public, max-age=120, s-maxage=1800";

  return jsonResponse(
    { ok: true, page, limit, total, items, counters, catalog, revoked },
    200,
    { "Cache-Control": cacheHeader },
  );
}

async function handleAdminCreateCodes(request: Request, env: HonorsEnv): Promise<Response> {
  const secret = (env.ADMIN_SECRET || "").trim();
  if (!secret || !env.HONORS_DB) {
    return jsonResponse({ ok: false, error: "Admin endpoint disabled." }, 403);
  }
  const auth = request.headers.get("Authorization") || "";
  if (auth !== `Bearer ${secret}`) {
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
  if (!badges.length) {
    return jsonResponse({ ok: false, error: "At least one valid badge ID is required." }, 400);
  }
  const count = Math.max(1, Math.min(200, Number(body.count || 1) || 1));
  const batch = typeof body.batch === "string" && body.batch.trim() ? body.batch.trim().slice(0, 48) : "admin";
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

export async function handleHonorsApi(
  request: Request,
  env: HonorsEnv,
  ctx?: ExecutionContextLike,
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/^\/badge(?=\/|$)/, "") || "/";

  if (request.method === "GET" && pathname === "/api/health") {
    return jsonResponse({ ok: true, service: "diceframe-honors" });
  }
  if (request.method === "GET" && pathname === "/api/honors") {
    return handleHonorsWall(request, env);
  }
  if (request.method === "POST" && pathname === "/api/redeem") {
    return handleRedeem(request, env, ctx);
  }
  if (request.method === "POST" && pathname === "/api/recover") {
    return handleRecover(request, env);
  }
  if (request.method === "POST" && pathname === "/api/admin/codes") {
    return handleAdminCreateCodes(request, env);
  }
  return jsonResponse({ ok: false, error: "Not found" }, 404);
}
