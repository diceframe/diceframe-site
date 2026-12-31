import { useEffect, useRef } from "react";
import type { SiteLanguage } from "~/config/site";
import { X } from "./Icons";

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
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    const prevFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      prevFocus?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="cine-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={en ? "DiceFrame 5.1 Official Launch Trailer" : "DiceFrame 5.1 官方发布宣传片"}
      onClick={onClose}
    >
      <div className="cine-modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cine-modal-bar">
          <span>
            {en
              ? "DICEFRAME 5.1 · LAUNCH VIDEO"
              : "DICEFRAME 5.1 · 宣传视频"}
          </span>
          <button
            ref={closeBtnRef}
            type="button"
            className="cine-modal-close"
            onClick={onClose}
            aria-label={en ? "Close trailer" : "关闭视频"}
          >
            <X size={18} />
          </button>
        </div>
        <div className="cine-modal-video-wrap">
          <video
            src={en ? "/media/diceframe-5.1-promo-en.mp4" : "/media/diceframe-5.1-promo-zh.mp4"}
            controls
            autoPlay
            playsInline
            preload="metadata"
            poster="/scenes/star-harbor.webp"
            aria-label={
              en ? "DiceFrame 5.1 official launch trailer video" : "DiceFrame 5.1 官方发布宣传片视频"
            }
          />
        </div>
      </div>
    </div>
  );
}
