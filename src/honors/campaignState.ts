import { type PublicCampaign, resolveCampaignBadgeIds } from "~/config/honors";

const SAVED_PLAQUE_KEY = "diceframe:honors:savedPlaque";
const CLAIMED_CODES_KEY = "diceframe:honors:claimedCampaignCodes";
const DISMISSED_KEY = "diceframe:honors:dismissedCampaigns";
const STAR_UNLOCKED_KEY = "diceframe:honors:starUnlockedSlugs";
const MAX_REMEMBERED_CODES = 50;

export interface SavedPlaque {
  token: string;
  id: string;
  name: string;
  /** Badge ids on the plaque; plaques saved before this field existed have none. */
  badges?: string[];
  /**
   * Last server-reported privacy. Older caches do not have it, which is why a
   * merge without an explicit choice omits `is_public` and lets the server keep
   * the current value instead of silently publishing a private plaque.
   */
  is_public?: boolean;
  wall_status?: string;
}

/** What this browser already knows about claimed and dismissed campaigns. */
export interface CampaignClaimState {
  claimedCodes: ReadonlySet<string>;
  claimedBadges: ReadonlySet<string>;
  dismissedSlugs: ReadonlySet<string>;
  starUnlockedSlugs: ReadonlySet<string>;
}

const NO_CLAIMS: CampaignClaimState = {
  claimedCodes: new Set(),
  claimedBadges: new Set(),
  dismissedSlugs: new Set(),
  starUnlockedSlugs: new Set(),
};

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readList(key: string): string[] {
  try {
    const raw = storage()?.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function writeList(key: string, values: string[]): void {
  try {
    storage()?.setItem(key, JSON.stringify(values));
  } catch {
    // Ignore storage errors
  }
}

/** Campaign codes match regardless of case and whitespace. */
export function normalizeCampaignCode(code: string): string {
  return code.replace(/\s+/g, "").toUpperCase();
}

export function readSavedPlaque(): SavedPlaque | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SAVED_PLAQUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPlaque>;
    if (
      typeof parsed.token === "string" &&
      parsed.token.startsWith("DFB1.") &&
      parsed.id &&
      parsed.name
    ) {
      const badges = Array.isArray(parsed.badges)
        ? parsed.badges.filter((badge): badge is string => typeof badge === "string")
        : [];
      return {
        token: parsed.token,
        id: String(parsed.id),
        name: String(parsed.name),
        ...(badges.length ? { badges } : {}),
        ...(typeof parsed.is_public === "boolean" ? { is_public: parsed.is_public } : {}),
        ...(typeof parsed.wall_status === "string" ? { wall_status: parsed.wall_status } : {}),
      };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function writeSavedPlaque(plaque: SavedPlaque | null): boolean {
  const store = storage();
  if (!store) return false;
  try {
    if (!plaque) {
      store.removeItem(SAVED_PLAQUE_KEY);
      return true;
    }
    store.setItem(SAVED_PLAQUE_KEY, JSON.stringify(plaque));
    return true;
  } catch {
    // The caller must not clear the pending operation when the credential
    // could not be persisted.
    return false;
  }
}

export function readCampaignClaimState(): CampaignClaimState {
  if (typeof window === "undefined") return NO_CLAIMS;
  return {
    claimedCodes: new Set(readList(CLAIMED_CODES_KEY)),
    claimedBadges: new Set(readSavedPlaque()?.badges ?? []),
    dismissedSlugs: new Set(readList(DISMISSED_KEY)),
    starUnlockedSlugs: new Set(readList(STAR_UNLOCKED_KEY)),
  };
}

/**
 * Remember a redeemed campaign code so its banner disappears. Only public
 * campaign codes may be stored: a personal code is a bearer credential for the
 * whole plaque, not a campaign marker, and is never written here.
 */
export function rememberClaimedCampaignCode(code: string): CampaignClaimState {
  const normalized = normalizeCampaignCode(code);
  if (normalized) {
    const others = readList(CLAIMED_CODES_KEY).filter((item) => item !== normalized);
    writeList(CLAIMED_CODES_KEY, [normalized, ...others].slice(0, MAX_REMEMBERED_CODES));
  }
  return readCampaignClaimState();
}

/**
 * Drop entries that older builds stored for personal codes. Keeps only codes
 * that still belong to a currently advertised campaign; the banner logic also
 * looks at the saved plaque's badges, so pruning cannot resurrect a campaign
 * the holder already earned.
 */
export function pruneClaimedCampaignCodes(campaignCodes: readonly string[]): CampaignClaimState {
  const valid = new Set(campaignCodes.map(normalizeCampaignCode).filter(Boolean));
  const current = readList(CLAIMED_CODES_KEY);
  const kept = current.filter((item) => valid.has(item));
  if (kept.length !== current.length) writeList(CLAIMED_CODES_KEY, kept);
  return readCampaignClaimState();
}

export function dismissCampaign(slug: string): CampaignClaimState {
  if (slug) writeList(DISMISSED_KEY, [...new Set([...readList(DISMISSED_KEY), slug])]);
  return readCampaignClaimState();
}

export function rememberStarUnlocked(slug: string): CampaignClaimState {
  if (slug) writeList(STAR_UNLOCKED_KEY, [...new Set([...readList(STAR_UNLOCKED_KEY), slug])]);
  return readCampaignClaimState();
}

const SELF_CLAIM_SECRET_KEY = "diceframe:honors:selfClaimSecrets";

function readClaimSecretMap(): Record<string, string> {
  try {
    const raw = storage()?.getItem(SELF_CLAIM_SECRET_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [badgeId, secret] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof secret === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(secret)) out[badgeId] = secret;
    }
    return out;
  } catch {
    return {};
  }
}

/** The browser-generated secret that lets a self-claim be re-fetched after a lost response. */
export function readSelfClaimSecret(badgeId: string): string {
  return badgeId ? readClaimSecretMap()[badgeId] || "" : "";
}

export function writeSelfClaimSecret(badgeId: string, secret: string): void {
  if (!badgeId || !/^[A-Za-z0-9_-]{16,128}$/.test(secret)) return;
  try {
    const map = readClaimSecretMap();
    map[badgeId] = secret;
    storage()?.setItem(SELF_CLAIM_SECRET_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function createClaimSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** Reuse this browser's secret for the badge, creating one on first claim. */
export function readOrCreateSelfClaimSecret(badgeId: string): string {
  const existing = readSelfClaimSecret(badgeId);
  if (existing) return existing;
  const secret = createClaimSecret();
  writeSelfClaimSecret(badgeId, secret);
  return secret;
}

const PENDING_REDEEM_KEY = "diceframe:honors:pendingRedeem";
// Operations are kept on the server indefinitely; the browser keeps a bounded
// history long enough for a user to come back after a day or two.
const PENDING_REDEEM_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PENDING_REDEEMS = 8;

/**
 * A redemption operation that was started but whose response may not have
 * arrived. Only the id and a hash of the code are stored: enough to replay the
 * same server operation after a refresh, never the code itself.
 */
export interface PendingRedeem {
  id: string;
  code_hash: string;
  created_at: number;
}

type PendingRedeemStore = Record<string, { id: string; created_at: number }>;

function isPendingId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value);
}

function isCodeHash(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

function prunePendingStore(store: PendingRedeemStore, now: number): PendingRedeemStore {
  return Object.fromEntries(
    Object.entries(store)
      .filter(
        ([, entry]) =>
          entry.created_at <= now + 60_000 && now - entry.created_at <= PENDING_REDEEM_TTL_MS,
      )
      .sort((a, b) => b[1].created_at - a[1].created_at)
      .slice(0, MAX_PENDING_REDEEMS),
  );
}

function readPendingStore(now = Date.now()): PendingRedeemStore {
  try {
    const raw = storage()?.getItem(PENDING_REDEEM_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const candidate = parsed as Record<string, unknown>;
    const store: PendingRedeemStore = {};
    // Previous builds stored a single { id, code_hash, created_at } object.
    if ("id" in candidate && "code_hash" in candidate) {
      if (isPendingId(candidate.id) && isCodeHash(candidate.code_hash)) {
        store[candidate.code_hash] = {
          id: candidate.id,
          created_at: typeof candidate.created_at === "number" ? candidate.created_at : 0,
        };
      }
    } else {
      for (const [hash, value] of Object.entries(candidate)) {
        if (!isCodeHash(hash) || !value || typeof value !== "object") continue;
        const entry = value as Record<string, unknown>;
        if (isPendingId(entry.id) && typeof entry.created_at === "number") {
          store[hash] = { id: entry.id, created_at: entry.created_at };
        }
      }
    }
    return prunePendingStore(store, now);
  } catch {
    return {};
  }
}

function writePendingStore(store: PendingRedeemStore): void {
  try {
    storage()?.setItem(PENDING_REDEEM_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors
  }
}

/** SHA-256 of the server-normalized code; empty when WebCrypto is unavailable. */
export async function fingerprintRedeemCode(code: string): Promise<string> {
  const normalized = code.trim().toUpperCase().replace(/\s+/g, "");
  if (!normalized) return "";
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return "";
  }
}

export function readPendingRedeem(codeHash: string, now = Date.now()): PendingRedeem | null {
  if (!isCodeHash(codeHash)) return null;
  const entry = readPendingStore(now)[codeHash];
  return entry ? { id: entry.id, code_hash: codeHash, created_at: entry.created_at } : null;
}

export function writePendingRedeem(id: string, codeHash: string, now = Date.now()): void {
  if (!isPendingId(id) || !isCodeHash(codeHash)) return;
  const store = readPendingStore(now);
  store[codeHash] = { id, created_at: now };
  writePendingStore(prunePendingStore(store, now));
}

/**
 * Remove one code's pending operation, or the whole map when no hash is given.
 * A successful redemption clears only its own code, so an unrelated pending
 * campaign operation in another tab survives.
 */
export function clearPendingRedeem(codeHash?: string): void {
  try {
    if (codeHash === undefined) {
      storage()?.removeItem(PENDING_REDEEM_KEY);
      return;
    }
    if (!isCodeHash(codeHash)) return;
    const store = readPendingStore();
    if (!(codeHash in store)) return;
    delete store[codeHash];
    if (Object.keys(store).length) writePendingStore(store);
    else storage()?.removeItem(PENDING_REDEEM_KEY);
  } catch {
    // Ignore storage errors
  }
}

/** Claimed when the code was redeemed here, or the saved plaque already holds every badge it awards. */
export function isCampaignClaimed(campaign: PublicCampaign, state: CampaignClaimState): boolean {
  if (state.claimedCodes.has(normalizeCampaignCode(campaign.code))) return true;
  const badgeIds = resolveCampaignBadgeIds(campaign);
  return badgeIds.length > 0 && badgeIds.every((id) => state.claimedBadges.has(id));
}
