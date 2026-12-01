import { useEffect, useRef, useState } from "react";
import { HONORS_API_BASE, TURNSTILE_SITEKEY } from "../../config/honors";
import type { SiteLanguage } from "../../config/site";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          theme?: "light" | "dark" | "auto";
          language?: string;
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Turnstile script failed")), {
        once: true,
      });
      return;
    }
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error("Turnstile script failed"));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

const COPY = {
  zh: {
    title: "作品投稿与勋章申请",
    subtitle:
      "如果你分享了跑团战报、创作了世界书/模组，或贡献了代码、翻译与插件，可以直接在这里提交链接；通过审核后我们会把兑换码私发给你。",
    openBtn: "展开投稿表单",
    closeBtn: "收起表单",
    badgeLabel: "申请勋章类型",
    badgeOptions: [
      { id: "world_weaver", label: "世界编织者 — 模组 / 世界书 / 设定集创作" },
      { id: "chronicler", label: "吟游诗人 — 跑团战报 / 教程 / 视频与二创" },
      { id: "arcane_forger", label: "工坊匠人 — 代码 / 翻译 / 插件 / 关键 Bug 定位" },
      { id: "bug_hunter", label: "捉虫人 — 有效 Bug 反馈与复现定位" },
      { id: "pioneer", label: "先驱者 — 早期测试反馈与特别活动" },
      { id: "other", label: "其他 — 其它活动或特别贡献（请在说明中注明）" },
    ],
    urlLabel: "作品或贡献链接",
    urlPlaceholder: "https://github.com/... 或 B站 / 小红书 / 帖文链接",
    contactLabel: "接收兑换码的邮箱（仅维护者可见，绝不公开）",
    contactPlaceholder: "例如：you@example.com",
    noteLabel: "简短说明（可选）",
    notePlaceholder: "简单介绍你的作品亮点…",
    privacyNote:
      "隐私说明：你提交的作品链接、联系邮箱与说明会发送至维护者私有 GitHub 审核仓库（diceframe/honors-ops），仅用于审核与私发兑换码，绝不公开展示，也不做任何商业推送。详情见隐私政策。",
    verifyLoading: "正在加载人机安全验证…",
    verifyFailed: "人机验证加载失败，请刷新页面或检查网络后重试。",
    needVerify: "请先完成上方人机安全验证。",
    submit: "提交申请",
    submitting: "正在提交…",
    successTitle: "已收到你的投稿！",
    successDesc:
      "你的申请已进入维护者私有审核队列。审核通过后，我们会通过你留下的联系方式私发专属兑换码，无需重复提交。",
    submitAnother: "继续提交另一份作品",
    errorMap: {
      invalid_contact: "请填写有效的电子邮箱地址。",
      turnstile_failed: "人机验证未通过或已过期，请重新勾选验证后再试。",
      rate_limited: "你今天的提交次数已达上限（24 小时内最多 3 次），请明天再试。",
      duplicate_submission: "该链接近期已提交过，正在等待审核，无需重复提交。",
      global_limit: "今日投稿队列已满，请明天再试。",
      submission_unavailable: "线上投稿通道维护中，请通过 GitHub Issues 或 QQ 群（1060613588）联系我们。",
    } as Record<string, string>,
  },
  en: {
    title: "Submit Work or Apply for a Badge",
    subtitle:
      "Share a link to your adventure module, lorebook, campaign chronicle, guide, code PR, translation, or plugin — once reviewed, we will send your redemption code privately.",
    openBtn: "Open Submission Form",
    closeBtn: "Hide Form",
    badgeLabel: "Badge Category",
    badgeOptions: [
      { id: "world_weaver", label: "World Weaver — Adventure, World or Lorebook" },
      { id: "chronicler", label: "Chronicler — Campaign Chronicle, Guide or Fan Work" },
      { id: "arcane_forger", label: "Arcane Forger — Code, Translation, Plugin or Bug Fix" },
      { id: "bug_hunter", label: "Bug Hunter — Actionable Bug Report & Repro" },
      { id: "pioneer", label: "Pioneer — Early Testing Feedback or Special Event" },
      { id: "other", label: "Other — Other events or special contributions (specify in note)" },
    ],
    urlLabel: "Work or Contribution Link",
    urlPlaceholder: "https://github.com/... or public post / video URL",
    contactLabel: "Email to receive your code (private, maintainers only)",
    contactPlaceholder: "you@example.com",
    noteLabel: "Short Note (optional)",
    notePlaceholder: "Briefly describe your work...",
    privacyNote:
      "Privacy notice: Your submitted work link, contact email, and note are sent to our private maintainer GitHub repository (diceframe/honors-ops) solely for review and delivering your code, and are never published. See our Privacy Policy for details.",
    verifyLoading: "Loading human verification...",
    verifyFailed: "Could not load verification widget. Please refresh and try again.",
    needVerify: "Please complete the human verification check first.",
    submit: "Submit Application",
    submitting: "Submitting...",
    successTitle: "Submission Received!",
    successDesc:
      "Your submission is now in our private review queue. Once approved, we will send your redemption code privately via the contact you provided.",
    submitAnother: "Submit Another Work",
    errorMap: {
      invalid_contact: "Please enter a valid email address.",
      turnstile_failed: "Human verification failed or expired. Please verify again.",
      rate_limited: "Daily submission limit reached (max 3 per 24h). Please try again tomorrow.",
      duplicate_submission: "This link was already submitted recently and is awaiting review.",
      global_limit: "The submission queue is busy today. Please try again tomorrow.",
      submission_unavailable: "Online submissions are temporarily unavailable. Please reach us via GitHub.",
    } as Record<string, string>,
  },
} as const;

