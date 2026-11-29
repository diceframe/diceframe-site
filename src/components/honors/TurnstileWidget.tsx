import { useEffect, useRef } from "react";
import { TURNSTILE_SITEKEY } from "~/config/honors";
import type { SiteLanguage } from "~/config/site";

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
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
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => {
      turnstileScriptPromise = null;
      reject(new Error("Turnstile script failed"));
    }, { once: true });
    document.head.appendChild(script);
  });
  return turnstileScriptPromise;
}

/**
 * Managed Turnstile widget shared by the submit and redeem flows.
 *
 * Calls ``onToken`` with a fresh token once verification completes, and with an
 * empty string on expiry/error so callers fail closed. ``resetSignal`` bumps a
 * counter to force a new token (tokens are single-use: reset after every submit).
 */
export function TurnstileWidget({
  language,
  action = "honors_submit",
  onToken,
  resetSignal = 0,
}: {
  language: SiteLanguage;
  action?: string;
  onToken: (token: string) => void;
  resetSignal?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let cancelled = false;
    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        containerRef.current.innerHTML = "";
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITEKEY,
          action,
          theme: "light",
          language: language === "zh" ? "zh-CN" : "en",
          callback: (token: string) => {
            if (!cancelled) onTokenRef.current(token);
          },
          "expired-callback": () => {
            if (!cancelled) onTokenRef.current("");
          },
          "error-callback": () => {
            if (!cancelled) onTokenRef.current("");
          },
        });
      })
      .catch(() => {
        if (!cancelled) onTokenRef.current("");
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
    };
  }, [action, language]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset errors
      }
    }
  }, [resetSignal]);

  return <div ref={containerRef} />;
}