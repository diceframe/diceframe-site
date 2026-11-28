import { useEffect, useMemo, useState } from "react";
import { SiteFooter, SiteHeader } from "~/components/SiteChrome";
import { HonorsSubmitSection } from "~/components/honors/HonorsSubmitSection";
import {
  HONORS_API_BASE,
  badgeLabel,
  honorsPath,
  pickBadgeField,
  redeemPath,
  type SiteBadgeDefinition,
} from "~/config/honors";
import type { SiteLanguage } from "~/config/site";

interface WallHolder {
  id: string;
  name: string;
  badges: string[];
}

interface WallApiResponse {
  ok: boolean;
  page: number;
  limit: number;
  total: number;
  items: WallHolder[];
  counters: Record<string, number>;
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
    categories: {
      milestone: "Milestones & Events",
      creation: "Creations & Stories",
      community: "Contributors",
      tribute: "Special Tribute",
    } as Record<string, string>,
  },
} as const;

const THEME_COLORS: Record<string, { bg: string; rim: string; accent: string }> = {
  starlight: { bg: "#122b61", rim: "#e4c279", accent: "#fff1c7" },
  celestial: { bg: "#174166", rim: "#d8b874", accent: "#bfe8ff" },
  crimson: { bg: "#761826", rim: "#e3ac6c", accent: "#ffdfba" },
  jade: { bg: "#114d3f", rim: "#9adac2", accent: "#e4fff5" },
  bronze: { bg: "#2e3643", rim: "#c8a878", accent: "#f0e1c2" },
};