export function HonorsSubmitSection({
  language,
  open,
  onToggle,
}: {
  language: SiteLanguage;
  open: boolean;
  onToggle: () => void;
}) {
  const t = COPY[language];

  const [badgeId, setBadgeId] = useState("world_weaver");
  const [workUrl, setWorkUrl] = useState("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [turnstileToken, setTurnstileToken] = useState("");
  const [widgetState, setWidgetState] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || submitted) return;
    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        containerRef.current.innerHTML = "";
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITEKEY,
          action: "honors_submit",
          theme: "light",
          language: language === "zh" ? "zh-CN" : "en",
          callback: (token) => {
            if (!cancelled) {
              setTurnstileToken(token);
              setErrorMsg("");
            }
          },
          "expired-callback": () => {
            if (!cancelled) setTurnstileToken("");
          },
          "error-callback": () => {
            if (!cancelled) setTurnstileToken("");
          },
        });
        setWidgetState("ready");
      })
      .catch(() => {
        if (!cancelled) setWidgetState("error");
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore unmount cleanup errors
        }
        widgetIdRef.current = null;
      }
      setTurnstileToken("");
    };
  }, [open, submitted, language]);

  function resetWidget() {
    setTurnstileToken("");
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset errors
      }
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMsg("");

    if (!turnstileToken) {
      setErrorMsg(t.needVerify);
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`${HONORS_API_BASE}/api/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          badge_id: badgeId,
          work_url: workUrl.trim(),
          contact: contact.trim(),
          note: note.trim(),
          website,
          turnstile_token: turnstileToken,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        const mapped = json.code ? t.errorMap[json.code] : undefined;
        setErrorMsg(mapped || json.error || `HTTP ${res.status}`);
        resetWidget();
        return;
      }
      setSubmitted(true);
      setWorkUrl("");
      setNote("");
      setTurnstileToken("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Network error");
      resetWidget();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="submit"
      className="scroll-mt-24 rounded-2xl border border-[#c3d9dc] bg-white p-6 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl space-y-1">
          <h2 className="m-0 font-[var(--font-title)] text-xl font-semibold text-[#0b1826]">
            {t.title}
          </h2>
          <p className="m-0 text-sm leading-relaxed text-[#3d5460]">{t.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onToggle}
          className="shrink-0 cursor-pointer rounded-lg border border-[#0f2438] bg-[#0f2438] px-4 py-2 text-sm font-medium text-[#f7de9c] transition hover:bg-[#17344f]"
        >
          {open ? t.closeBtn : t.openBtn}
        </button>
      </div>

      {open && (
        <div className="mt-6 border-t border-[#e1eef0] pt-6">
          {submitted ? (
            <div className="space-y-3 rounded-xl border border-[#9fd4b9] bg-[#eefaf3] p-5 text-[#134e31]">
              <h3 className="m-0 text-base font-semibold">{t.successTitle}</h3>
              <p className="m-0 text-sm leading-relaxed">{t.successDesc}</p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="cursor-pointer rounded-lg border border-[#72b895] bg-white px-3.5 py-1.5 text-xs font-medium text-[#134e31] hover:bg-[#f4fbf7]"
              >
                {t.submitAnother}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Hidden honeypot field */}
              <div className="hidden" aria-hidden="true">
                <label>
                  Website
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-[#1c3442]">{t.badgeLabel}</span>
                  <select
                    value={badgeId}
                    onChange={(e) => setBadgeId(e.target.value)}
                    className="w-full rounded-lg border border-[#bdd1d4] bg-[#fbfefe] px-3 py-2 text-sm text-[#0f1f2e] outline-none focus:border-[#8e7134]"
                  >
                    {t.badgeOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-[#1c3442]">{t.urlLabel}</span>
                  <input
                    type="url"
                    required
                    maxLength={300}
                    value={workUrl}
                    onChange={(e) => setWorkUrl(e.target.value)}
                    placeholder={t.urlPlaceholder}
                    className="w-full rounded-lg border border-[#bdd1d4] bg-[#fbfefe] px-3 py-2 text-sm text-[#0f1f2e] placeholder-[#718a96] outline-none focus:border-[#8e7134]"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#1c3442]">{t.contactLabel}</span>
                <input
                  type="email"
                  required
                  maxLength={120}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder={t.contactPlaceholder}
                  className="w-full rounded-lg border border-[#bdd1d4] bg-[#fbfefe] px-3 py-2 text-sm text-[#0f1f2e] placeholder-[#718a96] outline-none focus:border-[#8e7134]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#1c3442]">{t.noteLabel}</span>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t.notePlaceholder}
                  className="w-full resize-y rounded-lg border border-[#bdd1d4] bg-[#fbfefe] px-3 py-2 text-sm text-[#0f1f2e] placeholder-[#718a96] outline-none focus:border-[#8e7134]"
                />
              </label>

              <div className="space-y-2 pt-1">
                <div ref={containerRef} className="min-h-[65px]" />
                {widgetState === "loading" && (
                  <p className="m-0 text-xs text-[#546d79]">{t.verifyLoading}</p>
                )}
                {widgetState === "error" && (
                  <p className="m-0 text-xs text-[#a62626]">{t.verifyFailed}</p>
                )}
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-[#e3a3a3] bg-[#fdf2f2] px-3.5 py-2.5 text-xs text-[#9b1c1c]">
                  {errorMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="m-0 text-xs text-[#516975]">{t.privacyNote}</p>
                <button
                  type="submit"
                  disabled={busy || !turnstileToken}
                  className="cursor-pointer rounded-lg border border-[#a87c24] bg-[#0f2438] px-5 py-2 text-sm font-semibold text-[#f7de9c] transition hover:bg-[#183550] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? t.submitting : t.submit}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
