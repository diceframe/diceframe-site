import { useState, type FormEvent } from "react";
import { SiteFooter, SiteHeader } from "~/components/SiteChrome";
import { HONORS_API_BASE, honorsPath, redeemPath } from "~/config/honors";
import type { SiteLanguage } from "~/config/site";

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
    eyebrow: "DICEFRAME · 荣誉凭证兑换",
    heading: "兑换纪念勋章",
    lead: "输入活动奖品或社区共建获得的一次性兑换码，定制专属署名并生成可在 DiceFrame 客户端离线点亮的纪念凭证。",
    tabRedeem: "首次兑换 / 合并新勋章",
    tabRecover: "换设备找回凭证",
    codeLabel: "一次性兑换码",
    codePlaceholder: "例如：DF-K7M2-9X4P-Q8V3",
    nameLabel: "刻在勋章与铭牌上的署名",
    namePlaceholder: "输入你希望展示的冒险者昵称（1~20 字，禁链接与联系方式）",
    publicLabel: "申请将我的署名与上墙荣誉展示在社区荣誉墙",
    publicHint: "离线凭证会立即发放；公开署名将在组织者审核通过后展示于社区荣誉墙。",
    pendingNotice: "你的公开署名已提交审核，审核通过后将自动展示于社区荣誉墙；当前离线凭证可立即在客户端点亮。",
    mergeToggle: "我已有旧凭证，想把新勋章合并到同一张铭牌",
    mergePlaceholder: "可选：粘贴已有的 DFB1.xxx 凭证码",
    submitRedeem: "核销并生成离线凭证",
    submitRecover: "找回我的离线凭证",
    working: "正在核验与签发…",
    resultTitle: "专属纪念凭证已签发",
    resultHolder: "授予署名",
    resultSerial: "专属编号",
    resultBadges: "包含勋章",
    copyBtn: "一键复制凭证码",
    copiedBtn: "已复制到剪贴板",
    nextStep:
      "打开 DiceFrame 客户端 → 管理 → 设置 → 荣誉殿堂，粘贴上方 DFB1 凭证码即可纯本地验签点亮并 3D 鉴赏。",
    wallLink: "查看社区荣誉墙",
    errCodeRequired: "请先输入兑换码。",
    errNameRequired: "请填写想刻在勋章上的署名。",
    errNetwork: "无法连接到荣誉签发服务，请稍后重试。",
  },
  en: {
    eyebrow: "DICEFRAME · HONOR REDEMPTION",
    heading: "Redeem Commemorative Badges",
    lead: "Exchange your event award or contributor redemption code for a signed offline DFB1 credential you can unlock inside DiceFrame.",
    tabRedeem: "Redeem / Merge Badges",
    tabRecover: "Recover Credential",
    codeLabel: "One-time redemption code",
    codePlaceholder: "e.g. DF-K7M2-9X4P-Q8V3",
    nameLabel: "Engraved display name",
    namePlaceholder: "Name to engrave on your plaque (1–20 chars, no URLs or contacts)",
    publicLabel: "Submit my name and eligible honors to the community wall",
    publicHint: "Your offline credential is issued immediately; public wall listings appear after organizer review.",
    pendingNotice: "Your public wall entry is pending organizer review. You can unlock your offline credential right away.",
    mergeToggle: "Merge into my existing honor plaque",
    mergePlaceholder: "Optional: paste your existing DFB1.xxx credential",
    submitRedeem: "Redeem & Issue Credential",
    submitRecover: "Recover Offline Credential",
    working: "Verifying and signing...",
    resultTitle: "Commemorative Credential Issued",
    resultHolder: "Awarded to",
    resultSerial: "Serial No.",
    resultBadges: "Unlocked badges",
    copyBtn: "Copy Credential",
    copiedBtn: "Copied to Clipboard",
    nextStep:
      "Open DiceFrame → Manage → Settings → Honors, paste the DFB1 credential above to verify offline and inspect your 3D ornaments.",
    wallLink: "Browse Community Honors Wall",
    errCodeRequired: "Please enter your redemption code.",
    errNameRequired: "Please enter a display name.",
    errNetwork: "Unable to reach the honors issuer service. Please try again shortly.",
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
  const [existingToken, setExistingToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RedeemResult | null>(null);
  const [copied, setCopied] = useState(false);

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
        error?: string;
        token?: string;
        holder?: RedeemResult["holder"];
      };
      if (!res.ok || !data.ok || !data.token || !data.holder) {
        setError(data.error || t.errNetwork);
        return;
      }
      setResult({ token: data.token, holder: data.holder });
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
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
                      <input
                        type="checkbox"
                        checked={showMerge}
                        onChange={(e) => setShowMerge(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--gold)]"
                      />
                      <span>{t.mergeToggle}</span>
                    </label>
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

            <div className="text-center">
              <a
                href={honorsPath(language)}
                className="text-sm text-[var(--muted)] transition hover:text-[var(--gold-bright)]"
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
