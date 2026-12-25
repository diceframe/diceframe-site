import { useState } from "react";
import type { SiteLanguage } from "~/config/site";

export function InteractiveDiceSeal({ language }: { language: SiteLanguage }) {
  const en = language === "en";
  const [roll, setRoll] = useState<number>(20);
  const [tick, setTick] = useState<number>(0);

  const handleRoll = () => {
    let next = Math.floor(Math.random() * 20) + 1;
    if (next === roll) next = (next % 20) + 1;
    setRoll(next);
    setTick((n) => n + 1);
  };

  const label =
    roll === 20
      ? "CRITICAL"
      : roll === 1
        ? "FUMBLE"
        : roll >= 15
          ? "PASS"
          : "ROLL";

  return (
    <button
      type="button"
      className="dice-seal lux-dice-seal"
      onClick={handleRoll}
      aria-label={
        en
          ? `Interactive D20 die showing ${roll}. Click to roll.`
          : `可交互 D20 骰子，当前点数 ${roll}，点击重掷`
      }
      title={en ? "Click to roll D20" : "点击重掷 D20"}
    >
      <span key={tick}>{roll}</span>
      <small>{label}</small>
    </button>
  );
}
