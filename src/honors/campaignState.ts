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

/** Remember a redeemed code so its banner disappears even without a saved plaque. */
export function rememberClaimedCampaignCode(code: string): CampaignClaimState {
  const normalized = normalizeCampaignCode(code);
  if (normalized) {
    const others = readList(CLAIMED_CODES_KEY).filter((item) => item !== normalized);
    writeList(CLAIMED_CODES_KEY, [normalized, ...others].slice(0, MAX_REMEMBERED_CODES));
  }
  return readCampaignClaimState();
}

export function dismissCampaign(slug: string): CampaignClaimState {
  if (slug) writeList(DISMISSED_KEY, [...new Set([...readList(DISMISSED_KEY), slug])]);
  return readCampaignClaimState();
}

/** Claimed when the code was redeemed here, or the saved plaque already holds every badge it awards. */
export function isCampaignClaimed(campaign: PublicCampaign, state: CampaignClaimState): boolean {
  if (state.claimedCodes.has(normalizeCampaignCode(campaign.code))) return true;
  const badgeIds = resolveCampaignBadgeIds(campaign);
  return badgeIds.length > 0 && badgeIds.every((id) => state.claimedBadges.has(id));
}
