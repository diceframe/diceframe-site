import type { SiteLanguage } from "./site";

export const HONORS_API_BASE = (
  (import.meta.env?.VITE_HONORS_API_BASE as string | undefined) ?? "/badge"
).replace(/\/+$/, "");

export const TURNSTILE_SITEKEY =
  (import.meta.env?.VITE_TURNSTILE_SITEKEY as string | undefined) ||
  "0x4AAAAAAGXNLJiIriaQsqnC";

export function redeemPath(language: SiteLanguage): string {
  return language === "en" ? "/en/redeem" : "/redeem";
}

export function redeemCodeUrl(language: SiteLanguage, code: string): string {
  return `${redeemPath(language)}?code=${encodeURIComponent(code)}`;
}

export function honorsPath(language: SiteLanguage): string {
  return language === "en" ? "/en/honors" : "/honors";
}

export interface PublicCampaign {
  slug: string;
  /** Single id, or comma-joined ids when one code awards several badges. */
  badge_id: string;
  /** Normalized badge list; older API responses only carry `badge_id`. */
  badge_ids?: string[];
  code: string;
  /** A codeless self-claim activity: the button claims directly on /redeem. */
  claim?: boolean;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  expires_at: number | null;
}

/** Canonical badge id for the GitHub Star commemorative badge. */
export const STAR_BADGE_ID = "stargazer";

/** Every badge a campaign awards: the normalized list, or `badge_id` split on commas. */
export function resolveCampaignBadgeIds(campaign: PublicCampaign): string[] {
  const rawIds = Array.isArray(campaign.badge_ids)
    ? campaign.badge_ids
    : String(campaign.badge_id ?? "").split(",");
  const ids: string[] = [];
  for (const raw of rawIds) {
    const id = typeof raw === "string" ? raw.trim() : "";
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** True when a live public-code campaign rewards the GitHub Star badge. */
export function isStarCampaign(campaign: PublicCampaign): boolean {
  return (
    !campaign.claim &&
    Boolean(String(campaign.code ?? "").trim()) &&
    resolveCampaignBadgeIds(campaign).includes(STAR_BADGE_ID)
  );
}

export interface SiteBadgeDefinition {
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
}

export function pickBadgeField(
  map: Record<string, string> | undefined,
  language: SiteLanguage,
  fallback = "",
): string {
  if (!map) return fallback;
  return language === "en"
    ? map.en || map["zh-CN"] || fallback
    : map["zh-CN"] || map.en || fallback;
}

export function badgeLabel(
  badge: SiteBadgeDefinition | undefined,
  language: SiteLanguage,
  fallbackId: string,
): string {
  if (!badge) return fallbackId;
  return pickBadgeField(badge.name, language, fallbackId);
}
