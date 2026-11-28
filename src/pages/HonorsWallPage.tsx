import { useEffect, useMemo, useState } from "react";
import { SiteFooter, SiteHeader } from "~/components/SiteChrome";
import {
  HONORS_API_BASE,
  badgeLabel,
  honorsPath,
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

const copy = {
  zh: {
    eyebrow: "DICEFRAME · 社区荣誉殿堂",
    heading: "社区荣誉墙",
    lead: "致敬陪伴 DiceFrame 成长的活动获奖者、模组创作者与开源共建者。每一枚纪念饰品均可通过离线凭证在客户端 3D 收藏。",
    redeemCta: "持有兑换码？前往兑换凭证 →",
    filterAll: "全部",
    searchPlaceholder: "按署名或编号搜索…",
    searchBtn: "搜索",
    loading: "正在载入荣誉名录…",
    empty: "暂无公开展示的荣誉铭牌。",
    unavailable: "荣誉墙服务暂未连接，请稍后刷新重试。",
    counterLit: (n: number) => `已有 ${n} 位冒险者点亮`,
    prevPage: "上一页",
    nextPage: "下一页",
  },
  en: {
    eyebrow: "DICEFRAME · COMMUNITY HONORS",
    heading: "Community Honors Wall",
    lead: "Celebrating contest winners, adventure creators, and open-source contributors who help DiceFrame grow.",
    redeemCta: "Have a redemption code? Claim your credential →",
    filterAll: "All",
    searchPlaceholder: "Search by name or serial...",
    searchBtn: "Search",
    loading: "Loading honors directory...",
    empty: "No public honor plaques listed yet.",
    unavailable: "The honors directory is currently unavailable. Please try again later.",
    counterLit: (n: number) => `${n} adventurers lit`,
    prevPage: "Previous",
    nextPage: "Next",
  },
} as const;

export function HonorsWallPage({ language }: { language: SiteLanguage }) {
  const t = copy[language];
  const otherLanguage: SiteLanguage = language === "en" ? "zh" : "en";

  const [badgeFilter, setBadgeFilter] = useState("");
  const [queryInput, setQueryInput] = useState("");
  const [queryApplied, setQueryApplied] = useState("");
  const [page, setPage] = useState(1);

  const requestKey = `${page}:${badgeFilter}:${queryApplied}`;
  const [wallState, setWallState] = useState<{
    key: string;
    data: WallApiResponse | null;
    unavailable: boolean;
  }>({ key: "", data: null, unavailable: false });

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: "60" });
    if (badgeFilter) params.set("badge", badgeFilter);
    if (queryApplied) params.set("q", queryApplied);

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
  }, [page, badgeFilter, queryApplied, requestKey]);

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
  const counterBadges = useMemo(
    () => catalog.filter((item) => item.wall_mode === "counter"),
    [catalog],
  );

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.limit ?? 60)));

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

        <section className="page-shell space-y-6 pb-20 pt-8">
          {/* Aggregate counter badges */}
          {counterBadges.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {counterBadges.map((badge) => (
                <div
                  key={badge.id}
                  className="inline-flex items-center gap-2.5 rounded-full border border-[var(--line)] bg-[var(--ink-panel)] px-4 py-1.5 text-xs"
                >
                  <span className="font-semibold text-[var(--gold-bright)]">
                    {badgeLabel(badge, language, badge.id)}
                  </span>
                  <span className="text-[var(--muted)]">
                    {t.counterLit(data?.counters?.[badge.id] ?? 0)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setBadgeFilter("");
                  setPage(1);
                }}
                className={`cursor-pointer rounded-full border px-3.5 py-1 text-xs transition ${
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
                  className={`cursor-pointer rounded-full border px-3.5 py-1 text-xs transition ${
                    badgeFilter === badge.id
                      ? "border-[var(--gold)] bg-[rgba(215,179,91,0.18)] text-[var(--gold-bright)]"
                      : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {badgeLabel(badge, language, badge.id)}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setQueryApplied(queryInput.trim());
                setPage(1);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-52 rounded-lg border border-[var(--line)] bg-[var(--ink-panel)] px-3 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--gold)]"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--ink-panel)] px-3 py-1.5 text-xs text-[var(--paper-pale)] hover:border-[var(--gold)]"
              >
                {t.searchBtn}
              </button>
            </form>
          </div>

          {/* Grid */}
          {loading ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--ink-panel)] p-10 text-center text-sm text-[var(--muted)]">
              {t.loading}
            </div>
          ) : unavailable ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--ink-panel)] p-10 text-center text-sm text-[var(--muted)]">
              {t.unavailable}
            </div>
          ) : !data?.items?.length ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--ink-panel)] p-10 text-center text-sm text-[var(--muted)]">
              {t.empty}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {data.items.map((holder) => (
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
          {(data?.total ?? 0) > (data?.limit ?? 60) && (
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
        </section>
      </main>
      <SiteFooter language={language} />
    </div>
  );
}
