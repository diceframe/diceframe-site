import { useEffect } from "react";
import { X } from "lucide-react";
import type { SiteLanguage } from "~/config/site";

export function TrailerModal({
  open,
  language,
  onClose,
}: {
  open: boolean;
  language: SiteLanguage;
  onClose: () => void;
}) {
  const en = language === "en";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="cine-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={en ? "DiceFrame 5.0 Official Launch Trailer" : "DiceFrame 5.0 官方发布宣传片"}
      onClick={onClose}
    >
      <div className="cine-modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cine-modal-bar">
          <span>
            {en
              ? "DICEFRAME 5.0 · OFFICIAL LAUNCH TRAILER"
              : "DICEFRAME 5.0 · 官方发布宣传片"}
          </span>
          <button
            type="button"
            className="cine-modal-close"
            onClick={onClose}
            aria-label={en ? "Close trailer" : "关闭视频"}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="cine-modal-video-wrap">
          <video
            src="/media/diceframe-5.0-promo.mp4"
            controls
            autoPlay
            playsInline
            poster="/scenes/star-harbor.webp"
          />
        </div>
      </div>
    </div>
  );
}