function MiniBadgeGlyph({ badge }: { badge: SiteBadgeDefinition }) {
  const colors = THEME_COLORS[badge.theme] || THEME_COLORS.starlight;
  let outer: React.ReactNode;
  switch (badge.shape) {
    case "shield":
      outer = <path d="M24 3L42 10V24C42 34 34.8 41.2 24 45C13.2 41.2 6 34 6 24V10L24 3Z" fill={colors.bg} stroke={colors.rim} strokeWidth="2.2" />;
      break;
    case "diamond":
      outer = <path d="M24 3L45 24L24 45L3 24Z" fill={colors.bg} stroke={colors.rim} strokeWidth="2.2" />;
      break;
    case "wax-seal":
      outer = <path d="M24 4C29 3.5 33 6 37 8C41 10 44 14 44.5 19C45 24 43 29 41 34C39 39 34 43 29 44C24 45 19 44 14 42C9 40 6 35 4.5 30C3 25 4 19 6 14C8 9 13 6 18 5C20 4.5 22 4.2 24 4Z" fill={colors.bg} stroke={colors.rim} strokeWidth="2" />;
      break;
    case "hexagon":
      outer = <polygon points="24,3 42,13.5 42,34.5 24,45 6,34.5 6,13.5" fill={colors.bg} stroke={colors.rim} strokeWidth="2.2" strokeLinejoin="round" />;
      break;
    default:
      outer = <circle cx="24" cy="24" r="20.5" fill={colors.bg} stroke={colors.rim} strokeWidth="2.2" />;
  }

  let icon: React.ReactNode;
  if (badge.id === "pioneer" || badge.shape === "shield") {
    icon = (
      <>
        <polygon points="24,13 33,18 33,29 24,34 15,29 15,18" fill="none" stroke={colors.accent} strokeWidth="1.6" />
        <polygon points="24,16 30,27 18,27" fill="none" stroke={colors.rim} strokeWidth="1.3" />
      </>
    );
  } else if (badge.id === "world_weaver" || badge.shape === "coin") {
    icon = (
      <>
        <circle cx="24" cy="24" r="9" fill="none" stroke={colors.accent} strokeWidth="1.5" />
        <ellipse cx="24" cy="24" rx="14" ry="4.5" transform="rotate(-24 24 24)" fill="none" stroke={colors.rim} strokeWidth="1.4" />
      </>
    );
  } else if (badge.id === "chronicler" || badge.shape === "wax-seal") {
    icon = (
      <>
        <rect x="16" y="15" width="13" height="18" rx="2" fill="none" stroke={colors.rim} strokeWidth="1.6" />
        <path d="M23 31L33 15" stroke={colors.accent} strokeWidth="1.8" strokeLinecap="round" />
      </>
    );
  } else if (badge.id === "arcane_forger" || badge.shape === "hexagon") {
    icon = (
      <>
        <path d="M19 18L14 24L19 30M29 18L34 24L29 30" stroke={colors.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <polygon points="24,16 26.8,24 24,32 21.2,24" fill={colors.rim} />
      </>
    );
  } else {
    icon = (
      <>
        <path d="M24 12L26.5 21.5L36 24L26.5 26.5L24 36L21.5 26.5L12 24L21.5 21.5Z" fill={colors.rim} fillOpacity="0.28" stroke={colors.accent} strokeWidth="1.5" />
        <circle cx="24" cy="24" r="2" fill={colors.accent} />
      </>
    );
  }

  return (
    <svg viewBox="0 0 48 48" className="h-10 w-10 shrink-0 drop-shadow-sm" aria-hidden="true">
      {outer}
      {icon}
    </svg>
  );
}

export function HonorsWallPage({ language }: { language: SiteLanguage }) {
  const t = copy[language];
  const otherLanguage: SiteLanguage = language === "en" ? "zh" : "en";

  const [badgeFilter, setBadgeFilter] = useState("");
  const [codexCategory, setCodexCategory] = useState("all");
  const [codexExpanded, setCodexExpanded] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(
    () => typeof window !== "undefined" && window.location.hash === "#submit",
  );
  const [queryInput, setQueryInput] = useState("");
  const [page, setPage] = useState(1);

  const requestKey = `${page}:${badgeFilter}`;
  const [wallState, setWallState] = useState<{
    key: string;
    data: WallApiResponse | null;
    unavailable: boolean;
  }>({ key: "", data: null, unavailable: false });

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: "120" });
    if (badgeFilter) params.set("badge", badgeFilter);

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
  }, [page, badgeFilter, requestKey]);

  const loading = wallState.key !== requestKey;
  const unavailable = wallState.key === requestKey && wallState.unavailable;
  const data = wallState.data;

  const catalog = useMemo(() => data?.catalog ?? [], [data]);
  const catalogMap = useMemo(
    () => new Map(catalog.map((item) => [item.id, item])),
    [catalog],
  );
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

                  return (
                    <article
                      key={badge.id}
                      onClick={() => {
                        if (isCounter) return;
                        setBadgeFilter((prev) => (prev === badge.id ? "" : badge.id));
                        setPage(1);
                      }}
                      className={`flex gap-3.5 rounded-xl border p-4 shadow-xs transition ${
                        isCounter ? "cursor-default" : "cursor-pointer"
                      } ${
                        isActive
                          ? "border-[#a87c24] bg-[#fdf7e7] ring-1 ring-[#d7b35b]/60"
                          : "border-[#cde0e2] bg-white hover:border-[#9fb9be] hover:shadow-sm"
                      }`}
                    >
                      <MiniBadgeGlyph badge={badge} />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <strong className="font-[var(--font-title)] text-base font-semibold text-[#0b1826]">
                            {badgeLabel(badge, language, badge.id)}
                          </strong>
                          <span className="rounded-full border border-[#c7dbde] bg-[#f2f8f8] px-2 py-0.5 text-[11px] font-medium text-[#314a56]">
                            {isCounter ? t.counterLit(countVal) : t.modeListed}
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

                <input
                  type="search"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-52 rounded-lg border border-[#bdd1d4] bg-white px-3 py-1.5 text-xs text-[#0f1f2e] placeholder:text-[#667d88] outline-none focus:border-[#8e7134]"
                />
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
                {visibleItems.map((holder) => (
                  <article
                    key={holder.id}
                    className="rounded-xl border border-[#cde0e2] bg-white p-4 shadow-xs transition hover:border-[#b0862b] hover:shadow-sm"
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
                      {holder.badges.map((bid) => (
                        <span
                          key={bid}
                          title={pickBadgeField(catalogMap.get(bid)?.description, language)}
                          className="rounded-full border border-[#d6bc7c] bg-[#fdf6e3] px-2 py-0.5 text-[11px] font-medium text-[#7a5410]"
                        >
                          {badgeLabel(catalogMap.get(bid), language, bid)}
                        </span>
                      ))}
                    </div>
                  </article>
                ))}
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
      <SiteFooter language={language} />
    </div>
  );
}
