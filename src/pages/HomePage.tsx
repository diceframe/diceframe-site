import { useEffect, useState, useSyncExternalStore } from "react";
import {
  breadcrumbJsonLd,
  faqJsonLd,
  organizationJsonLd,
  personAuthorJsonLd,
  softwareJsonLd,
  websiteJsonLd,
} from "~/config/seo";
import {
  DOWNLOAD_ANDROID_PATH,
  DOWNLOAD_WINDOWS_PATH,
  GITHUB_ANDROID_RELEASES_URL,
  GITHUB_CONTENT_REPO_URL,
  GITHUB_MOBILE_RELEASES_URL,
  GITHUB_RELEASES_URL,
  docsPath,
  homePath,
} from "~/config/site";
import type { HomeContent } from "~/content/home";
import { InlineText } from "~/components/InlineText";
import { LanguageSuggestion } from "~/components/LanguageSuggestion";
import { SiteFooter, SiteHeader } from "~/components/SiteChrome";
import { CopyDockerCommand } from "~/components/home/CopyDockerCommand";
import {
  AndroidLogo,
  ArrowRight,
  ArrowUpRight,
  Check,
  DockerLogo,
  Pause,
  Play,
  WindowsLogo,
} from "~/components/home/Icons";
import { InteractiveDiceSeal } from "~/components/home/InteractiveDiceCard";
import { TrailerModal } from "~/components/home/TrailerModal";
import { WorldGallery } from "~/components/home/WorldGallery";

const HERO_SCENES = [
  { id: "harbor", bg: "/scenes/star-harbor.webp", zh: "星海港湾", en: "Star Harbor" },
  { id: "dragon", bg: "/scenes/fantasy.webp", zh: "巨龙尖塔", en: "Dragon Spire" },
  { id: "cyber", bg: "/scenes/cyberpunk.webp", zh: "霓虹夜城", en: "Neon Alley" },
  { id: "wuxia", bg: "/scenes/wuxia.webp", zh: "云巅楼阁", en: "Cloud Pavilion" },
] as const;

const HERO_SCENE_INTERVAL_MS = 7000;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function prefersReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function serverPrefersReducedMotion() {
  return false;
}

const V5_UPGRADES = {
  zh: [
    { num: "01", title: "全新 V3 界面", desc: "日夜双主题、六套跨题材皮肤、五语原生与界面免重启热更新。" },
    { num: "02", title: "D&D 2024 战术棋盘", desc: "战争迷雾、光照视线、墙体遮挡、法术范围预览与 181 种核心怪物。" },
    { num: "03", title: "创作工坊 & 车卡工作台", desc: "可视化场景画布、AI 共创先审后改、链式升级与七项通用人设。" },
    { num: "04", title: "PDF 模组一键导入", desc: "df-import 自动拆解剧本、校验烟测并生成零剧透可玩内容包。" },
  ],
  en: [
    { num: "01", title: "Rebuilt V3 Interface", desc: "Light & dark modes, 6 genre skins, 5 languages, and hot-swap UI updates." },
    { num: "02", title: "D&D 2024 Tactical Board", desc: "Fog of war, lighting, wall occlusion, spell previews, and 181 SRD monsters." },
    { num: "03", title: "Creator Studio & Workbench", desc: "Visual scene flow canvas, plan-first AI co-creator, and chained leveling." },
    { num: "04", title: "One-Click PDF Import", desc: "df-import extracts, smoke-tests, and packs PDF adventures with zero spoilers." },
  ],
} as const;

