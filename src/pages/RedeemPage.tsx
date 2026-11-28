import { useEffect, useState, type FormEvent } from "react";
import { SiteFooter, SiteHeader } from "~/components/SiteChrome";
import { HONORS_API_BASE, honorsPath, redeemPath } from "~/config/honors";
import type { SiteLanguage } from "~/config/site";

const SAVED_PLAQUE_KEY = "diceframe:honors:savedPlaque";

interface SavedPlaque {
  token: string;
  id: string;
  name: string;
}

function readSavedPlaque(): SavedPlaque | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SAVED_PLAQUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPlaque>;
    if (typeof parsed.token === "string" && parsed.token.startsWith("DFB1.") && parsed.id && parsed.name) {
      return { token: parsed.token, id: String(parsed.id), name: String(parsed.name) };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeSavedPlaque(plaque: SavedPlaque | null): void {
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

interface RedeemResult {
  token: string;
  holder: {
    id: string;
    name: string;
    badges: string[];
    is_public: boolean;
    wall_status?: string;
    iat: number;
  };
}

const copy = {
  zh: {
    eyebrow: "DICEFRAME · 荣誉殿堂",
    heading: "兑换纪念勋章",
    lead: "输入活动或社区共创获得的兑换码，定制专属署名并获取可在 DiceFrame 客户端点亮的勋章领取码。",
    tabRedeem: "兑换勋章",
    tabRecover: "找回领取码",
    codeLabel: "兑换码",
    codePlaceholder: "例如：DF-K7M2-9X4P-Q8V3",
    nameLabel: "刻在勋章上的署名",
    namePlaceholder: "输入你希望展示的昵称（1~20 字，请勿包含链接或联系方式）",
    publicLabel: "将我的署名展示在社区荣誉墙",
    publicHint: "提交后即可获得勋章领取码；公开署名经审核后将展示在社区荣誉墙。",
    pendingNotice: "你的公开署名已提交审核，审核通过后将展示在社区荣誉墙；现在即可复制上方领取码回客户端点亮。",
    mergeToggle: "我已有勋章，合并到同一张铭牌",
    mergeHelpLabel: "什么是合并到同一张铭牌？",
    mergeHelpBody:
      "每位玩家在荣誉殿堂拥有一个个人专属编号（如 DF-0001，代表你的个人铭牌而非单枚勋章序号）。第一次兑换无需勾选；以后获得第 2 枚、第 3 枚勋章时勾选此项并粘贴旧的 DFB1. 领取码，新勋章会自动归集到你的同一个编号下，在客户端一起点亮、在荣誉墙同一张卡片展示。",
    mergePlaceholder: "可选：粘贴你之前的 DFB1. 勋章领取码",
    faqTitle: "常见问题",
    faqItems: [
      {
        q: "DF-0001 是某枚勋章的序号吗？",
        a: "不是。DF-xxxx 是你在 DiceFrame 荣誉殿堂的个人铭牌编号，你之后收藏的所有勋章都可以挂在这个专属编号下。",
      },
      {
        q: "活动兑换码和 DFB1. 领取码有什么区别？",
        a: "DF-XXXX-... 是一次性活动兑换码，只能在本页兑换；提交后生成的 DFB1.... 才是你的专属勋章领取码，请复制后贴进客户端「设置 → 荣誉殿堂」点亮。",
      },
      {
        q: "换电脑或重装后勋章还在吗？",
        a: "在。只要保存好 DFB1. 领取码（或用个人兑换码在本页「找回领取码」），随时可以重新粘贴恢复。",
      },
    ],
    savedBanner: (name: string, id: string) =>
      `已自动识别本机保存的铭牌「${name} (${id})」，新兑换的勋章将自动合并到同一块铭牌中。`,
    switchNewPlaque: "改用新铭牌",
    submitRedeem: "兑换并生成领取码",
    submitRecover: "找回领取码",
    working: "正在处理…",
    resultTitle: "纪念勋章领取码已生成",
    resultHolder: "授予署名",
    resultSerial: "专属编号",
    resultBadges: "包含勋章",
    copyBtn: "一键复制领取码",
    copiedBtn: "已复制到剪贴板",
    nextStep:
      "打开 DiceFrame → 管理 → 设置 → 荣誉殿堂，粘贴上方领取码即可点亮并欣赏你的纪念勋章。",
    wallLink: "查看社区荣誉墙",
    errCodeRequired: "请先输入兑换码。",
    errNameRequired: "请填写想刻在勋章上的署名。",
    errNetwork: "暂时无法连接服务，请稍后重试。",
    errMap: {
      code_not_found: "未找到该兑换码，请核对输入是否有误。",
      code_already_claimed: "该个人兑换码已被使用；如果你是本人，请切换到「找回领取码」。",
      code_expired: "该限时活动兑换码已过期。",
      code_exhausted: "该活动兑换码已领完。",
      already_claimed_campaign: "你已经领取过该活动兑换码，无需重复领取。",
      campaign_code_no_recover: "全服通用活动码无法用于找回个人铭牌，请使用个人专属兑换码或妥善保存你的 DFB1. 领取码。",
    } as Record<string, string>,
  },
  en: {
    eyebrow: "DICEFRAME · HONORS",
    heading: "Redeem Commemorative Badges",
    lead: "Enter your event or contributor code to personalize your plaque and get a badge code for DiceFrame.",
    tabRedeem: "Redeem Badges",
    tabRecover: "Recover Badge Code",
    codeLabel: "Redemption code",
    codePlaceholder: "e.g. DF-K7M2-9X4P-Q8V3",
    nameLabel: "Engraved display name",
    namePlaceholder: "Name to engrave on your plaque (1–20 chars, no links or contacts)",
    publicLabel: "Display my name on the community honors wall",
    publicHint: "You will receive your badge code right away; public wall entries appear after review.",
    pendingNotice: "Your public wall entry is pending review. You can copy your badge code and unlock it in DiceFrame right now.",
    mergeToggle: "Merge into my existing plaque",
    mergeHelpLabel: "What does merging into the same plaque mean?",
    mergeHelpBody:
      "Each member gets one personal serial ID (e.g. DF-0001, your personal plaque ID rather than a per-badge counter). Leave unchecked on your first redemption. When you earn a 2nd or 3rd badge later, check this box and paste your previous DFB1. badge code so all your badges stay unified under the same serial ID in both the client and the Honors Wall.",
    mergePlaceholder: "Optional: paste your previous DFB1. badge code",
    faqTitle: "Quick Guide",
    faqItems: [
      {
        q: "Is DF-0001 a per-badge edition number?",
        a: "No. DF-xxxx is your personal DiceFrame Honors plaque ID — all badges you earn later can be collected together under this same ID.",
      },
      {
        q: "What is the difference between a redemption code and a DFB1. badge code?",
        a: "DF-XXXX-... is a one-time event code redeemed on this page. The DFB1.... string generated here is your personal badge code to paste into DiceFrame Settings → Honors.",
      },
      {
        q: "Will I keep my badges on a new computer?",
        a: "Yes. Keep your DFB1. badge code (or use Recover with a personal code) and paste it into any DiceFrame installation anytime.",
      },
    ],
    savedBanner: (name: string, id: string) =>
      `Recognized your saved plaque "${name} (${id})" on this browser — new badges will merge into it automatically.`,
    switchNewPlaque: "Create new plaque instead",
    submitRedeem: "Redeem & Get Badge Code",
    submitRecover: "Recover Badge Code",
    working: "Processing...",
    resultTitle: "Your Badge Code Is Ready",
    resultHolder: "Awarded to",
    resultSerial: "Serial No.",
    resultBadges: "Badges",
    copyBtn: "Copy Badge Code",
    copiedBtn: "Copied",
    nextStep:
      "Open DiceFrame → Manage → Settings → Honors and paste the code above to unlock your badges.",
    wallLink: "Browse Community Honors Wall",
    errCodeRequired: "Please enter your redemption code.",
    errNameRequired: "Please enter a display name.",
    errNetwork: "Unable to connect right now. Please try again shortly.",
    errMap: {
      code_not_found: "Redemption code not found. Please check your input.",
      code_already_claimed: "This personal code has already been claimed. Switch to Recover if it belongs to you.",
      code_expired: "This limited-time event code has expired.",
      code_exhausted: "This campaign code has reached its redemption limit.",
      already_claimed_campaign: "You have already redeemed this campaign code.",
      campaign_code_no_recover: "Shared campaign codes cannot recover a personal plaque; please use a personal code or keep your DFB1. badge code.",
    } as Record<string, string>,
  },
} as const;

export function RedeemPage({ language }: { language: SiteLanguage }) {
  const t = copy[language];
  const otherLanguage: SiteLanguage = language === "en" ? "zh" : "en";

  const [mode, setMode] = useState<"redeem" | "recover">("redeem");
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [showMerge, setShowMerge] = useState(false);
  const [showMergeHelp, setShowMergeHelp] = useState(false);
  const [existingToken, setExistingToken] = useState("");
  const [savedPlaque, setSavedPlaque] = useState<SavedPlaque | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RedeemResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const saved = readSavedPlaque();
    if (saved) {
      setSavedPlaque(saved);
      setExistingToken(saved.token);
      setShowMerge(true);
      setDisplayName((prev) => prev || saved.name);
    }
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setCopied(false);

    const cleanedCode = code.trim();
    if (!cleanedCode) {
      setError(t.errCodeRequired);
      return;
    }
    if (mode === "redeem" && !displayName.trim()) {
      setError(t.errNameRequired);
      return;
    }

    setBusy(true);
    try {
      const endpoint = mode === "redeem" ? "/api/redeem" : "/api/recover";
      const payload =
        mode === "redeem"
          ? {
              code: cleanedCode,
              display_name: displayName.trim(),
              is_public: isPublic,
              existing_token: showMerge ? existingToken.trim() : "",
            }
          : { code: cleanedCode };

      const res = await fetch(`${HONORS_API_BASE}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        error?: string;
        token?: string;
        holder?: RedeemResult["holder"];
      };
      if (!res.ok || !data.ok || !data.token || !data.holder) {
        const mapped = data.code ? t.errMap[data.code] : undefined;
        setError(mapped || data.error || t.errNetwork);
        return;
      }
      setResult({ token: data.token, holder: data.holder });
      const nextSaved: SavedPlaque = {
        token: data.token,
        id: data.holder.id,
        name: data.holder.name,
      };
      writeSavedPlaque(nextSaved);
      setSavedPlaque(nextSaved);
      setExistingToken(data.token);
      setShowMerge(true);
    } catch {
      setError(t.errNetwork);
    } finally {
      setBusy(false);
    }
  }

  async function copyToken() {
    if (!result?.token) return;
    try {
      await navigator.clipboard.writeText(result.token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback ignored; token remains selectable in textarea
    }
  }

  return (
    <div className="docs-page">
      <SiteHeader language={language} languageHref={redeemPath(otherLanguage)} />
      <main>
        <section className="docs-hero">
          <div className="page-shell">
            <div className="eyebrow">
              <span />
              {t.eyebrow}
            </div>
            <h1>{t.heading}</h1>
            <p className="info-lead">{t.lead}</p>
          </div>
        </section>

        <section className="page-shell pb-20 pt-8">
          <div className="mx-auto max-w-2xl space-y-6">
            {/* Mode Switcher */}
            <div className="flex gap-2 rounded-xl border border-[var(--line)] bg-[var(--ink-panel)] p-1.5">
              <button
                type="button"
                onClick={() => {
                  setMode("redeem");
                  setError("");
                }}
                className={`flex-1 cursor-pointer rounded-lg px-4 py-2.5 text-sm font-medium transition ${
                  mode === "redeem"
                    ? "bg-[rgba(215,179,91,0.18)] text-[var(--gold-bright)] ring-1 ring-[rgba(215,179,91,0.45)]"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                {t.tabRedeem}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("recover");
                  setError("");
                }}
                className={`flex-1 cursor-pointer rounded-lg px-4 py-2.5 text-sm font-medium transition ${
                  mode === "recover"
                    ? "bg-[rgba(215,179,91,0.18)] text-[var(--gold-bright)] ring-1 ring-[rgba(215,179,91,0.45)]"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                {t.tabRecover}
              </button>
            </div>

            {/* Form Card */}
            <form
              onSubmit={onSubmit}
              className="space-y-5 rounded-2xl border border-[var(--line)] bg-[var(--ink-panel)] p-6 shadow-xl"
            >
              <div className="space-y-2">
                <label className="block text-sm font-medium text-[var(--paper-pale)]">
                  {t.codeLabel}
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={t.codePlaceholder}
                  autoComplete="off"
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--ink)] px-3.5 py-2.5 font-mono text-sm text-[var(--text)] outline-none focus:border-[var(--gold)]"
                />
              </div>

              {mode === "redeem" && (
                <>
                  {savedPlaque && showMerge && existingToken === savedPlaque.token && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[rgba(215,179,91,0.45)] bg-[rgba(215,179,91,0.12)] px-3.5 py-2.5 text-xs text-[var(--gold-bright)]">
                      <span>{t.savedBanner(savedPlaque.name, savedPlaque.id)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMerge(false);
                          setExistingToken("");
                          setDisplayName("");
                        }}
                        className="shrink-0 cursor-pointer rounded border border-[rgba(215,179,91,0.5)] px-2 py-0.5 text-[11px] hover:bg-[rgba(215,179,91,0.2)]"
                      >
                        {t.switchNewPlaque}
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-[var(--paper-pale)]">
                      {t.nameLabel}
                    </label>
                    <input
                      type="text"
                      maxLength={20}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder={t.namePlaceholder}
                      className="w-full rounded-lg border border-[var(--line)] bg-[var(--ink)] px-3.5 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--gold)]"
                    />
                  </div>

                  <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--line)] bg-[rgba(7,17,29,0.55)] p-3.5">
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                      className="mt-1 h-4 w-4 accent-[var(--gold)]"
                    />
                    <span className="space-y-0.5 text-sm">
                      <span className="block font-medium text-[var(--paper-pale)]">
                        {t.publicLabel}
                      </span>
                      <span className="block text-xs text-[var(--muted)]">{t.publicHint}</span>
                    </span>
                  </label>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
                        <input
                          type="checkbox"
                          checked={showMerge}
                          onChange={(e) => setShowMerge(e.target.checked)}
                          className="h-3.5 w-3.5 accent-[var(--gold)]"
                        />
                        <span>{t.mergeToggle}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowMergeHelp((v) => !v)}
                        aria-label={t.mergeHelpLabel}
                        title={t.mergeHelpLabel}
                        className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-[rgba(215,179,91,0.55)] text-[11px] font-bold leading-none text-[var(--gold-bright)] transition hover:bg-[rgba(215,179,91,0.2)]"
                      >
                        ?
                      </button>
                    </div>
                    {showMergeHelp && (
                      <p className="m-0 rounded-lg border border-[var(--line)] bg-[rgba(7,17,29,0.68)] px-3 py-2 text-xs leading-relaxed text-[var(--paper-pale)]">
                        {t.mergeHelpBody}
                      </p>
                    )}
                    {showMerge && (
                      <input
                        type="text"
                        value={existingToken}
                        onChange={(e) => setExistingToken(e.target.value)}
                        placeholder={t.mergePlaceholder}
                        className="w-full rounded-lg border border-[var(--line)] bg-[var(--ink)] px-3.5 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--gold)]"
                      />
                    )}
                  </div>
                </>
              )}

              {error && (
                <div className="rounded-lg border border-[rgba(173,73,61,0.55)] bg-[rgba(173,73,61,0.16)] px-3.5 py-2.5 text-sm text-[#f7b7af]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full cursor-pointer rounded-lg bg-[var(--gold)] px-4 py-3 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--gold-bright)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy
                  ? t.working
                  : mode === "redeem"
                    ? t.submitRedeem
                    : t.submitRecover}
              </button>
            </form>

            {/* Issued Credential Card */}
            {result && (
              <div className="space-y-4 rounded-2xl border border-[rgba(215,179,91,0.5)] bg-[linear-gradient(145deg,rgba(215,179,91,0.12),rgba(16,35,49,0.92))] p-6 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="m-0 font-[var(--font-title)] text-lg font-semibold text-[var(--gold-bright)]">
                    {t.resultTitle}
                  </h2>
                  <span className="rounded-full border border-[rgba(215,179,91,0.45)] px-3 py-0.5 font-mono text-xs text-[var(--gold-bright)]">
                    NO. {result.holder.id}
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs text-[var(--muted)]">{t.resultHolder}</dt>
                    <dd className="m-0 font-semibold text-[var(--paper-pale)]">
                      {result.holder.name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--muted)]">{t.resultSerial}</dt>
                    <dd className="m-0 font-mono text-[var(--paper-pale)]">{result.holder.id}</dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <dt className="text-xs text-[var(--muted)]">{t.resultBadges}</dt>
                    <dd className="m-0 font-mono text-xs text-[var(--cyan-bright)]">
                      {result.holder.badges.join(", ")}
                    </dd>
                  </div>
                </dl>

                <textarea
                  readOnly
                  rows={3}
                  value={result.token}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full resize-none rounded-lg border border-[var(--line)] bg-[var(--ink)] p-3 font-mono text-xs text-[var(--paper)]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={copyToken}
                    className="cursor-pointer rounded-lg bg-[var(--gold)] px-4 py-2 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--gold-bright)]"
                  >
                    {copied ? t.copiedBtn : t.copyBtn}
                  </button>
                  <a
                    href={honorsPath(language)}
                    className="text-sm text-[var(--cyan-bright)] hover:underline"
                  >
                    {t.wallLink} →
                  </a>
                </div>

                <p className="m-0 text-xs text-[var(--muted)]">{t.nextStep}</p>
                {result.holder.is_public && result.holder.wall_status === "pending" && (
                  <p className="m-0 rounded-lg border border-[rgba(85,185,189,0.35)] bg-[rgba(85,185,189,0.1)] px-3 py-2 text-xs text-[var(--cyan-bright)]">
                    {t.pendingNotice}
                  </p>
                )}
              </div>
            )}

            {/* Quick FAQ */}
            <details className="rounded-xl border border-[#cde0e2] bg-white px-5 py-4 text-[#0f1f2e] shadow-xs">
              <summary className="cursor-pointer text-sm font-semibold text-[#0b1826]">
                {t.faqTitle}
              </summary>
              <dl className="mt-3 mb-0 space-y-3 border-t border-[#e4eff1] pt-3">
                {t.faqItems.map((item) => (
                  <div key={item.q}>
                    <dt className="text-xs font-semibold text-[#173545]">{item.q}</dt>
                    <dd className="mt-0.5 ml-0 text-xs leading-relaxed text-[#3d5460]">
                      {item.a}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>

            <div className="text-center">
              <a
                href={honorsPath(language)}
                className="text-sm font-medium text-[#1b5a63] transition hover:text-[#07111d] hover:underline"
              >
                {t.wallLink} →
              </a>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter language={language} />
    </div>
  );
}
