import { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";
import type { SiteLanguage } from "~/config/site";

export function CopyDockerCommand({
  label,
  command,
  language,
}: {
  label: string;
  command: string;
  language: SiteLanguage;
}) {
  const [copied, setCopied] = useState(false);
  const en = language === "en";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored gracefully in non-secure/headless environments
    }
  };

  return (
    <div className="quick-command df5-command-bar">
      <div className="df5-command-content">
        <span className="df5-command-label">
          <Terminal size={13} aria-hidden="true" />
          {label}
        </span>
        <code>{command}</code>
      </div>
      <button
        type="button"
        className={copied ? "df5-copy-btn is-copied" : "df5-copy-btn"}
        onClick={handleCopy}
        aria-label={en ? "Copy Docker command" : "复制 Docker 启动命令"}
      >
        {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
        <span>{copied ? (en ? "Copied" : "已复制") : en ? "Copy" : "复制命令"}</span>
      </button>
    </div>
  );
}
