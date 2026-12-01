import { useEffect, useMemo, useState } from "react";
import { SiteFooter, SiteHeader } from "~/components/SiteChrome";
import { HonorsSubmitSection } from "~/components/honors/HonorsSubmitSection";
import { buildSiteBadgeSvg } from "~/components/honors/badgeArtwork";
import {
  HONORS_API_BASE,
  STAR_BADGE_ID,
  badgeLabel,
  honorsPath,
  isStarCampaign,
  pickBadgeField,
  redeemCodeUrl,
  redeemPath,
  resolveCampaignBadgeIds,
  type PublicCampaign,
  type SiteBadgeDefinition,
} from "~/config/honors";
import { GITHUB_REPO_URL, type SiteLanguage } from "~/config/site";
import {
  dismissCampaign,
  isCampaignClaimed,
  readCampaignClaimState,
  rememberStarUnlocked,
} from "~/honors/campaignState";

interface WallHolder {
  id: string;
  name: string;
  badges: string[];
  editions?: Record<string, number>;
}

function formatEdition(n?: number): string {
  if (!n || n <= 0) return "";
  return `#${String(n).padStart(4, "0")}`;
}

function formatCampaignExpiry(expiresAt: number | null, language: SiteLanguage): string {
  if (!expiresAt) return language === "en" ? "Open Event" : "长期开放";
  const d = new Date(expiresAt * 1000);
  if (Number.isNaN(d.getTime())) return language === "en" ? "Open Event" : "长期开放";
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return language === "en" ? `Until ${y}-${m}-${day}` : `截止 ${y}-${m}-${day}`;
}

interface WallApiResponse {
  ok: boolean;
  page: number;
  limit: number;
  total: number;
  items: WallHolder[];
  counters: Record<string, number>;
  campaigns?: PublicCampaign[];
  catalog: SiteBadgeDefinition[];
}

const CODEX_COLLAPSE_LIMIT = 6;

const copy = {
  zh: {
    eyebrow: "DICEFRAME · 社区荣誉殿堂",
    heading: "社区荣誉墙",
    lead: "致敬陪伴 DiceFrame 成长的活动获奖者、模组创作者与社区共建者。",
    redeemCta: "持有兑换码？前往兑换勋章 →",
    submitCta: "作品投稿 / 申请勋章",
    codexTitle: "勋章图鉴与说明",
    codexSubtitle: "了解每枚纪念勋章的含义与获取方式；点击上墙勋章可直接筛选对应名录。",
    wallHeading: "荣誉名录",
    filterAll: "全部",
    searchPlaceholder: "按署名或编号搜索…",
    loading: "正在载入荣誉名录…",
    empty: "暂无公开展示的荣誉铭牌。",
    unavailable: "暂时无法加载社区荣誉墙，请稍后刷新重试。",
    counterLit: (n: number) => `已有 ${n} 人点亮`,
    obtainLabel: "获取方式",
    clearFilter: "查看全部名录",
    expandCodex: (n: number) => `展开全部勋章图鉴（共 ${n} 枚）`,
    collapseCodex: "收起部分图鉴",
    modeListed: "荣誉墙展示",
    prevPage: "上一页",
    nextPage: "下一页",
    sortNewest: "最新点亮",
    sortMost: "收藏最多",
    moreBadges: (n: number) => `+${n} 枚`,
    holderModalTitle: (count: number) => `共收藏 ${count} 枚公开勋章`,
    closeModal: "关闭",
    campaignBadge: "全服活动开放中",
    campaignCodeLabel: "公开兑换码",
    campaignClaimCta: "一键领取 →",
    campaignClaimAll: (n: number) => `一键领取（${n} 枚）→`,
    campaignClaimFree: "领取 →",
    campaignClaimed: "已领取",
    campaignClaimTitle: (code: string) => `领取 · 公开兑换码 ${code}`,
    campaignClaimedTitle: (code: string) => `本机已领取 · 公开兑换码 ${code}`,
    campaignDismiss: "不再显示此活动",
    campaignPrev: "上一个活动",
    campaignNext: "下一个活动",
    starCta: "★ 给项目点 Star 领码",
    starCtaShort: "★ 点 Star 领码",
    starRepoCta: "★ 前往 GitHub 点 Star →",
    copyCode: "复制兑换码",
    copiedCode: "已复制",
    categories: {
      milestone: "启航与活动",
      creation: "创作与战报",
      community: "社区共建",
      tribute: "特别致谢",
    } as Record<string, string>,
  },
  en: {
    eyebrow: "DICEFRAME · COMMUNITY HONORS",
    heading: "Community Honors Wall",
    lead: "Celebrating contest winners, adventure creators, and community contributors who help DiceFrame grow.",
    redeemCta: "Have a code? Redeem your badges →",
    submitCta: "Submit Work / Apply",
    codexTitle: "Badge Guide",
    codexSubtitle: "Explore what each badge represents and how to earn it. Click a wall badge to filter recipients.",
    wallHeading: "Honored Members",
    filterAll: "All",
    searchPlaceholder: "Search by name or serial...",
    loading: "Loading honors directory...",
    empty: "No public honor plaques listed yet.",
    unavailable: "Unable to load the community wall right now. Please refresh later.",
    counterLit: (n: number) => `${n} lit`,
    obtainLabel: "How to earn",
    clearFilter: "Show all",
    expandCodex: (n: number) => `Show all ${n} badges`,
    collapseCodex: "Show fewer",
    modeListed: "Honors Wall",
    prevPage: "Previous",
    nextPage: "Next",
    sortNewest: "Newest",
    sortMost: "Most Badges",
    moreBadges: (n: number) => `+${n}`,
    holderModalTitle: (count: number) => `${count} public badges collected`,
    closeModal: "Close",
    campaignBadge: "Live Community Event",
    campaignCodeLabel: "Public Code",
    campaignClaimCta: "Claim Now →",
    campaignClaimAll: (n: number) => `Claim All (${n}) →`,
    campaignClaimFree: "Claim →",
    campaignClaimed: "Claimed",
    campaignClaimTitle: (code: string) => `Claim · public code ${code}`,
    campaignClaimedTitle: (code: string) => `Claimed on this device · public code ${code}`,
    campaignDismiss: "Don't show this event again",
    campaignPrev: "Previous event",
    campaignNext: "Next event",
    starCta: "★ Star on GitHub for Code",
    starCtaShort: "★ Star & Unlock",
    starRepoCta: "★ Star on GitHub →",
    copyCode: "Copy Code",
    copiedCode: "Copied",
    categories: {
      milestone: "Milestones & Events",
      creation: "Creations & Stories",
      community: "Contributors",
      tribute: "Special Tribute",
    } as Record<string, string>,
  },
} as const;

