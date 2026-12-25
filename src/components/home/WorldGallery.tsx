import { useState } from "react";
import type { SiteLanguage } from "~/config/site";

interface WorldStageItem {
  id: string;
  index: string;
  bg: string;
  system: string;
  title: Record<SiteLanguage, string>;
  tagline: Record<SiteLanguage, string>;
  details: Record<SiteLanguage, string[]>;
}

const WORLDS: readonly WorldStageItem[] = [
  {
    id: "fantasy",
    index: "01",
    bg: "/scenes/fantasy.webp",
    system: "D&D 2024 · HIGH FANTASY",
    title: { zh: "剑与魔法的史诗战役", en: "High Fantasy Campaigns" },
    tagline: {
      zh: "完整实装战争迷雾、光照视线、墙体遮挡与法术范围预览。181 种核心 SRD 怪物与百余件魔法物品自动结算。",
      en: "Tactical grid combat with Fog of War, dynamic lighting, wall occlusion, spell previews, 181 SRD monsters, and automated magic items.",
    },
    details: {
      zh: ["D&D 2024 战棋迷雾", "怪物自动施法", "1→20 级链式车卡"],
      en: ["D&D 2024 Fog of War", "Monster Spellcasting", "Chained Leveling"],
    },
  },
  {
    id: "coc",
    index: "02",
    bg: "/scenes/coc.webp",
    system: "CALL OF CTHULHU · MYSTERY",
    title: { zh: "孤灯迷雾与不可名状", en: "Investigative Horror" },
    tagline: {
      zh: "理智 SAN、幸运与推撞检定按规则严密追踪。长团摘要与语义记忆召回，让每一条微小线索始终回响。",
      en: "Sanity, Luck, and pushed rolls tracked faithfully alongside long-campaign summaries and semantic memory recall.",
    },
    details: {
      zh: ["理智与幸运追踪", "完整人物志", "长团线索记忆"],
      en: ["SAN & Luck Tracking", "Full Dossier", "Campaign Memory"],
    },
  },
  {
    id: "cyber",
    index: "03",
    bg: "/scenes/cyberpunk.webp",
    system: "CYBERPUNK · SCI-FI HUD",
    title: { zh: "雨夜霓虹与赛博义体", en: "Neon Cyberpunk Worlds" },
    tagline: {
      zh: "义体占用、人性值与自定义资源原生本地化。搭配六套跨题材主题皮肤，一键切换赛博全息视觉氛围。",
      en: "Native Cyberware Load and Humanity resource tracking paired with multi-genre themes for an instant sci-fi atmosphere.",
    },
    details: {
      zh: ["义体占用 & 人性", "霓虹赛博皮肤", "自定义资源槽"],
      en: ["Cyberware & Humanity", "Neon Cyber Theme", "Custom Resources"],
    },
  },
  {
    id: "wuxia",
    index: "04",
    bg: "/scenes/wuxia.webp",
    system: "WUXIA · DIY RULESETS",
    title: { zh: "云巅江湖与原创规则", en: "Wuxia & Custom Systems" },
    tagline: {
      zh: "内力真气、门派恩怨，或用全新创作工坊与可视化场景画布亲手编织你的原创世界，支持 PDF 模组一键导入。",
      en: "Craft martial-arts realms or original rulesets in Creator Studio with a visual scene flow canvas and PDF module import.",
    },
    details: {
      zh: ["创作工坊画布", "AI 共创先审后改", "PDF 一键导模"],
      en: ["Creator Studio Canvas", "Plan-First AI", "PDF Import"],
    },
  },
];

export function WorldGallery({ language }: { language: SiteLanguage }) {
  const en = language === "en";
  const [activeIdx, setActiveIdx] = useState(0);
  const current = WORLDS[activeIdx];

  return (
    <section className="cine-worlds-section" id="worlds">
      {/* Full-bleed atmospheric stage backdrop */}
      <div
        className="cine-worlds-bg"
        style={{ backgroundImage: `url('${current.bg}')` }}
        aria-hidden="true"
      />
      <div className="cine-worlds-scrim" aria-hidden="true" />

      <div className="page-shell cine-worlds-inner">
        <div className="cine-worlds-top">
          <p className="section-kicker">
            {en ? "INFINITE GENRES · ONE ENGINE" : "万千题材 · 一座剧场"}
          </p>
          <h2>
            {en
              ? "Step into any world you imagine."
              : "推开任意一扇门，踏入你的世界。"}
          </h2>
        </div>

        {/* Active World Hero Caption */}
        <div className="cine-world-focus">
          <span className="cine-world-sys">{current.system}</span>
          <h3>{current.title[language]}</h3>
          <p>{current.tagline[language]}</p>
          <div className="cine-world-tags">
            {current.details[language].map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        </div>

        {/* Cinematic Chapter Selector Dock */}
        <div
          className="cine-world-dock"
          role="tablist"
          aria-label={en ? "Select a tabletop world genre" : "切换跑团题材世界"}
        >
          {WORLDS.map((w, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={w.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={active ? "cine-world-tab is-active" : "cine-world-tab"}
                onClick={() => setActiveIdx(idx)}
              >
                <span
                  className="cine-world-thumb"
                  style={{ backgroundImage: `url('${w.bg}')` }}
                  aria-hidden="true"
                />
                <span className="cine-world-tab-text">
                  <em>{w.index}</em>
                  <strong>{w.title[language]}</strong>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
