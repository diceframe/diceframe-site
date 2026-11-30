import { type PublicCampaign, resolveCampaignBadgeIds } from "~/config/honors";

const SAVED_PLAQUE_KEY = "diceframe:honors:savedPlaque";
const CLAIMED_CODES_KEY = "diceframe:honors:claimedCampaignCodes";
const DISMISSED_KEY = "diceframe:honors:dismissedCampaigns";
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
}

const NO_CLAIMS: CampaignClaimState = {
  claimedCodes: new Set(),
  claimedBadges: new Set(),
  dismissedSlugs: new Set(),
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

export function writeSavedPlaque(plaque: SavedPlaque | null): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (!plaque) {
      window.localStorage.removeItem(SAVED_PLAQUE_KEY);
      return;
    }
    window.localStorage.setItem(SAVED_PLAQUE_KEY, JSON.stringify(plaque));
  } catch {
    // Ignore storage errors
  }
}

export function readCampaignClaimState(): CampaignClaimState {
  if (typeof window === "undefined") return NO_CLAIMS;
  return {
    claimedCodes: new Set(readList(CLAIMED_CODES_KEY)),
    claimedBadges: new Set(readSavedPlaque()?.badges ?? []),
    dismissedSlugs: new Set(readList(DISMISSED_KEY)),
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

/** Claimed when the code was redeemed here, or the saved plaque already holds every badge it awards. */
export function isCampaignClaimed(campaign: PublicCampaign, state: CampaignClaimState): boolean {
  if (state.claimedCodes.has(normalizeCampaignCode(campaign.code))) return true;
  const badgeIds = resolveCampaignBadgeIds(campaign);
  return badgeIds.length > 0 && badgeIds.every((id) => state.claimedBadges.has(id));
}
