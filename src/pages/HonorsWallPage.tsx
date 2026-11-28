import { useEffect, useMemo, useState } from "react";
import { SiteFooter, SiteHeader } from "~/components/SiteChrome";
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
    modeCounter: "纪念印记 · 汇总计数",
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
    modeCounter: "Milestone Mark · Aggregate",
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
  lantern: { bg: "#641724", rim: "#dfa580", accent: "#ffe6d1" },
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
  } else if (badge.id === "lantern_keeper" || badge.shape === "diamond") {
    icon = (
      <>
        <path d="M19 18H29L27.5 30H20.5Z" fill="none" stroke={colors.rim} strokeWidth="1.6" />
        <circle cx="24" cy="24" r="2.6" fill={colors.accent} />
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
    <svg viewBox="0 0 48 48" className="h-10 w-10 shrink-0 drop-shadow-md" aria-hidden="true">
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
            <div className="mt-5">
              <a
                href={redeemPath(language)}
                className="inline-flex items-center rounded-lg border border-[rgba(215,179,91,0.5)] bg-[rgba(215,179,91,0.14)] px-4 py-2 text-sm font-medium text-[var(--gold-bright)] transition hover:bg-[rgba(215,179,91,0.24)]"
              >
                {t.redeemCta}
              </a>
            </div>
          </div>
        </section>

        <section className="page-shell space-y-10 pb-20 pt-8">
          {/* 1. 勋章图鉴与说明（未来支持数十枚按系列浏览 + 折叠展开） */}
          {catalog.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="m-0 font-[var(--font-title)] text-xl font-semibold text-[var(--paper-pale)]">
                    {t.codexTitle}
                  </h2>
                  <p className="mt-1 mb-0 text-sm text-[var(--muted)]">{t.codexSubtitle}</p>
                </div>

                {codexCategories.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCodexCategory("all");
                        setCodexExpanded(false);
                      }}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition ${
                        codexCategory === "all"
                          ? "border-[var(--gold)] bg-[rgba(215,179,91,0.18)] text-[var(--gold-bright)]"
                          : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]"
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
                        className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition ${
                          codexCategory === cat
                            ? "border-[var(--gold)] bg-[rgba(215,179,91,0.18)] text-[var(--gold-bright)]"
                            : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        {t.categories[cat] || cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {visibleCodex.map((badge) => {
                  const isCounter = badge.wall_mode === "counter";
                  const isActive = !isCounter && badgeFilter === badge.id;
                  const subtitle = pickBadgeField(badge.subtitle, language);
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
                      className={`flex gap-3.5 rounded-xl border p-4 transition ${
                        isCounter ? "cursor-default" : "cursor-pointer"
                      } ${
                        isActive
                          ? "border-[var(--gold)] bg-[rgba(215,179,91,0.12)] shadow-md"
                          : "border-[var(--line)] bg-[var(--ink-panel)] hover:border-[rgba(215,179,91,0.45)]"
                      }`}
                    >
                      <MiniBadgeGlyph badge={badge} />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <strong className="font-[var(--font-title)] text-base text-[var(--paper-pale)]">
                            {badgeLabel(badge, language, badge.id)}
                          </strong>
                          <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
                            {isCounter ? t.counterLit(countVal) : t.modeListed}
                          </span>
                        </div>
                        {subtitle && (
                          <div className="text-xs font-medium text-[var(--gold-bright)]">
                            {subtitle}
                          </div>
                        )}
                        {desc && (
                          <p className="m-0 text-xs leading-relaxed text-[var(--text)]/85">
                            {desc}
                          </p>
                        )}
                        {obtain && (
                          <p className="m-0 pt-0.5 text-[11px] leading-relaxed text-[var(--muted)]">
                            <span className="text-[var(--cyan-bright)]">{t.obtainLabel}：</span>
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
                    className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--ink-panel)] px-4 py-1.5 text-xs text-[var(--paper-pale)] transition hover:border-[var(--gold)]"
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
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-6">
              <h2 className="m-0 font-[var(--font-title)] text-xl font-semibold text-[var(--paper-pale)]">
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
                      className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition ${
                        badgeFilter === ""
                          ? "border-[var(--gold)] bg-[rgba(215,179,91,0.18)] text-[var(--gold-bright)]"
                          : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]"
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
                        className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition ${
                          badgeFilter === badge.id
                            ? "border-[var(--gold)] bg-[rgba(215,179,91,0.18)] text-[var(--gold-bright)]"
                            : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]"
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
                    className="rounded-lg border border-[var(--line)] bg-[var(--ink-panel)] px-3 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--gold)]"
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
                  className="w-52 rounded-lg border border-[var(--line)] bg-[var(--ink-panel)] px-3 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--gold)]"
                />
              </div>
            </div>

            {/* 选中勋章筛选时的说明条 */}
            {selectedBadge && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(215,179,91,0.4)] bg-[rgba(215,179,91,0.09)] px-4 py-3 text-xs">
                <div className="flex items-center gap-3">
                  <MiniBadgeGlyph badge={selectedBadge} />
                  <div className="space-y-0.5">
                    <div className="font-semibold text-[var(--gold-bright)]">
                      {badgeLabel(selectedBadge, language, selectedBadge.id)}
                    </div>
                    <div className="text-[var(--text)]/90">
                      {pickBadgeField(selectedBadge.description, language)}
                    </div>
                    {pickBadgeField(selectedBadge.obtain_hint, language) && (
                      <div className="text-[var(--muted)]">
                        {t.obtainLabel}：{pickBadgeField(selectedBadge.obtain_hint, language)}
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
                  className="cursor-pointer rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs text-[var(--paper-pale)] hover:border-[var(--gold)]"
                >
                  {t.clearFilter}
                </button>
              </div>
            )}

            {/* Grid */}
            {loading ? (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--ink-panel)] p-10 text-center text-sm text-[var(--muted)]">
                {t.loading}
              </div>
            ) : unavailable ? (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--ink-panel)] p-10 text-center text-sm text-[var(--muted)]">
                {t.unavailable}
              </div>
            ) : !visibleItems.length ? (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--ink-panel)] p-10 text-center text-sm text-[var(--muted)]">
                {t.empty}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {visibleItems.map((holder) => (
                  <article
                    key={holder.id}
                    className="rounded-xl border border-[var(--line)] bg-[var(--ink-panel)] p-4 transition hover:border-[rgba(215,179,91,0.5)]"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <strong className="truncate font-[var(--font-title)] text-base text-[var(--paper-pale)]">
                        {holder.name}
                      </strong>
                      <span className="shrink-0 font-mono text-xs text-[var(--muted)]">
                        {holder.id}
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {holder.badges.map((bid) => (
                        <span
                          key={bid}
                          title={pickBadgeField(catalogMap.get(bid)?.description, language)}
                          className="rounded-full border border-[rgba(215,179,91,0.35)] bg-[rgba(215,179,91,0.1)] px-2 py-0.5 text-[11px] text-[var(--gold-bright)]"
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
                  className="cursor-pointer rounded-lg border border-[var(--line)] px-3 py-1.5 text-[var(--paper-pale)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {t.prevPage}
                </button>
                <span className="font-mono text-[var(--muted)]">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="cursor-pointer rounded-lg border border-[var(--line)] px-3 py-1.5 text-[var(--paper-pale)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {t.nextPage}
                </button>
              </div>
            )}
          </div>
        </section>
      </main>
      <SiteFooter language={language} />
    </div>
  );
}