export function HomePage({ content }: { content: HomeContent }) {
  const { language } = content;
  const en = language === "en";
  const [heroSceneIdx, setHeroSceneIdx] = useState(0);
  const [rotateScenes, setRotateScenes] = useState<boolean | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    prefersReducedMotion,
    serverPrefersReducedMotion,
  );
  const autoplay = rotateScenes ?? !reducedMotion;
  const playbackLabel = autoplay ? content.heroScenes.pause : content.heroScenes.play;

  const activeScene = HERO_SCENES[heroSceneIdx];
  const upgrades = V5_UPGRADES[language];

  useEffect(() => {
    if (!autoplay || trailerOpen) return;

    const nextScene = (heroSceneIdx + 1) % HERO_SCENES.length;
    let timer: number | undefined;

    function scheduleNextScene() {
      window.clearTimeout(timer);
      if (document.hidden) return;

      const nextImage = new Image();
      nextImage.src = HERO_SCENES[nextScene].bg;
      timer = window.setTimeout(() => setHeroSceneIdx(nextScene), HERO_SCENE_INTERVAL_MS);
    }

    scheduleNextScene();
    document.addEventListener("visibilitychange", scheduleNextScene);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", scheduleNextScene);
    };
  }, [autoplay, heroSceneIdx, trailerOpen]);

  return (
    // Header and footer sit outside <main> so readers and extractors see the
    // page's own content (hero definition first), not navigation, as main.
    <>
      <LanguageSuggestion currentLanguage={language} />
      <SiteHeader language={language} />
      <main>
        {/* 1. Full-Bleed 100vh Cinema Hero (Alchemy RPG / AAA Game Aesthetic) */}
        <section className="hero" id="overview">
          <div
            className="cine-hero-art"
            style={{ backgroundImage: `url('${activeScene.bg}')` }}
            aria-hidden="true"
          />
          <div className="cine-hero-vignette" aria-hidden="true" />

          <div className="page-shell cine-hero-layout">
            <div className="hero-copy cine-hero-copy">
              <h1 className={en ? "english-hero-title" : undefined}>
                {content.heroTitleLines.map((line, lineIndex) => (
                  <span key={lineIndex}>
                    {line.map((segment, segmentIndex) =>
                      segment.accent ? (
                        <em key={segmentIndex}>{segment.text}</em>
                      ) : (
                        <span key={segmentIndex}>{segment.text}</span>
                      ),
                    )}
                  </span>
                ))}
              </h1>
              <p className="hero-lead">{content.heroLead}</p>

              <div className="hero-actions">
                <a className="button button-primary" href="#download">
                  {content.primaryCta}
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
                <button
                  type="button"
                  className="button button-trailer"
                  onClick={() => setTrailerOpen(true)}
                >
                  <Play size={15} fill="currentColor" aria-hidden="true" />
                  {en ? "Watch 5.0 Trailer" : "观看 5.0 宣传片"}
                </button>
                <a
                  className="cine-inline-link"
                  href={docsPath(language, content.secondaryCtaDocId)}
                >
                  {content.secondaryCta}
                  <ArrowRight size={14} aria-hidden="true" />
                </a>
              </div>

              <div className="hero-trust" aria-label={content.trustLabel}>
                <span>{content.trust}</span>
              </div>
            </div>

            {/* Bottom-Right Cinema Trailer Preview Card + Scene Switcher Dots */}
            <div className="cine-hero-aside">
              <button
                type="button"
                className="cine-trailer-card"
                onClick={() => setTrailerOpen(true)}
                aria-label={
                  en
                    ? "Play DiceFrame 5.0 launch video"
                    : "播放 DiceFrame 5.0 宣传视频"
                }
              >
                <span
                  className="cine-trailer-poster"
                  style={{ backgroundImage: `url('${activeScene.bg}')` }}
                  aria-hidden="true"
                />
                <span className="cine-trailer-play" aria-hidden="true">
                  <Play size={20} fill="currentColor" />
                </span>
                <span className="cine-trailer-meta">
                  <em>5.0 PREVIEW · 01:22</em>
                  <strong>
                    {en ? "DiceFrame 5.0 Launch Video" : "DiceFrame 5.0 宣传视频"}
                  </strong>
                </span>
              </button>

              <div
                className="cine-scene-dots"
                role="group"
                aria-label={content.heroScenes.label}
              >
                {HERO_SCENES.map((scene, idx) => (
                  <button
                    key={scene.id}
                    type="button"
                    className={idx === heroSceneIdx ? "cine-dot is-active" : "cine-dot"}
                    onClick={() => {
                      setHeroSceneIdx(idx);
                      setRotateScenes(false);
                    }}
                    aria-pressed={idx === heroSceneIdx}
                    title={en ? scene.en : scene.zh}
                  >
                    <span>{en ? scene.en : scene.zh}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="cine-dot cine-scene-playback"
                  onClick={() => setRotateScenes(!autoplay)}
                  aria-label={playbackLabel}
                  title={playbackLabel}
                >
                  {autoplay ? <Pause size={15} /> : <Play size={15} fill="currentColor" />}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Atmospheric 5.0 Product Showcase Stage */}
        <section className="section cine-product-section" id="v5-highlights">
          <div className="cine-product-bg" aria-hidden="true" />
          <div className="page-shell cine-product-inner">
            <div className="cine-center-head">
              <p className="section-kicker">
                {en ? "DICEFRAME 5.0 · THE NEW TABLE" : "DICEFRAME 5.0 · 全新界面"}
              </p>
              <h2>
                {en
                  ? "An interface built to disappear into the story."
                  : "让工具隐于幕后，让故事成为主角。"}
              </h2>
              <p>
                {en
                  ? "Every screen in 5.0—Play, Character Dossier, Tactical Board, and Creator Studio—is unified around calm lighting, translucent depth, and zero clutter."
                  : "全新重塑的 5.0 界面将叙事对话、完整人物志、战术棋盘与创作工坊融为一体，推开浏览器即可入戏。"}
              </p>
            </div>

            <div
              className="hero-stage cine-app-stage"
              aria-label={en ? "Preview of the DiceFrame WebUI" : "DiceFrame WebUI 产品预览"}
            >
              <div className="cine-app-frame">
                <div className="app-frame-top">
                  <div className="window-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </div>
                  <span>{content.stageFrameTitle}</span>
                  <span className="system-live">
                    <i />
                    v5.0.6 LIVE
                  </span>
                </div>
                <img
                  className="app-screenshot"
                  src="/diceframe-app.webp?v=4"
                  alt={content.screenshotAlt}
                  width={1600}
                  height={1000}
                  decoding="async"
                  fetchPriority="high"
                />
              </div>
            </div>

            <div className="cine-upgrade-strip">
              {upgrades.map((u) => (
                <div className="cine-upgrade-item" key={u.num}>
                  <span>{u.num}</span>
                  <h3>{u.title}</h3>
                  <p>{u.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Full-Bleed Interactive Multi-Genre World Stage */}
        <WorldGallery language={language} />

        {/* 4. Core Architecture + Facts + AGPL */}
        <section className="section section-features" id="features">
          <div className="page-shell">
            <div className="section-heading split-heading">
              <div>
                <p className="section-kicker">{content.features.kicker}</p>
                <h2>{content.features.heading}</h2>
              </div>
              <p>{content.features.lead}</p>
            </div>

            <div className="feature-grid cine-feature-grid">
              {content.featureCards.map((feature) => (
                <article className="feature-card" key={feature.index}>
                  <span className="feature-index">{feature.index}</span>
                  <h3>{feature.title}</h3>
                  <p>
                    <InlineText text={feature.copy} />
                  </p>
                </article>
              ))}
            </div>

            <div className="fact-strip">
              <dl aria-label={content.facts.label}>
                {content.facts.items.map((fact) => (
                  <div className="fact-item" key={fact.label}>
                    <dt>{fact.label}</dt>
                    <dd>
                      <strong>{fact.value}</strong>
                      <span>{fact.detail}</span>
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="fact-source">
                <InlineText text={content.facts.source} />
              </p>
            </div>

            <figure className="license-quote">
              <blockquote cite={content.licenseQuote.href} lang="en">
                <p>“{content.licenseQuote.quote}”</p>
              </blockquote>
              {content.licenseQuote.translation && (
                <p className="license-quote-translation">
                  {en ? "Translation: " : "译文："}
                  {content.licenseQuote.translation}
                </p>
              )}
              <figcaption>
                —{" "}
                <cite>
                  <a href={content.licenseQuote.href} target="_blank" rel="noopener noreferrer">
                    {content.licenseQuote.author}, {content.licenseQuote.work}
                  </a>
                </cite>
              </figcaption>
              <p className="license-quote-context">{content.licenseQuote.context}</p>
            </figure>
          </div>
        </section>

        {/* 5. Narrative & State Reliability */}
        <section className="section narrative-section" id="gameplay">
          <div className="page-shell narrative-grid">
            <div className="narrative-visual">
              <div className="story-card">
                <div className="story-meta">
                  <span>{content.narrative.story.meta[0]}</span>
                  <span>{content.narrative.story.meta[1]}</span>
                </div>
                <p>{content.narrative.story.text}</p>
                <div className="story-state">
                  <span>{content.narrative.story.stateLabels[0]}</span>
                  <strong>{content.narrative.story.stateValues[0]}</strong>
                  <span>{content.narrative.story.stateLabels[1]}</span>
                  <strong>{content.narrative.story.stateValues[1]}</strong>
                </div>
              </div>
              <InteractiveDiceSeal language={language} />
            </div>
            <div className="narrative-copy">
              <p className="section-kicker">{content.narrative.kicker}</p>
              <h2>
                {content.narrative.headingA}
                <br />
                {content.narrative.headingB}
              </h2>
              <p>{content.narrative.body}</p>
              <ul className="check-list">
                {content.narrative.checklist.map((item) => (
                  <li key={item}>
                    <Check size={15} aria-hidden="true" className="cine-check-icon" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <a className="text-link" href={docsPath(language, content.narrative.linkDocId)}>
                {content.narrative.linkLabel} <ArrowRight size={14} aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>

        {/* 6. Four Steps + One-Line Docker */}
        <section className="section steps-section" id="start">
          <div className="page-shell">
            <div className="section-heading split-heading">
              <div>
                <p className="section-kicker">{content.steps.kicker}</p>
                <h2>{content.steps.heading}</h2>
              </div>
              <p>{content.steps.lead}</p>
            </div>
            <div className="steps-grid">
              {content.steps.items.map((step, index) => (
                <article className="step-card" key={step.title}>
                  <span className="step-number">0{index + 1}</span>
                  <h3>{step.title}</h3>
                  <p>{step.copy}</p>
                </article>
              ))}
            </div>
            <CopyDockerCommand
              label={content.steps.dockerLabel}
              command={content.steps.dockerCommand}
              language={language}
            />
          </div>
        </section>

        {/* 7. Live Documentation */}
        <section className="section docs-section" id="docs">
          <div className="page-shell docs-callout">
            <div>
              <p className="section-kicker">{content.docs.kicker}</p>
              <h2>{content.docs.heading}</h2>
              <p>{content.docs.body}</p>
              <div className="docs-actions">
                <a className="button button-primary" href={docsPath(language, "guide")}>
                  {content.docs.primaryLabel}
                  <ArrowRight size={15} aria-hidden="true" />
                </a>
                <a
                  className="text-link"
                  href={`${GITHUB_CONTENT_REPO_URL}/tree/main/docs`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {content.docs.githubLabel} <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              </div>
            </div>
            <div className="repo-card" aria-label={content.docs.repoCaption}>
              <div className="repo-card-head">
                <img
                  src="/diceframe-logo.svg"
                  alt="DiceFrame"
                  aria-hidden="true"
                  width={44}
                  height={44}
                  loading="lazy"
                  decoding="async"
                />
                <div>
                  <span>github.com</span>
                  <strong>diceframe / diceframe-content</strong>
                </div>
              </div>
              <div className="repo-tree">
                <span>main</span>
                <ul>
                  {content.docs.repoFiles.map((file) => (
                    <li key={file}>
                      <i /> {file}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="repo-sync">
                <span>
                  <i /> CONTINUOUSLY UPDATED
                </span>
                <span>{content.docs.updated}</span>
              </div>
            </div>
          </div>
        </section>

        {/* 8. Answer-First Editorial FAQ */}
        <section className="section faq-section" id="faq">
          <div className="page-shell">
            <div className="section-heading split-heading">
              <div>
                <p className="section-kicker">{content.faq.kicker}</p>
                <h2>{content.faq.heading}</h2>
              </div>
              <p>{content.faq.lead}</p>
            </div>
            <div className="faq-list">
              {content.faq.items.map((item) => (
                <article className="faq-item" key={item.question}>
                  <h3>{item.question}</h3>
                  <p>
                    <InlineText text={item.answer} />
                  </p>
                  {item.answerPoints && item.answerPoints.length > 0 && (
                    <ul className="faq-points">
                      {item.answerPoints.map((point) => (
                        <li key={point}>
                          <InlineText text={point} />
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 9. Full-Bleed Cinema Finale CTA (Mist Gate Key Art) */}
        <section className="final-cta cine-final-cta" id="download">
          <div className="cine-final-bg" aria-hidden="true" />
          <div className="cine-final-scrim" aria-hidden="true" />
          <div className="page-shell final-cta-inner">
            <img
              className="cta-logo"
              src="/diceframe-logo.svg"
              alt="DiceFrame"
              aria-hidden="true"
              width={84}
              height={84}
              loading="lazy"
              decoding="async"
            />
            <p className="section-kicker">{content.finalCta.kicker}</p>
            <h2>{content.finalCta.heading}</h2>
            <p>{content.finalCta.body}</p>
            <div className="hero-actions">
              <a
                className="button button-primary"
                href={DOWNLOAD_WINDOWS_PATH}
              >
                <WindowsLogo size={16} className="platform-icon" />
                <span>{content.finalCta.downloadLabel}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </a>
              <a
                className="button button-android"
                href={DOWNLOAD_ANDROID_PATH}
              >
                <AndroidLogo size={18} className="platform-icon platform-icon-android" />
                <span>{content.finalCta.androidLabel}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </a>
              <a className="button button-docker" href={docsPath(language, "docker")}>
                <DockerLogo size={18} className="platform-icon platform-icon-docker" />
                <span>{content.finalCta.dockerLabel}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </a>
            </div>
            <div className="cta-release-links">
              <a
                className="cta-release-link"
                href={GITHUB_RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                {content.finalCta.githubCoreLabel}
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
              <span className="cta-release-sep" aria-hidden="true">·</span>
              <a
                className="cta-release-link"
                href={GITHUB_ANDROID_RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                {content.finalCta.githubAndroidLabel}
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
              <span className="cta-release-sep" aria-hidden="true">·</span>
              <a
                className="cta-release-link"
                href={GITHUB_MOBILE_RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                {content.finalCta.githubMobileLabel}
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter language={language} />

      <TrailerModal
        open={trailerOpen}
        language={language}
        onClose={() => setTrailerOpen(false)}
      />
    </>
  );
}

/** JSON-LD blocks injected into the homepage head. */
export function homeJsonLd(content: HomeContent): object[] {
  return [
    websiteJsonLd(content.language),
    breadcrumbJsonLd([{ name: "DiceFrame", path: homePath(content.language) }]),
    organizationJsonLd(),
    personAuthorJsonLd(),
    softwareJsonLd(content.language),
    faqJsonLd(content.faq.items),
  ];
}