function MiniBadgeGlyph({ badge }: { badge: SiteBadgeDefinition }) {
  if (badge.image_url) {
    return (
      <img
        src={badge.image_url}
        alt=""
        aria-hidden="true"
        className="h-14 w-14 shrink-0 object-contain drop-shadow-sm"
      />
    );
  }
  const svg = buildSiteBadgeSvg(badge, `codex-${badge.id}`);
  return (
    <span
      aria-hidden="true"
      className="block h-14 w-14 shrink-0 drop-shadow-sm"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

const CAMPAIGN_GLYPH_LIMIT = 3;

/** Up to three campaign badges overlapped like a hand of cards, with a `+N` mark for the rest. */
function CampaignGlyphStack({
  badgeIds,
  catalogMap,
}: {
  badgeIds: string[];
  catalogMap: Map<string, SiteBadgeDefinition>;
}) {
  const badges = badgeIds
    .map((badgeId) => catalogMap.get(badgeId))
    .filter((badge): badge is SiteBadgeDefinition => Boolean(badge));
  if (badges.length === 0) return null;
  if (badges.length === 1) return <MiniBadgeGlyph badge={badges[0]} />;
  const shown = badges.slice(0, CAMPAIGN_GLYPH_LIMIT);
  const rest = badgeIds.length - shown.length;
  return (
    <span className="relative shrink-0" aria-hidden="true">
      <span className="flex -space-x-4">
        {shown.map((badge) => (
          <span key={badge.id} className="rounded-full bg-[#0c1b2c] ring-2 ring-[#0c1b2c]">
            <MiniBadgeGlyph badge={badge} />
          </span>
        ))}
      </span>
      {rest > 0 && (
        <span className="absolute -bottom-1 -right-2 rounded-full bg-[#e3be68] px-1.5 text-[10px] font-bold leading-4 text-[#0b1826]">
          +{rest}
        </span>
      )}
    </span>
  );
}

const GIFT_ICON = (
  <svg
    viewBox="0 0 24 24"
    className="h-3 w-3"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="3" y="8" width="18" height="4" rx="1" />
    <path d="M12 8v13" />
    <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
    <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
  </svg>
);

/**
 * Claim-entry classes keyed by the card's own width (container queries, measured on the
 * card's content box). Below the full width the entry collapses to an icon and a listed
 * badge yields its "Honors Wall" pill to make room; English names run longer, so English
 * cards switch to the full label later.
 */
const CLAIM_CLASSES = {
  zh: {
    pill: "px-1 @min-[335px]:px-2",
    icon: "@min-[335px]:hidden",
    label: "hidden @min-[335px]:inline",
    mode: "hidden @min-[335px]:inline",
  },
  en: {
    pill: "px-1 @min-[365px]:px-2",
    icon: "@min-[365px]:hidden",
    label: "hidden @min-[365px]:inline",
    mode: "hidden @min-[365px]:inline",
  },
} as const;

/**
 * A claim entry that narrows with its card: the full label on wide cards, a gift mark on
 * narrow ones. The codex header only wraps on very narrow cards, so the pill can grow its
 * card only where the name alone already wraps.
 */
function CampaignClaimPill({
  claimed,
  href,
  title,
  label,
  classes,
}: {
  claimed: boolean;
  href: string | undefined;
  title: string;
  label: string;
  classes: (typeof CLAIM_CLASSES)[SiteLanguage];
}) {
  const classNames = `inline-flex items-center gap-1 whitespace-nowrap rounded-full border py-0.5 text-[11px] font-semibold ${classes.pill} ${
    claimed
      ? "border-[#c7dadd] bg-[#eef5f6] font-medium text-[#5d7783]"
      : "border-[#d7b35b] bg-[#fdf6e3] text-[#7a5410] transition hover:bg-[#f8ecc9]"
  }`;
  const content = (
    <>
      <span className={classes.icon}>{claimed ? "✓" : GIFT_ICON}</span>
      <span className={classes.label}>{label}</span>
    </>
  );
  if (href) {
    return (
      <a
        href={href}
        title={title}
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        className={classNames}
      >
        {content}
      </a>
    );
  }
  return (
    <span title={title} className={classNames}>
      {content}
    </span>
  );
}

export function HonorsWallPage({ language }: { language: SiteLanguage }) {
  const t = copy[language];
  const claimClasses = CLAIM_CLASSES[language];
  const otherLanguage: SiteLanguage = language === "en" ? "zh" : "en";

  const [badgeFilter, setBadgeFilter] = useState("");
  const [codexCategory, setCodexCategory] = useState("all");
  const [codexExpanded, setCodexExpanded] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(
    () => typeof window !== "undefined" && window.location.hash === "#submit",
  );
  const [queryInput, setQueryInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [sortMode, setSortMode] = useState<"newest" | "most">("newest");
  const [selectedHolder, setSelectedHolder] = useState<WallHolder | null>(null);
  const [page, setPage] = useState(1);
  // Claims and dismissals live in localStorage. The first render has no wall data yet,
  // so the server-rendered markup never depends on them.
  const [claimState, setClaimState] = useState(readCampaignClaimState);
  const [campaignIndex, setCampaignIndex] = useState(0);
  const [copiedCode, setCopiedCode] = useState("");

  async function copyCampaignCode(code: string) {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => {
        setCopiedCode((prev) => (prev === code ? "" : prev));
      }, 2200);
    } catch {
      // Ignore clipboard failures; code text remains selectable
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = queryInput.trim();
      setDebouncedQuery((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const requestKey = `${page}:${badgeFilter}:${sortMode}:${debouncedQuery}`;
  const [wallState, setWallState] = useState<{
    key: string;
    data: WallApiResponse | null;
    unavailable: boolean;
  }>({ key: "", data: null, unavailable: false });

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: "120", sort: sortMode });
    if (badgeFilter) params.set("badge", badgeFilter);
    if (debouncedQuery) params.set("q", debouncedQuery);

    fetch(`${HONORS_API_BASE}/api/honors?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as WallApiResponse;
      })
      .then((payload) => {
        if (active) setWallState({ key: requestKey, data: payload, unavailable: false });
      })
      .catch(() => {
        if (active) setWallState((prev) => ({ key: requestKey, data: prev.data, unavailable: true }));
      });

    return () => {
      active = false;
    };
  }, [page, badgeFilter, sortMode, debouncedQuery, requestKey]);

  const loading = wallState.key !== requestKey;
  const unavailable = wallState.key === requestKey && wallState.unavailable;
  const data = wallState.data;

  const catalog = useMemo(() => data?.catalog ?? [], [data]);
  const campaigns = useMemo(() => data?.campaigns ?? [], [data]);
  const catalogMap = useMemo(
    () => new Map(catalog.map((item) => [item.id, item])),
    [catalog],
  );
  // Every badge a multi-badge campaign awards points back to that campaign.
  const campaignByBadge = useMemo(() => {
    const byBadge = new Map<string, PublicCampaign>();
    for (const campaign of campaigns) {
      for (const badgeId of resolveCampaignBadgeIds(campaign)) {
        if (!byBadge.has(badgeId)) byBadge.set(badgeId, campaign);
      }
    }
    return byBadge;
  }, [campaigns]);
  // Claimed on this device or closed by the user: the banner stays out of the way.
  const visibleCampaigns = useMemo(
    () =>
      campaigns.filter(
        (campaign) =>
          !isCampaignClaimed(campaign, claimState) &&
          !claimState.dismissedSlugs.has(campaign.slug),
      ),
    [campaigns, claimState],
  );
  // One banner at most; several live campaigns take turns on it.
  const activeCampaignIndex = Math.min(campaignIndex, Math.max(0, visibleCampaigns.length - 1));
  const activeCampaign = visibleCampaigns[activeCampaignIndex];
  const activeCampaignBadgeIds = activeCampaign ? resolveCampaignBadgeIds(activeCampaign) : [];
  const activeCampaignTitle = activeCampaign
    ? language === "en"
      ? activeCampaign.title_en || activeCampaign.title_zh
      : activeCampaign.title_zh || activeCampaign.title_en
    : "";
  const activeCampaignSummary = activeCampaign
    ? language === "en"
      ? activeCampaign.summary_en || activeCampaign.summary_zh
      : activeCampaign.summary_zh || activeCampaign.summary_en
    : "";
  const listedBadges = useMemo(
    () => catalog.filter((item) => item.wall_mode !== "counter"),
    [catalog],
  );
  const codexCategories = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of catalog) {
      const cat = item.category || "milestone";
      if (!seen.has(cat)) {
        seen.add(cat);
        out.push(cat);
      }
    }
    return out;
  }, [catalog]);

  const filteredCodex = useMemo(() => {
    if (codexCategory === "all") return catalog;
    return catalog.filter((item) => (item.category || "milestone") === codexCategory);
  }, [catalog, codexCategory]);

  const visibleCodex = useMemo(() => {
    if (codexExpanded || filteredCodex.length <= CODEX_COLLAPSE_LIMIT) {
      return filteredCodex;
    }
    return filteredCodex.slice(0, CODEX_COLLAPSE_LIMIT);
  }, [filteredCodex, codexExpanded]);

  const selectedBadge = badgeFilter ? catalogMap.get(badgeFilter) : undefined;
  const useCompactSelector = listedBadges.length > 6;

  const visibleItems = useMemo(() => {
    const raw = data?.items ?? [];
    const q = queryInput.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter(
      (item) =>
        item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q),
    );
  }, [data, queryInput]);

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.limit ?? 120)));

  return (
    <div className="docs-page">
      <SiteHeader language={language} languageHref={honorsPath(otherLanguage)} />
      <main>
        <section className="docs-hero">
          <div className="page-shell">
            <div className="eyebrow">
              <span />
              {t.eyebrow}
            </div>
            <h1>{t.heading}</h1>
            <p className="info-lead">{t.lead}</p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <a
                href={redeemPath(language)}
                className="inline-flex items-center rounded-lg border border-[rgba(240,207,120,0.6)] bg-[rgba(215,179,91,0.18)] px-4 py-2 text-sm font-medium text-[#f7de9c] transition hover:bg-[rgba(215,179,91,0.28)]"
              >
                {t.redeemCta}
              </a>
              <a
                href="#submit"
                onClick={() => setSubmitOpen(true)}
                className="inline-flex items-center rounded-lg border border-[rgba(220,235,238,0.35)] bg-[rgba(255,255,255,0.08)] px-4 py-2 text-sm font-medium text-[#e7f1f3] transition hover:bg-[rgba(255,255,255,0.16)]"
              >
                {t.submitCta}
              </a>
            </div>
          </div>
        </section>

        {/* 主体区域位于浅青白纸面 (--paper-pale)，全程采用高对比度深墨色排版 */}
        <section className="page-shell space-y-10 pb-20 pt-10 text-[#0f1f2e]">
          {/* 0. 全服公开纪念活动公告条：至多一条高度，多个活动轮换展示（由 D1 honors_campaigns 动态控制） */}
          {activeCampaign && (
            <div className="rounded-2xl border border-[#b68d3a]/60 bg-[#0c1b2c] px-5 py-4 text-[#edf5f7] shadow-md">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#e3be68]/50 bg-[#e3be68]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#f7dc92]">
                  {t.campaignBadge}
                </span>
                <span className="rounded-full border border-[#2d4c63] bg-[#14293d] px-2.5 py-0.5 text-[11px] text-[#9ec4d0]">
                  {formatCampaignExpiry(activeCampaign.expires_at, language)}
                </span>
                <span className="ml-auto flex items-center gap-1">
                  {visibleCampaigns.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label={t.campaignPrev}
                        title={t.campaignPrev}
                        disabled={activeCampaignIndex === 0}
                        onClick={() => setCampaignIndex(Math.max(0, activeCampaignIndex - 1))}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[#2d4c63] bg-[#14293d] text-sm leading-none text-[#cfe3ea] transition hover:bg-[#1b3550] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ‹
                      </button>
                      <span className="font-mono text-[11px] tabular-nums text-[#9ec4d0]">
                        {activeCampaignIndex + 1} / {visibleCampaigns.length}
                      </span>
                      <button
                        type="button"
                        aria-label={t.campaignNext}
                        title={t.campaignNext}
                        disabled={activeCampaignIndex >= visibleCampaigns.length - 1}
                        onClick={() => setCampaignIndex(Math.min(visibleCampaigns.length - 1, activeCampaignIndex + 1))}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[#2d4c63] bg-[#14293d] text-sm leading-none text-[#cfe3ea] transition hover:bg-[#1b3550] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ›
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label={t.campaignDismiss}
                    title={t.campaignDismiss}
                    onClick={() => setClaimState(dismissCampaign(activeCampaign.slug))}
                    className="ml-1 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-base leading-none text-[#9ec4d0] transition hover:bg-white/10 hover:text-white"
                  >
                    ×
                  </button>
                </span>
              </div>

              <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-4">
                <div className="flex min-w-0 items-center gap-3.5 lg:flex-1">
                  <CampaignGlyphStack badgeIds={activeCampaignBadgeIds} catalogMap={catalogMap} />
                  <div className="min-w-0 space-y-1">
                    <div className="font-[var(--font-title)] text-base font-semibold text-[#fff7e2]">
                      {activeCampaignTitle}
                    </div>
                    {activeCampaignSummary && (
                      <p className="m-0 text-xs leading-relaxed text-[#b9d0d8]">{activeCampaignSummary}</p>
                    )}
                    {activeCampaignBadgeIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeCampaignBadgeIds.map((badgeId) => (
                          <span
                            key={badgeId}
                            className="rounded-full border border-[#2d4c63] bg-[#14293d] px-2 py-0.5 text-[11px] text-[#cfe3ea]"
                          >
                            {badgeLabel(catalogMap.get(badgeId), language, badgeId)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex w-full flex-wrap items-center justify-between gap-2.5 lg:w-auto lg:justify-end">
                  {activeCampaign.claim ? (
                    <a
                      href={redeemPath(language)}
                      className="inline-flex items-center rounded-lg bg-[#e3be68] px-4 py-2 text-xs font-semibold text-[#0b1826] shadow-xs transition hover:bg-[#efd085]"
                    >
                      {activeCampaignBadgeIds.length > 1
                        ? t.campaignClaimAll(activeCampaignBadgeIds.length)
                        : t.campaignClaimCta}
                    </a>
                  ) : isStarCampaign(activeCampaign) &&
                    !claimState.starUnlockedSlugs.has(activeCampaign.slug) ? (
                    <a
                      href={GITHUB_REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setClaimState(rememberStarUnlocked(activeCampaign.slug))}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#e3be68] px-4 py-2 text-xs font-semibold text-[#0b1826] shadow-xs transition hover:bg-[#efd085]"
                    >
                      {t.starCta}
                    </a>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 rounded-lg border border-[#2a465c] bg-[#07131f] px-3 py-1.5 text-xs">
                        <span className="text-[#8fb2be]">{t.campaignCodeLabel}</span>
                        <span className="font-mono font-semibold tracking-wide text-[#f7dc92]">
                          {activeCampaign.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyCampaignCode(activeCampaign.code)}
                          className="cursor-pointer rounded border border-[#2d4c63] bg-[#14293d] px-2 py-0.5 text-[11px] font-medium text-[#cfe3ea] transition hover:bg-[#1d3954]"
                        >
                          {copiedCode === activeCampaign.code ? `✓ ${t.copiedCode}` : t.copyCode}
                        </button>
                      </div>
                      <a
                        href={redeemCodeUrl(language, activeCampaign.code)}
                        className="inline-flex items-center rounded-lg bg-[#e3be68] px-4 py-2 text-xs font-semibold text-[#0b1826] shadow-xs transition hover:bg-[#efd085]"
                      >
                        {activeCampaignBadgeIds.length > 1
                          ? t.campaignClaimAll(activeCampaignBadgeIds.length)
                          : t.campaignClaimCta}
                      </a>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 1. 勋章图鉴与说明 */}
          {catalog.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="m-0 font-[var(--font-title)] text-xl font-semibold text-[#0b1826]">
                    {t.codexTitle}
                  </h2>
                  <p className="mt-1 mb-0 text-sm text-[#3d5460]">{t.codexSubtitle}</p>
                </div>

                {codexCategories.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCodexCategory("all");
                        setCodexExpanded(false);
                      }}
                      className={`cursor-pointer rounded-full border px-3.5 py-1 text-xs font-medium transition ${
                        codexCategory === "all"
                          ? "border-[#102331] bg-[#102331] text-[#f0cf78] shadow-sm"
                          : "border-[#bdd1d4] bg-white text-[#233a47] hover:border-[#8e7134] hover:text-[#07111d]"
                      }`}
                    >
                      {t.filterAll} ({catalog.length})
                    </button>
                    {codexCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setCodexCategory(cat);
                          setCodexExpanded(false);
                        }}
                        className={`cursor-pointer rounded-full border px-3.5 py-1 text-xs font-medium transition ${
                          codexCategory === cat
                            ? "border-[#102331] bg-[#102331] text-[#f0cf78] shadow-sm"
                            : "border-[#bdd1d4] bg-white text-[#233a47] hover:border-[#8e7134] hover:text-[#07111d]"
                        }`}
                      >
                        {t.categories[cat] || cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
                {visibleCodex.map((badge) => {
                  const isCounter = badge.wall_mode === "counter";
                  const isActive = !isCounter && badgeFilter === badge.id;
                  const desc = pickBadgeField(badge.description, language);
                  const obtain = pickBadgeField(badge.obtain_hint, language);
                  const countVal = data?.counters?.[badge.id] ?? 0;
                  const liveCampaign = campaignByBadge.get(badge.id);
                  const liveCampaignClaimed = liveCampaign
                    ? isCampaignClaimed(liveCampaign, claimState)
                    : false;
                  const liveCampaignNeedsStar = Boolean(
                    liveCampaign &&
                      isStarCampaign(liveCampaign) &&
                      !liveCampaignClaimed &&
                      !claimState.starUnlockedSlugs.has(liveCampaign.slug),
                  );
                  const liveCampaignStarUnlocked = Boolean(
                    liveCampaign &&
                      isStarCampaign(liveCampaign) &&
                      !liveCampaignClaimed &&
                      claimState.starUnlockedSlugs.has(liveCampaign.slug),
                  );

                  return (
                    <article
                      key={badge.id}
                      onClick={() => {
                        if (isCounter) return;
                        setBadgeFilter((prev) => (prev === badge.id ? "" : badge.id));
                        setPage(1);
                      }}
                      className={`flex gap-3.5 rounded-xl border p-4 shadow-xs transition @container ${
                        isCounter ? "cursor-default" : "cursor-pointer"
                      } ${
                        isActive
                          ? "border-[#a87c24] bg-[#fdf7e7] ring-1 ring-[#d7b35b]/60"
                          : "border-[#cde0e2] bg-white hover:border-[#9fb9be] hover:shadow-sm"
                      }`}
                    >
                      <MiniBadgeGlyph badge={badge} />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        {/* 标题行只在极窄卡片上换行：领取入口随卡片收窄，不会把卡片撑高 */}
                        <div className="flex flex-wrap items-center gap-1.5 @min-[268px]:flex-nowrap">
                          <strong className="min-w-0 font-[var(--font-title)] text-base font-semibold text-[#0b1826] @min-[268px]:truncate">
                            {badgeLabel(badge, language, badge.id)}
                          </strong>
                          <span className="ml-auto flex shrink-0 items-center gap-1.5">
                            <span
                              className={`rounded-full border border-[#c7dbde] bg-[#f2f8f8] px-2 py-0.5 text-[11px] font-medium text-[#314a56] ${
                                liveCampaign && !isCounter ? claimClasses.mode : ""
                              }`}
                            >
                              {isCounter ? t.counterLit(countVal) : t.modeListed}
                            </span>
                            {liveCampaign && (
                              liveCampaignNeedsStar ? (
                                <a
                                  href={GITHUB_REPO_URL}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setClaimState(rememberStarUnlocked(liveCampaign.slug));
                                  }}
                                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#d7b35b] bg-[#fdf6e3] px-2 py-0.5 text-[11px] font-semibold text-[#7a5410] transition hover:bg-[#f8ecc9]"
                                >
                                  {t.starCtaShort}
                                </a>
                              ) : (
                                <CampaignClaimPill
                                  claimed={liveCampaignClaimed}
                                  href={
                                    liveCampaignClaimed
                                      ? undefined
                                      : redeemCodeUrl(language, liveCampaign.code)
                                  }
                                  title={
                                    liveCampaignClaimed
                                      ? t.campaignClaimedTitle(liveCampaign.code)
                                      : t.campaignClaimTitle(liveCampaign.code)
                                  }
                                  label={
                                    liveCampaignClaimed
                                      ? `✓ ${t.campaignClaimed}`
                                      : t.campaignClaimFree
                                  }
                                  classes={claimClasses}
                                />
                              )
                            )}
                          </span>
                        </div>
                        {desc && (
                          <p className="m-0 text-xs leading-relaxed text-[#2b404d]">
                            {desc}
                          </p>
                        )}
                        {obtain && (
                          <p className="m-0 pt-0.5 text-[11px] leading-relaxed text-[#465f6b]">
                            <span className="font-semibold text-[#1d616b]">{t.obtainLabel}：</span>
                            {obtain}
                          </p>
                        )}
                        {badge.id === STAR_BADGE_ID && (
                          <div className="pt-1" onClick={(e) => e.stopPropagation()}>
                            {liveCampaign && liveCampaignStarUnlocked ? (
                              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#d7b35b]/60 bg-[#fdf8e8] px-2.5 py-1.5 text-[11px]">
                                <span className="font-mono font-semibold text-[#6e4c0e]">
                                  {liveCampaign.code}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyCampaignCode(liveCampaign.code)}
                                  className="cursor-pointer rounded border border-[#d7b35b] bg-white px-2 py-0.5 font-medium text-[#7a5410] transition hover:bg-[#f8ecc9]"
                                >
                                  {copiedCode === liveCampaign.code ? `✓ ${t.copiedCode}` : t.copyCode}
                                </button>
                                <a
                                  href={redeemCodeUrl(language, liveCampaign.code)}
                                  className="ml-auto font-semibold text-[#1b5a63] hover:underline"
                                >
                                  {t.campaignClaimCta}
                                </a>
                              </div>
                            ) : liveCampaign && liveCampaignNeedsStar ? (
                              <a
                                href={GITHUB_REPO_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setClaimState(rememberStarUnlocked(liveCampaign.slug))}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#d7b35b] bg-[#fdf6e3] px-2.5 py-1 text-[11px] font-semibold text-[#7a5410] transition hover:bg-[#f8ecc9]"
                              >
                                {t.starCta}
                              </a>
                            ) : !liveCampaignClaimed ? (
                              <a
                                href={GITHUB_REPO_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1b5a63] hover:underline"
                              >
                                {t.starRepoCta}
                              </a>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {filteredCodex.length > CODEX_COLLAPSE_LIMIT && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setCodexExpanded((v) => !v)}
                    className="cursor-pointer rounded-lg border border-[#bdd1d4] bg-white px-4 py-1.5 text-xs font-medium text-[#1b3240] transition hover:border-[#8e7134] hover:text-[#07111d]"
                  >
                    {codexExpanded
                      ? t.collapseCodex
                      : t.expandCodex(filteredCodex.length)}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 2. 社区荣誉名录 */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#c7dcde] pt-7">
              <h2 className="m-0 font-[var(--font-title)] text-xl font-semibold text-[#0b1826]">
                {t.wallHeading}
              </h2>

              <div className="flex flex-wrap items-center gap-2.5">
                {!useCompactSelector ? (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setBadgeFilter("");
                        setPage(1);
                      }}
                      className={`cursor-pointer rounded-full border px-3.5 py-1 text-xs font-medium transition ${
                        badgeFilter === ""
                          ? "border-[#102331] bg-[#102331] text-[#f0cf78] shadow-sm"
                          : "border-[#bdd1d4] bg-white text-[#233a47] hover:border-[#8e7134] hover:text-[#07111d]"
                      }`}
                    >
                      {t.filterAll}
                    </button>
                    {listedBadges.map((badge) => (
                      <button
                        key={badge.id}
                        type="button"
                        onClick={() => {
                          setBadgeFilter(badge.id);
                          setPage(1);
                        }}
                        className={`cursor-pointer rounded-full border px-3.5 py-1 text-xs font-medium transition ${
                          badgeFilter === badge.id
                            ? "border-[#102331] bg-[#102331] text-[#f0cf78] shadow-sm"
                            : "border-[#bdd1d4] bg-white text-[#233a47] hover:border-[#8e7134] hover:text-[#07111d]"
                        }`}
                      >
                        {badgeLabel(badge, language, badge.id)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <select
                    value={badgeFilter}
                    onChange={(e) => {
                      setBadgeFilter(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-[#bdd1d4] bg-white px-3 py-1.5 text-xs font-medium text-[#0f1f2e] outline-none focus:border-[#8e7134]"
                  >
                    <option value="">{t.filterAll}</option>
                    {listedBadges.map((badge) => (
                      <option key={badge.id} value={badge.id}>
                        {badgeLabel(badge, language, badge.id)}
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-[#bdd1d4] bg-white p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSortMode("newest");
                        setPage(1);
                      }}
                      className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition ${
                        sortMode === "newest"
                          ? "bg-[#0f2438] text-[#f7de9c]"
                          : "text-[#354c58] hover:text-[#0b1826]"
                      }`}
                    >
                      {t.sortNewest}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSortMode("most");
                        setPage(1);
                      }}
                      className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition ${
                        sortMode === "most"
                          ? "bg-[#0f2438] text-[#f7de9c]"
                          : "text-[#354c58] hover:text-[#0b1826]"
                      }`}
                    >
                      {t.sortMost}
                    </button>
                  </div>
                  <input
                    type="search"
                    value={queryInput}
                    onChange={(e) => setQueryInput(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="w-52 rounded-lg border border-[#bdd1d4] bg-white px-3 py-1.5 text-xs text-[#0f1f2e] placeholder:text-[#667d88] outline-none focus:border-[#8e7134]"
                  />
                </div>
              </div>
            </div>

            {/* 选中勋章筛选时的说明条 */}
            {selectedBadge && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d6b364] bg-[#fdf7e7] px-4 py-3 text-xs shadow-xs">
                <div className="flex items-center gap-3">
                  <MiniBadgeGlyph badge={selectedBadge} />
                  <div className="space-y-0.5">
                    <div className="font-semibold text-[#7a5410]">
                      {badgeLabel(selectedBadge, language, selectedBadge.id)}
                    </div>
                    <div className="text-[#233946]">
                      {pickBadgeField(selectedBadge.description, language)}
                    </div>
                    {pickBadgeField(selectedBadge.obtain_hint, language) && (
                      <div className="text-[#465f6b]">
                        <span className="font-semibold text-[#1d616b]">{t.obtainLabel}：</span>
                        {pickBadgeField(selectedBadge.obtain_hint, language)}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBadgeFilter("");
                    setPage(1);
                  }}
                  className="cursor-pointer rounded-lg border border-[#c8ad6c] bg-white px-3 py-1 text-xs font-medium text-[#1b3240] hover:border-[#8e7134]"
                >
                  {t.clearFilter}
                </button>
              </div>
            )}

            {/* Grid */}
            {loading ? (
              <div className="rounded-xl border border-[#cde0e2] bg-white p-10 text-center text-sm text-[#4a626e]">
                {t.loading}
              </div>
            ) : unavailable ? (
              <div className="rounded-xl border border-[#cde0e2] bg-white p-10 text-center text-sm text-[#4a626e]">
                {t.unavailable}
              </div>
            ) : !visibleItems.length ? (
              <div className="rounded-xl border border-[#cde0e2] bg-white p-10 text-center text-sm text-[#4a626e]">
                {t.empty}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {visibleItems.map((holder) => {
                  const visibleBadges = holder.badges.slice(0, 4);
                  const hiddenCount = holder.badges.length - visibleBadges.length;
                  return (
                    <button
                      key={holder.id}
                      type="button"
                      onClick={() => setSelectedHolder(holder)}
                      className="cursor-pointer rounded-xl border border-[#cde0e2] bg-white p-4 text-left shadow-xs transition hover:border-[#b0862b] hover:shadow-sm"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <strong className="truncate font-[var(--font-title)] text-base font-semibold text-[#0b1826]">
                          {holder.name}
                        </strong>
                        <span className="shrink-0 font-mono text-xs text-[#546d79]">
                          {holder.id}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {visibleBadges.map((bid) => {
                          const ed = formatEdition(holder.editions?.[bid]);
                          return (
                            <span
                              key={bid}
                              title={pickBadgeField(catalogMap.get(bid)?.description, language)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#d6bc7c] bg-[#fdf6e3] px-2 py-0.5 text-[11px] font-medium text-[#7a5410]"
                            >
                              <span>{badgeLabel(catalogMap.get(bid), language, bid)}</span>
                              {ed && <span className="font-mono text-[10px] text-[#1d616b]">{ed}</span>}
                            </span>
                          );
                        })}
                        {hiddenCount > 0 && (
                          <span className="rounded-full border border-[#bdd1d4] bg-[#eef5f6] px-2 py-0.5 text-[11px] font-medium text-[#314a56]">
                            {t.moreBadges(hiddenCount)}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {(data?.total ?? 0) > (data?.limit ?? 120) && (
              <div className="flex items-center justify-center gap-4 pt-2 text-xs">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="cursor-pointer rounded-lg border border-[#bdd1d4] bg-white px-3 py-1.5 font-medium text-[#1b3240] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {t.prevPage}
                </button>
                <span className="font-mono text-[#465f6b]">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="cursor-pointer rounded-lg border border-[#bdd1d4] bg-white px-3 py-1.5 font-medium text-[#1b3240] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {t.nextPage}
                </button>
              </div>
            )}
          </div>
          {/* 3. 作品投稿与勋章申请（Turnstile 防刷 → 私有审核仓库） */}
          <HonorsSubmitSection
            language={language}
            open={submitOpen}
            onToggle={() => setSubmitOpen((v) => !v)}
          />
        </section>
      </main>

      {/* 持有人完整勋章陈列弹窗（支持未来单人收藏几十枚勋章） */}
      {selectedHolder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setSelectedHolder(null)}
        >
          <div
            className="max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#cde0e2] bg-white p-6 text-[#0f1f2e] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#e2eff1] pb-4">
              <div>
                <div className="flex items-baseline gap-2.5">
                  <h3 className="m-0 font-[var(--font-title)] text-xl font-semibold text-[#0b1826]">
                    {selectedHolder.name}
                  </h3>
                  <span className="font-mono text-xs text-[#546d79]">{selectedHolder.id}</span>
                </div>
                <p className="mt-1 mb-0 text-xs text-[#465f6b]">
                  {t.holderModalTitle(selectedHolder.badges.length)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHolder(null)}
                className="cursor-pointer rounded-lg border border-[#bdd1d4] px-3 py-1 text-xs font-medium text-[#1b3240] hover:border-[#8e7134]"
              >
                {t.closeModal}
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              {selectedHolder.badges.map((bid) => {
                const badgeDef = catalogMap.get(bid);
                const desc = pickBadgeField(badgeDef?.description, language);
                const ed = formatEdition(selectedHolder.editions?.[bid]);
                return (
                  <div
                    key={bid}
                    className="flex items-center gap-3 rounded-xl border border-[#dfecef] bg-[#f8fbfb] p-3"
                  >
                    {badgeDef && <MiniBadgeGlyph badge={badgeDef} />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#0b1826]">
                        <span>{badgeLabel(badgeDef, language, bid)}</span>
                        {ed && (
                          <span className="rounded-full border border-[#d6bc7c] bg-[#fdf6e3] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#7a5410]">
                            NO. {ed.slice(1)}
                          </span>
                        )}
                      </div>
                      {desc && <p className="mt-0.5 mb-0 text-xs leading-relaxed text-[#3d5460]">{desc}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <SiteFooter language={language} />
    </div>
  );
}
