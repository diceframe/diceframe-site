import type { SiteLanguage } from "./site";

export const HONORS_API_BASE = (
  (import.meta.env.VITE_HONORS_API_BASE as string | undefined) ?? "/badge"
).replace(/\/+$/, "");

export function redeemPath(language: SiteLanguage): string {
  return language === "en" ? "/en/redeem" : "/redeem";
}

export function honorsPath(language: SiteLanguage): string {
  return language === "en" ? "/en/honors" : "/honors";
}

export interface SiteBadgeDefinition {
  id: string;
  shape: string;
  wall_mode: "listed" | "counter";
  theme: string;
  craft?: Record<string, string>;
  name: Record<string, string>;
  subtitle?: Record<string, string>;
  description?: Record<string, string>;
}

export function badgeLabel(
  badge: SiteBadgeDefinition | undefined,
  language: SiteLanguage,
  fallbackId: string,
): string {
  if (!badge) return fallbackId;
  return language === "en"
    ? badge.name.en || badge.name["zh-CN"] || fallbackId
    : badge.name["zh-CN"] || badge.name.en || fallbackId;
}
