import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { SiteFooter, SiteHeader } from "~/components/SiteChrome";
import {
  HONORS_API_BASE,
  badgeLabel,
  honorsPath,
  isStarCampaign,
  redeemPath,
  resolveCampaignBadgeIds,
  type PublicCampaign,
  type SiteBadgeDefinition,
} from "~/config/honors";
import { GITHUB_REPO_URL, type SiteLanguage } from "~/config/site";
import {
  clearPendingRedeem,
  dismissCampaign,
  fingerprintRedeemCode,
  isCampaignClaimed,
  pruneClaimedCampaignCodes,
  readCampaignClaimState,
  readOrCreateSelfClaimSecret,
  readPendingRedeem,
  readSavedPlaque,
  rememberClaimedCampaignCode,
  rememberStarUnlocked,
  writePendingRedeem,
  writeSavedPlaque,
  writeSelfClaimSecret,
  type SavedPlaque,
} from "~/honors/campaignState";
import { displayedPrivacy, privacySubmission } from "~/honors/privacy";
import { TurnstileWidget } from "~/components/honors/TurnstileWidget";

/** Campaign rows shown before the strip folds the rest away. */
const CAMPAIGN_STRIP_LIMIT = 2;

/** A client-generated id that makes a redeem retry replay the same operation. */
function newRedeemId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
}

function formatEdition(n?: number): string {
  if (!n || n <= 0) return "";
  return `#${String(n).padStart(4, "0")}`;
}

interface RedeemResult {
  token: string;
  holder: {
    id: string;
    name: string;
    badges: string[];
    editions?: Record<string, number>;
    is_public: boolean;
    wall_status?: string;
    iat: number;
  };
}

const FALLBACK_BADGE_NAMES: Record<string, { zh: string; en: string }> = {
  pioneer: { zh: "先驱者", en: "Pioneer" },
  world_weaver: { zh: "世界编织者", en: "World Weaver" },
  chronicler: { zh: "吟游诗人", en: "Chronicler" },
  arcane_forger: { zh: "工坊匠人", en: "Arcane Forger" },
  bug_hunter: { zh: "捉虫人", en: "Bug Hunter" },
  stargazer: { zh: "点星人", en: "Stargazer" },
  voyage_mark: { zh: "启航印记", en: "Voyage Mark" },
  core_dev: { zh: "核心开发者", en: "Core Developer" },
  lantern_keeper: { zh: "提灯人", en: "Lantern Keeper" },
};

const copy = {
  zh: {
    eyebrow: "DICEFRAME · 荣誉殿堂",
    heading: "兑换纪念勋章",
    lead: "输入活动或社区共创获得的兑换码，定制专属署名并获取可在 DiceFrame 客户端点亮的勋章领取码。",
    tabRedeem: "兑换勋章",
    tabRecover: "找回领取码",
    codeLabel: "活动兑换码",
    codePlaceholder: "例如：DF-K7M2-9X4P-Q8V3",
    recoverHint:
      "仅支持个人一次性兑换码：输入某个你用过的个人码，找回它所兑换到的那张铭牌上的全部勋章与编号。分开兑换过多张铭牌的，需要分别用各自的个人码找回；全服公开活动码无法用于找回。",
    campaignHeading: "全服纪念活动开放中",
    campaignFillBtn: "一键填入兑换码",
    campaignFilledBtn: "已填入",
    campaignStarBtn: "★ 给项目点 Star 领码",
    campaignLive: (n: number) => `${n} 个活动进行中`,
    campaignExpand: (n: number) => `展开其余 ${n} 个活动`,
    campaignCollapse: "收起活动列表",
    campaignDismiss: "不再显示此活动",
    campaignWallNote:
      "单独用活动公开码新建铭牌时，奖章会进入你的陈列柜，但该铭牌不会展示在社区荣誉墙。合并到已有铭牌时，以上面的公开设置为准。",
    nameLabel: "刻在勋章上的署名",
    namePlaceholder: "输入你希望展示的昵称（1~20 字）",
    publicLabel: "将我的署名展示在社区荣誉墙",
    publicHint: "提交后即可获得勋章领取码；公开署名经审核后将展示在社区荣誉墙。",
    mergePrivacyUnknown: "未主动修改时，合并会沿用原铭牌当前的公开设置。",
    selfClaimBtn: "领取我的专属码",
    selfClaimBusy: "生成中…",
    selfClaimNeedVerify: "请先完成人机验证。",
    selfClaimFailed: "领取失败，请稍后重试。",
    pendingNotice:
      "你的公开署名已提交审核，审核通过后将展示在社区荣誉墙；现在即可复制上方领取码回客户端点亮。",
    mergeToggle: "我已有勋章，把新勋章合并进去",
    mergeHelpLabel: "为什么要贴旧的 DFB1. 领取码？",
    mergeHelpBody:
      "因为 DiceFrame 没有账号密码，你之前拿到的那串 DFB1. 领取码就是证明「你是本人」的钥匙。把它贴在下面，新勋章就会和旧勋章合并到一起（回客户端一次点亮全部勋章）；如果你是第一次领勋章，不用勾选这里。不记得领取码在哪里：打开 DiceFrame → 管理 → 设置 → 荣誉殿堂，点面板顶部的「复制领取码」就能拿到；手边没有客户端时，也可以用之前的个人兑换码在本页「找回领取码」取回。合并时保持署名不变无需重新审核；修改署名会重新提交荣誉墙审核。",
    mergePlaceholder: "粘贴你上次领到的 DFB1. 开头领取码",
    savedBanner: (name: string, id: string) =>
      `已自动关联你本机保存的「${name} (${id})」，新兑换的勋章会自动和旧勋章合并到一起。`,
    switchNewPlaque: "不合并，另建新卡",
    newPlaqueHint: "另建新卡会生成一张只含本次勋章的独立铭牌，与原有铭牌无关；客户端同一时间只展示一张铭牌。",
    newPlaqueHintCampaign: "全服活动码不合并而另建新卡，这张新卡将无法通过官网找回，请保存好生成的 DFB1. 领取码。",
    faqTitle: "常见问题",
    faqItems: [
      {
        q: "勋章编号（#0001）和个人铭牌号（DF-0001）有什么区别？",
        a: "每枚勋章都有按领取顺序发放的独立藏品序号（例如 先驱者 #0001 代表你是全球第 1 位先驱者），会刻在勋章背面；DF-xxxx 则是你在荣誉殿堂的个人铭牌编号，用于把你收藏的多枚勋章归集在同一张卡片里。",
      },
      {
        q: "活动兑换码和 DFB1. 领取码有什么区别？",
        a: "DF-XXXX-... 是一次性活动兑换码，只能在本页兑换；提交后生成的 DFB1.... 才是你的专属勋章领取码，请复制后贴进客户端「设置 → 荣誉殿堂」点亮。DFB1. 领取码与个人兑换码均可用于授权合并或找回铭牌，请勿公开分享或截图。",
      },
      {
        q: "换电脑或重装后勋章还在吗？",
        a: "在。只要保存好 DFB1. 领取码（或用个人兑换码在本页「找回领取码」），随时可以重新粘贴恢复。",
      },
      {
        q: "「找回领取码」找回的是什么？我用过好几个兑换码。",
        a: "找回的是你输入的那个兑换码所兑换到的整张铭牌，包含这张铭牌上现有的全部勋章、藏品序号和当前署名，而不是只找回这个码对应的那一枚勋章。如果每次兑换都勾选了「合并」，所有勋章都在同一张铭牌上，用其中任意一个个人码找回的结果都一样；如果当时没有合并，那就是几张互相独立的铭牌，需要分别用各自的个人码找回。",
      },
      {
        q: "为什么活动兑换码不能用来找回？",
        a: "全服通用的活动码是公开的，一个人人可领的码无法判断该找回给谁，所以找回只接受个人专属的一次性码。活动勋章合并进已有铭牌后，用那张铭牌的任一个人码就能一并找回。如果你没有合并、只用活动码单独新开了一张铭牌，它没有任何可用于找回的凭证，请务必保存好当时生成的 DFB1. 领取码。",
      },
      {
        q: "「合并」和「另建新卡」有什么区别？",
        a: "合并：新勋章加入你现有的铭牌，署名、铭牌号和已有编号都不变，回客户端粘贴新领取码即可一次点亮全部勋章。另建新卡：生成一张只含这枚新勋章的独立铭牌，和原有铭牌没有任何关联。DiceFrame 客户端同一时间只展示一张铭牌，粘贴新卡的领取码后，原铭牌上的勋章在客户端里会暂时看不到（数据仍然保留，贴回原领取码即可切回）。已经有勋章的话，推荐勾选合并。",
      },
      {
        q: "兑换或合并时修改署名会怎么样？",
        a: "署名不变：已通过审核的荣誉墙展示不受影响，无需重新审核。修改署名：会重新提交荣誉墙审核，审核期间铭牌暂时不在公开荣誉墙显示，通过后以新署名展示；客户端里的勋章和编号不受影响。修改署名后请使用新生成的 DFB1. 领取码；旧领取码只要该铭牌未注销，仍然可以证明你是本人并用于官网合并。",
      },
      {
        q: "我能把分散在几张铭牌上的勋章合到一起吗？",
        a: "目前没有自助合并两张已有铭牌的入口。今后兑换新码时，勾选「合并」并贴入你想保留的那张铭牌的领取码，新勋章就会进入这张铭牌；其余铭牌仍可随时贴回它们的领取码来切换展示。",
      },
      {
        q: "我的 DFB1. 领取码在哪里能找到？",
        a: "三个地方都可以：DiceFrame 客户端「管理 → 设置 → 荣誉殿堂」里的「复制领取码」按钮；本页兑换成功后显示的领取码；或者用你用过的任一个人兑换码在「找回领取码」取回。全服活动码不能用于找回。",
      },
    ],
    submitRedeem: "兑换并生成领取码",
    submitRecover: "找回领取码",
    working: "正在处理…",
    resultTitle: "纪念勋章领取码已生成",
    resultHolder: "授予署名",
    resultSerial: "个人铭牌号",
    resultBadges: "已获得勋章与藏品序号",
    copyBtn: "一键复制领取码",
    copiedBtn: "已复制到剪贴板",
    nextStep:
      "打开 DiceFrame → 管理 → 设置 → 荣誉殿堂，粘贴上方领取码即可点亮并欣赏你的纪念勋章。",
    wallLink: "查看社区荣誉墙",
    errCodeRequired: "请先输入兑换码。",
    errNameRequired: "请填写想刻在勋章上的署名。",
    errNetwork: "暂时无法连接服务，请稍后重试。",
    errTurnstileRequired: "请先完成下方人机验证。",
    errMap: {
      code_not_found: "未找到该兑换码，请核对输入是否有误。",
      code_already_claimed: "该个人兑换码已被使用；如果你是本人，请切换到「找回领取码」。",
      code_expired: "该限时活动兑换码已过期。",
      code_exhausted: "该活动兑换码已领完。",
      already_claimed_campaign: "你已经领取过该活动兑换码，无需重复领取。",
      turnstile_failed: "人机验证未通过或已过期，请重新验证后再试。",
      campaign_code_no_recover:
        "全服通用活动码无法用于找回个人铭牌，请使用个人专属兑换码或妥善保存你的 DFB1. 领取码。",
      redeem_conflict: "本次兑换与已记录的操作不一致，请重新提交。",
      redeem_failed: "兑换暂时未完成，请稍后重试；你的兑换码不会被重复消耗。",
    } as Record<string, string>,
  },
  en: {
    eyebrow: "DICEFRAME · HONORS",
    heading: "Redeem Commemorative Badges",
    lead: "Enter your event or contributor code to personalize your plaque and get a badge code for DiceFrame.",
    tabRedeem: "Redeem Badges",
    tabRecover: "Recover Badge Code",
    codeLabel: "Event redemption code",
    codePlaceholder: "e.g. DF-K7M2-9X4P-Q8V3",
    recoverHint:
      "Personal single-use codes only: enter a personal code you redeemed to recover all badges and edition numbers on the plaque that code was redeemed to. If you redeemed codes separately you have several plaques — recover each with its own code. Shared public campaign codes cannot be used for recovery.",
    campaignHeading: "Live Community Event",
    campaignFillBtn: "Use This Code",
    campaignFilledBtn: "Filled",
    campaignStarBtn: "★ Star on GitHub for Code",
    campaignLive: (n: number) => `${n} live events`,
    campaignExpand: (n: number) => `Show ${n} more events`,
    campaignCollapse: "Fold the event list",
    campaignDismiss: "Don't show this event again",
    campaignWallNote:
      "When a public activity code starts a new plaque, the badge goes to your showcase but that plaque is not listed on the community honors wall. When merging into an existing plaque, the setting above applies.",
    nameLabel: "Engraved display name",
    namePlaceholder: "Name to engrave on your plaque (1–20 chars)",
    publicLabel: "Display my name on the community honors wall",
    publicHint:
      "You will receive your badge code right away; public wall entries appear after review.",
    mergePrivacyUnknown:
      "If you don't change this, the merge keeps your plaque's current privacy setting.",
    selfClaimBtn: "Claim my code",
    selfClaimBusy: "Issuing…",
    selfClaimNeedVerify: "Please complete human verification first.",
    selfClaimFailed: "Could not issue a code. Please try again.",
    pendingNotice:
      "Your public wall entry is pending review. You can copy your badge code and unlock it in DiceFrame right now.",
    mergeToggle: "I already have badges — merge this one in",
    mergeHelpLabel: "Why paste my previous DFB1. badge code?",
    mergeHelpBody:
      "Since DiceFrame has no accounts or passwords, your previous DFB1. badge code proves it is you. Paste it below so the new badge merges with your existing ones in one code. Leave unchecked if this is your first badge. Not sure where it is: open DiceFrame → Manage → Settings → Honors and click “Copy Code” at the top of the panel; without your DiceFrame at hand, you can also get it back with Recover using a personal code. Keeping your display name unchanged needs no new review; changing it resubmits your plaque for honors wall review.",
    mergePlaceholder: "Paste your previous DFB1. badge code",
    savedBanner: (name: string, id: string) =>
      `Linked to your saved badges for "${name} (${id})" — new badges will merge automatically.`,
    switchNewPlaque: "Don't merge",
    newPlaqueHint: "Starting a new plaque creates a separate plaque holding only this badge, unlinked to your existing one; DiceFrame shows one plaque at a time.",
    newPlaqueHintCampaign: "A standalone plaque created from a public campaign code cannot be recovered on the website — keep the DFB1. badge code you are given.",
    faqTitle: "Quick Guide",
    faqItems: [
      {
        q: "What is the difference between a badge edition (#0001) and plaque ID (DF-0001)?",
        a: "Every badge has its own global collector edition number (e.g. Pioneer #0001 is the 1st Pioneer awarded), engraved on the back of that badge. DF-xxxx is your personal Honors plaque ID that groups all badges you collect.",
      },
      {
        q: "What is the difference between a redemption code and a DFB1. badge code?",
        a: "DF-XXXX-... is a one-time event code redeemed on this page. The DFB1.... string generated here is your personal badge code to paste into DiceFrame Settings → Honors. Both DFB1. credentials and personal redemption codes can authorize merging or recovering your plaque — do not share or screenshot them publicly.",
      },
      {
        q: "Will I keep my badges on a new computer?",
        a: "Yes. Keep your DFB1. badge code (or use Recover with a personal code) and paste it into any DiceFrame installation anytime.",
      },
      {
        q: "What does Recover give back? I have redeemed several codes.",
        a: "Recover returns the whole plaque that the code you entered was redeemed to — every badge currently on that plaque, their edition numbers and its current display name — not just the one badge that code stood for. If you ticked “merge” every time, all badges live on one plaque and any of your personal codes recovers the same thing. If you redeemed them separately, you have several independent plaques and need to recover each with its own personal code.",
      },
      {
        q: "Why can’t a campaign code be used to recover?",
        a: "Public campaign codes are shared by everyone, so there is no way to tell whose plaque to return; recovery only accepts personal single-use codes. Once a campaign badge has been merged into an existing plaque, any personal code of that plaque recovers it as well. If you redeemed a campaign code on its own without merging, that plaque has no recovery credential at all — keep the DFB1. badge code you were given.",
      },
      {
        q: "What is the difference between “merge” and “start a new plaque”?",
        a: "Merge adds the new badge to your existing plaque; your display name, plaque ID and existing edition numbers stay the same, and pasting the new badge code in DiceFrame lights up everything at once. A new plaque is a separate plaque holding only this badge, with no link to your existing one. DiceFrame shows one plaque at a time, so after you paste the new plaque’s code the badges on your previous plaque are temporarily hidden (nothing is lost — paste its code again to switch back). If you already have badges, merging is recommended.",
      },
      {
        q: "What happens if I change my display name while redeeming or merging?",
        a: "Same name: an already approved honors wall entry is unaffected and needs no new review. Changed name: your plaque is resubmitted for honors wall review; it is hidden from the public wall until approved, then shown under the new name. Badges and edition numbers in DiceFrame are not affected. After a rename, use the newly generated DFB1. badge code; an older one still proves it is you and can merge on the website as long as the plaque is not revoked.",
      },
      {
        q: "Can I combine badges spread over several plaques?",
        a: "There is no self-service way to merge two existing plaques yet. When you redeem a new code, tick “merge” and paste the badge code of the plaque you want to keep, and the new badge joins that plaque. Your other plaques stay available: paste their codes any time to switch which one is shown.",
      },
      {
        q: "Where can I find my DFB1. badge code?",
        a: "In any of three places: the “Copy Code” button in DiceFrame under Manage → Settings → Honors; the code shown right after a successful redemption on this page; or Recover on this page with any personal code you have redeemed. Campaign codes cannot be used to recover.",
      },
    ],
    submitRedeem: "Redeem & Get Badge Code",
    submitRecover: "Recover Badge Code",
    working: "Processing...",
    resultTitle: "Your Badge Code Is Ready",
    resultHolder: "Awarded to",
    resultSerial: "Plaque ID",
    resultBadges: "Badges & Edition Numbers",
    copyBtn: "Copy Badge Code",
    copiedBtn: "Copied",
    nextStep:
      "Open DiceFrame → Manage → Settings → Honors and paste the code above to unlock your badges.",
    wallLink: "Browse Community Honors Wall",
    errCodeRequired: "Please enter your redemption code.",
    errNameRequired: "Please enter a display name.",
    errNetwork: "Unable to connect right now. Please try again shortly.",
    errTurnstileRequired: "Please complete the human verification below first.",
    errMap: {
      code_not_found: "Redemption code not found. Please check your input.",
      code_already_claimed:
        "This personal code has already been claimed. Switch to Recover if it belongs to you.",
      code_expired: "This limited-time event code has expired.",
      code_exhausted: "This campaign code has reached its redemption limit.",
      already_claimed_campaign: "You have already redeemed this campaign code.",
      turnstile_failed: "Human verification failed or expired. Please verify again.",
      campaign_code_no_recover:
        "Shared campaign codes cannot recover a personal plaque; please use a personal code or keep your DFB1. badge code.",
      redeem_conflict: "This redemption no longer matches its recorded operation. Please submit again.",
      redeem_failed:
        "The redemption did not finish. Please retry shortly — your code will not be consumed twice.",
    } as Record<string, string>,
  },
} as const;

/** The code, a "fill it in" button and a quiet close, shared by every campaign row. */
function CampaignActions({
  campaign,
  filled,
  starUnlocked,
  fillLabel,
  filledLabel,
  starLabel,
  dismissLabel,
  onFill,
  onStarUnlock,
  onDismiss,
}: {
  campaign: PublicCampaign;
  filled: boolean;
  starUnlocked: boolean;
  fillLabel: string;
  filledLabel: string;
  starLabel: string;
  dismissLabel: string;
  onFill: () => void;
  onStarUnlock: () => void;
  onDismiss: () => void;
}) {
  const needsStar = isStarCampaign(campaign) && !starUnlocked && !filled;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {needsStar ? (
        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onStarUnlock}
          onAuxClick={(e) => {
            if (e.button === 1) onStarUnlock();
          }}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#e3be68] px-3 py-1.5 text-xs font-semibold text-[#0b1826] transition hover:bg-[#efd085]"
        >
          {starLabel}
        </a>
      ) : (
        <>
          <span className="rounded-lg border border-[#2a465c] bg-[#07131f] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#f7dc92]">
            {campaign.code}
          </span>
          <button
            type="button"
            onClick={onFill}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              filled
                ? "border border-[#3f7a6d] bg-[#13352f] text-[#9ee5d2]"
                : "bg-[#e3be68] text-[#0b1826] hover:bg-[#efd085]"
            }`}
          >
            {filled ? `✓ ${filledLabel}` : fillLabel}
          </button>
        </>
      )}
      <button
        type="button"
        aria-label={dismissLabel}
        title={dismissLabel}
        onClick={onDismiss}
        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-base leading-none text-[#7f9fb0] transition hover:bg-white/10 hover:text-white"
      >
        ×
      </button>
    </div>
  );
}

export function RedeemPage({ language }: { language: SiteLanguage }) {
  const t = copy[language];
  const otherLanguage: SiteLanguage = language === "en" ? "zh" : "en";

  const [mode, setMode] = useState<"redeem" | "recover">("redeem");
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  // Display state and explicit choice are separate: a cached server value must
  // never be submitted as if the holder had just chosen it. Only a checkbox
  // interaction sets `publicOverride`; a submission without one omits
  // `is_public` so the server keeps the plaque's current privacy.
  const [savedPrivacy, setSavedPrivacy] = useState<boolean | null>(null);
  const [publicOverride, setPublicOverride] = useState<boolean | null>(null);
  const isPublic = displayedPrivacy(publicOverride, savedPrivacy);
  const [showMerge, setShowMerge] = useState(false);
  const [showMergeHelp, setShowMergeHelp] = useState(false);
  const [existingToken, setExistingToken] = useState("");
  const [savedPlaque, setSavedPlaque] = useState<SavedPlaque | null>(null);
  const [catalogMap, setCatalogMap] = useState<Map<string, SiteBadgeDefinition>>(() => new Map());
  const [campaigns, setCampaigns] = useState<PublicCampaign[]>([]);
  // Shown only while the server reports self-claim as open; a disabled or
  // closed claim must not offer a button that can only fail.
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RedeemResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [claimBusy, setClaimBusy] = useState(false);
  // Claims and dismissals live in localStorage, so a campaign's banner goes away on this device.
  const [claimState, setClaimState] = useState(readCampaignClaimState);
  const [campaignStripExpanded, setCampaignStripExpanded] = useState(false);

  const resultRef = useRef<HTMLDivElement | null>(null);
  // The result card renders below the form; without this the holder can miss
  // that a code was issued at all. Scroll it into view after a successful call.
  useEffect(() => {
    if (!result) return;
    const node = resultRef.current;
    if (!node) return;
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }, [result]);

  const visibleCampaigns = useMemo(
    () =>
      campaigns.filter(
        (campaign) =>
          !isCampaignClaimed(campaign, claimState) &&
          !claimState.dismissedSlugs.has(campaign.slug),
      ),
    [campaigns, claimState],
  );
  // The entered redemption code belongs to a currently advertised campaign.
  const campaignCodeMatch = useMemo(
    () =>
      campaigns.some(
        (campaign) => campaign.code.trim().toUpperCase() === code.trim().toUpperCase(),
      ),
    [campaigns, code],
  );
  const shownCampaigns = campaignStripExpanded
    ? visibleCampaigns
    : visibleCampaigns.slice(0, CAMPAIGN_STRIP_LIMIT);
  const foldedCampaignCount = visibleCampaigns.length - shownCampaigns.length;

  useEffect(() => {
    if (typeof window !== "undefined") {
      const urlCode = new URLSearchParams(window.location.search).get("code")?.trim();
      if (urlCode) {
        setCode(urlCode);
        setMode("redeem");
      }
    }
    const saved = readSavedPlaque();
    if (saved) {
      setSavedPlaque(saved);
      setExistingToken(saved.token);
      setShowMerge(true);
      setDisplayName((prev) => prev || saved.name);
      // Cache is display state only; it never becomes an explicit submission.
      setSavedPrivacy(typeof saved.is_public === "boolean" ? saved.is_public : null);
      setPublicOverride(null);
    }
    let active = true;
    fetch(`${HONORS_API_BASE}/api/honors?page=1&limit=1`)
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (payload: {
          catalog?: SiteBadgeDefinition[];
          campaigns?: PublicCampaign[];
        } | null) => {
        if (!active || !payload) return;
        if (payload.catalog?.length) {
          setCatalogMap(new Map(payload.catalog.map((b) => [b.id, b])));
        }
        if (Array.isArray(payload.campaigns)) {
          setCampaigns(payload.campaigns);
          // Older builds stored every redeemed code here, personal ones
          // included. Keep only codes that still belong to a live campaign.
          setClaimState(pruneClaimedCampaignCodes(payload.campaigns.map((campaign) => campaign.code)));
        }
        },
      ).catch(() => {
        // Fallback badge names handle offline gracefully
      });
    return () => {
      active = false;
    };
  }, []);

  function resolveBadgeName(badgeId: string): string {
    const fromCatalog = catalogMap.get(badgeId);
    if (fromCatalog) return badgeLabel(fromCatalog, language, badgeId);
    const fb = FALLBACK_BADGE_NAMES[badgeId];
    if (fb) return language === "en" ? fb.en : fb.zh;
    return badgeId;
  }

  function campaignTitle(campaign: PublicCampaign): string {
    return language === "en"
      ? campaign.title_en || campaign.title_zh
      : campaign.title_zh || campaign.title_en;
  }

  function campaignSummary(campaign: PublicCampaign): string {
    return language === "en"
      ? campaign.summary_en || campaign.summary_zh
      : campaign.summary_zh || campaign.summary_en;
  }

  function isCodeFilled(campaign: PublicCampaign): boolean {
    return code.trim().toUpperCase() === campaign.code.toUpperCase();
  }

  function fillCode(nextCode: string): void {
    setCode(nextCode);
    setError("");
  }

  const isCampaignCode = useMemo(
    () =>
      code.trim() !== "" &&
      campaigns.some(
        (campaign) => campaign.code.toUpperCase() === code.trim().toUpperCase(),
      ),
    [campaigns, code],
  );
  const isMerge = showMerge && existingToken.trim() !== "";

  async function onSelfClaim(campaign: PublicCampaign): Promise<void> {
    setError("");
    if (busy || claimBusy) return;
    if (!turnstileToken) {
      setError(t.selfClaimNeedVerify);
      return;
    }
    const secret = readOrCreateSelfClaimSecret(campaign.badge_id);
    setClaimBusy(true);
    try {
      const res = await fetch(`${HONORS_API_BASE}/api/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turnstile_token: turnstileToken, claim_secret: secret }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        used?: boolean;
        claim_secret?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.code) {
        setError(data.error || t.selfClaimFailed);
        return;
      }
      // Persist the exact secret the code was sealed with, so a refresh (or a
      // lost response) can fetch the same code again instead of losing it.
      writeSelfClaimSecret(campaign.badge_id, data.claim_secret || secret);
      setMode(data.used ? "recover" : "redeem");
      fillCode(data.code);
    } catch {
      setError(t.selfClaimFailed);
    } finally {
      setClaimBusy(false);
      // Turnstile tokens are single-use: reset after failure too, otherwise the
      // spent token stays in state and every later attempt fails server-side.
      setTurnstileToken("");
      setTurnstileReset((n) => n + 1);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setCopied(false);

    if (busy || claimBusy) return;

    const cleanedCode = code.trim();
    if (!cleanedCode) {
      setError(t.errCodeRequired);
      return;
    }
    if (mode === "redeem" && !displayName.trim()) {
      setError(t.errNameRequired);
      return;
    }
    if (!turnstileToken) {
      setError(t.errTurnstileRequired);
      return;
    }

    setBusy(true);
    try {
      let operationId = "";
      let operationFingerprint = "";
      if (mode === "redeem") {
        // Persist the operation id keyed by a hash of the code before sending:
        // if the response is lost and the page is refreshed, submitting the
        // same code resumes the same server operation instead of consuming a
        // second time. Only the hash of the code is stored, never the code.
        operationFingerprint = await fingerprintRedeemCode(cleanedCode);
        const pending = operationFingerprint ? readPendingRedeem(operationFingerprint) : null;
        operationId = pending ? pending.id : newRedeemId();
        if (operationFingerprint) writePendingRedeem(operationId, operationFingerprint);
      }
      const endpoint = mode === "redeem" ? "/api/redeem" : "/api/recover";
      const payload =
        mode === "redeem"
          ? {
              code: cleanedCode,
              display_name: displayName.trim(),
              // Omit unless the holder made an explicit choice: the server then
              // keeps a merged plaque's current privacy instead of publishing it.
              ...privacySubmission(publicOverride),
              existing_token: showMerge ? existingToken.trim() : "",
              redeem_id: operationId,
              turnstile_token: turnstileToken,
            }
          : { code: cleanedCode, turnstile_token: turnstileToken };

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
        badges: data.holder.badges,
        is_public: data.holder.is_public,
        wall_status: data.holder.wall_status,
      };
      const savedLocally = writeSavedPlaque(nextSaved);
      setSavedPlaque(nextSaved);
      setSavedPrivacy(data.holder.is_public);
      setPublicOverride(null);
      // Clear only this code's pending operation, and only when the credential
      // really landed in storage. A failed save keeps the replay path alive.
      if (mode === "redeem" && savedLocally && operationFingerprint) {
        clearPendingRedeem(operationFingerprint);
      }
      // Only advertised campaign codes are remembered. A personal code is a
      // bearer credential for the whole plaque and must never enter this list.
      if (isCampaignCode) {
        setClaimState(rememberClaimedCampaignCode(cleanedCode));
      }
      setExistingToken(data.token);
      setShowMerge(true);
    } catch {
      // Keep the persisted operation id so a retry (even after a refresh with
      // the same code) replays the committed plaque instead of consuming twice.
      setError(t.errNetwork);
    } finally {
      setBusy(false);
      // Turnstile tokens are single-use; reset after every attempt for the next one.
      setTurnstileToken("");
      setTurnstileReset((n) => n + 1);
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

        <section className="page-shell pb-20 pt-8 text-[#0f1f2e]">
          <div className="mx-auto max-w-2xl space-y-6">
            {/* Mode Switcher */}
            <div className="flex gap-2 rounded-xl border border-[#c6dcde] bg-white p-1.5 shadow-xs">
              <button
                type="button"
                onClick={() => {
                  setMode("redeem");
                  setError("");
                }}
                className={`flex-1 cursor-pointer rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                  mode === "redeem"
                    ? "bg-[#0f2438] text-[#f7de9c] shadow-xs"
                    : "text-[#3d5460] hover:bg-[#f1f7f7] hover:text-[#0b1826]"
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
                className={`flex-1 cursor-pointer rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                  mode === "recover"
                    ? "bg-[#0f2438] text-[#f7de9c] shadow-xs"
                    : "text-[#3d5460] hover:bg-[#f1f7f7] hover:text-[#0b1826]"
                }`}
              >
                {t.tabRecover}
              </button>
            </div>

            {/* Live Public Campaign Strip (dynamically controlled from D1 honors_campaigns):
                one visible campaign keeps the compact card; several share a foldable list. */}
            {mode === "redeem" && visibleCampaigns.length === 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b68d3a]/60 bg-[#0c1b2c] px-4 py-3.5 text-[#edf5f7] shadow-sm">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-[#e3be68]/50 bg-[#e3be68]/15 px-2 py-0.5 text-[11px] font-semibold text-[#f7dc92]">
                      {t.campaignHeading}
                    </span>
                    <span className="text-xs font-semibold text-[#fff7e2]">
                      {campaignTitle(visibleCampaigns[0])}
                    </span>
                    {resolveCampaignBadgeIds(visibleCampaigns[0]).map((badgeId) => (
                      <span
                        key={badgeId}
                        className="rounded-full border border-[#2d4c63] bg-[#14293d] px-2 py-0.5 text-[11px] text-[#9ec4d0]"
                      >
                        {resolveBadgeName(badgeId)}
                      </span>
                    ))}
                  </div>
                  {campaignSummary(visibleCampaigns[0]) && (
                    <p className="m-0 text-xs leading-relaxed text-[#b9d0d8]">
                      {campaignSummary(visibleCampaigns[0])}
                    </p>
                  )}
                </div>
                {visibleCampaigns[0].claim ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={claimBusy || busy}
                      onClick={() => onSelfClaim(visibleCampaigns[0])}
                      className="cursor-pointer rounded-lg bg-[#e3be68] px-3 py-1.5 text-xs font-semibold text-[#0b1826] transition hover:bg-[#efd085] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {claimBusy ? t.selfClaimBusy : t.selfClaimBtn}
                    </button>
                    <button
                      type="button"
                      aria-label={t.campaignDismiss}
                      title={t.campaignDismiss}
                      onClick={() => setClaimState(dismissCampaign(visibleCampaigns[0].slug))}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-base leading-none text-[#7f9fb0] transition hover:bg-white/10 hover:text-white"
                    >
                      ×
                    </button>
                  </div>
                ) : (
                  <CampaignActions
                    campaign={visibleCampaigns[0]}
                    filled={isCodeFilled(visibleCampaigns[0])}
                    starUnlocked={claimState.starUnlockedSlugs.has(visibleCampaigns[0].slug)}
                    fillLabel={t.campaignFillBtn}
                    filledLabel={t.campaignFilledBtn}
                    starLabel={t.campaignStarBtn}
                    dismissLabel={t.campaignDismiss}
                    onFill={() => fillCode(visibleCampaigns[0].code)}
                    onStarUnlock={() => {
                      setClaimState(rememberStarUnlocked(visibleCampaigns[0].slug));
                      fillCode(visibleCampaigns[0].code);
                    }}
                    onDismiss={() => setClaimState(dismissCampaign(visibleCampaigns[0].slug))}
                  />
                )}
              </div>
            )}
            {mode === "redeem" && visibleCampaigns.length > 1 && (
              <div className="rounded-2xl border border-[#b68d3a]/60 bg-[#0c1b2c] px-4 py-3.5 text-[#edf5f7] shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-[#e3be68]/50 bg-[#e3be68]/15 px-2 py-0.5 text-[11px] font-semibold text-[#f7dc92]">
                    {t.campaignHeading}
                  </span>
                  <span className="text-[11px] text-[#9ec4d0]">
                    {t.campaignLive(visibleCampaigns.length)}
                  </span>
                </div>

                <div className="mt-2.5 space-y-2">
                  {shownCampaigns.map((campaign) => (
                    <div
                      key={campaign.slug}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1f3a50] bg-[#10233a] px-3 py-2.5"
                    >
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#fff7e2]">
                          {campaignTitle(campaign)}
                        </span>
                        {resolveCampaignBadgeIds(campaign).map((badgeId) => (
                          <span
                            key={badgeId}
                            className="rounded-full border border-[#2d4c63] bg-[#14293d] px-2 py-0.5 text-[11px] text-[#cfe3ea]"
                          >
                            {resolveBadgeName(badgeId)}
                          </span>
                        ))}
                      </div>
                      {campaign.claim ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={claimBusy || busy}
                            onClick={() => onSelfClaim(campaign)}
                            className="cursor-pointer rounded-lg bg-[#e3be68] px-3 py-1.5 text-xs font-semibold text-[#0b1826] transition hover:bg-[#efd085] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {claimBusy ? t.selfClaimBusy : t.selfClaimBtn}
                          </button>
                          <button
                            type="button"
                            aria-label={t.campaignDismiss}
                            title={t.campaignDismiss}
                            onClick={() => setClaimState(dismissCampaign(campaign.slug))}
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-base leading-none text-[#7f9fb0] transition hover:bg-white/10 hover:text-white"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <CampaignActions
                          campaign={campaign}
                          filled={isCodeFilled(campaign)}
                          starUnlocked={claimState.starUnlockedSlugs.has(campaign.slug)}
                          fillLabel={t.campaignFillBtn}
                          filledLabel={t.campaignFilledBtn}
                          starLabel={t.campaignStarBtn}
                          dismissLabel={t.campaignDismiss}
                          onFill={() => fillCode(campaign.code)}
                          onStarUnlock={() => {
                            setClaimState(rememberStarUnlocked(campaign.slug));
                            fillCode(campaign.code);
                          }}
                          onDismiss={() => setClaimState(dismissCampaign(campaign.slug))}
                        />
                      )}
                    </div>
                  ))}
                </div>

                {(foldedCampaignCount > 0 || campaignStripExpanded) && (
                  <div className="mt-2 text-center">
                    <button
                      type="button"
                      onClick={() => setCampaignStripExpanded((v) => !v)}
                      className="cursor-pointer rounded-lg px-3 py-1 text-[11px] font-medium text-[#9ec4d0] transition hover:bg-white/5 hover:text-white"
                    >
                      {campaignStripExpanded
                        ? t.campaignCollapse
                        : t.campaignExpand(foldedCampaignCount)}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Form Card — Crisp High-Contrast Light Surface */}
            <form
              onSubmit={onSubmit}
              className="space-y-5 rounded-2xl border border-[#c6dcde] bg-white p-6 shadow-sm"
            >
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#0b1826]">
                  {t.codeLabel}
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                  }}
                  placeholder={t.codePlaceholder}
                  autoComplete="off"
                  className="w-full rounded-lg border border-[#b9cfd2] bg-[#f8fbfb] px-3.5 py-2.5 font-mono text-sm text-[#0b1826] placeholder:text-[#6f8793] outline-none focus:border-[#9e741f] focus:bg-white"
                />
                {mode === "recover" && (
                  <p className="m-0 pt-1 text-xs leading-relaxed text-[#465f6b]">
                    {t.recoverHint}
                  </p>
                )}
              </div>

              {mode === "redeem" && (
                <>
                  {savedPlaque && showMerge && existingToken === savedPlaque.token && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#d9be7b] bg-[#fdf7e7] px-3.5 py-2.5 text-xs text-[#6e4b0e]">
                      <span>{t.savedBanner(savedPlaque.name, savedPlaque.id)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMerge(false);
                          setExistingToken("");
                          setDisplayName("");
                          // A separate new plaque starts from the normal default.
                          setSavedPrivacy(null);
                          setPublicOverride(null);
                        }}
                        className="shrink-0 cursor-pointer rounded border border-[#c8a350] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#6e4b0e] hover:bg-[#faf0d3]"
                      >
                        {t.switchNewPlaque}
                      </button>
                    </div>
                  )}

                  {savedPlaque && !showMerge && (
                    <p
                      className={`m-0 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                        campaignCodeMatch
                          ? "border-[#d9be7b] bg-[#fdf7e7] text-[#6e4b0e]"
                          : "border-[#d6e5e7] bg-[#f5fafa] text-[#465f6b]"
                      }`}
                    >
                      {campaignCodeMatch ? t.newPlaqueHintCampaign : t.newPlaqueHint}
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <label className="block text-sm font-semibold text-[#0b1826]">
                      {t.nameLabel}
                    </label>
                    <input
                      type="text"
                      maxLength={20}
                      value={displayName}
                      onChange={(e) => {
                        setDisplayName(e.target.value);
                      }}
                      placeholder={t.namePlaceholder}
                      className="w-full rounded-lg border border-[#b9cfd2] bg-[#f8fbfb] px-3.5 py-2.5 text-sm text-[#0b1826] placeholder:text-[#6f8793] outline-none focus:border-[#9e741f] focus:bg-white"
                    />
                  </div>

                  {isCampaignCode && !isMerge ? (
                    <div className="rounded-xl border border-[#e6dcc0] bg-[#fbf7ea] p-3.5 text-xs leading-relaxed text-[#7a5f1f]">
                      {t.campaignWallNote}
                    </div>
                  ) : (
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#d6e5e7] bg-[#f5fafa] p-3.5">
                      <input
                        type="checkbox"
                        checked={isPublic}
                        onChange={(e) => setPublicOverride(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#0f2438]"
                      />
                      <span className="space-y-0.5 text-sm">
                        <span className="block font-semibold text-[#0b1826]">{t.publicLabel}</span>
                        <span className="block text-xs text-[#465f6b]">{t.publicHint}</span>
                        {isMerge && publicOverride === null && (
                          <span className="block text-xs text-[#7a5f1f]">{t.mergePrivacyUnknown}</span>
                        )}
                      </span>
                    </label>
                  )}

                  <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#314a56]">
                        <input
                          type="checkbox"
                          checked={showMerge}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setShowMerge(next);
                            // Switching the target never carries a stale cache
                            // or a previous choice into the new selection.
                            setPublicOverride(null);
                            if (!next) setSavedPrivacy(null);
                            else if (savedPlaque) setSavedPrivacy(savedPlaque.is_public ?? null);
                          }}
                          className="h-3.5 w-3.5 accent-[#0f2438]"
                        />
                        <span>{t.mergeToggle}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowMergeHelp((v) => !v)}
                        aria-label={t.mergeHelpLabel}
                        title={t.mergeHelpLabel}
                        className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-[#a88233] bg-[#fdf7e7] text-[11px] font-bold leading-none text-[#7a5410] transition hover:bg-[#f7e9c2]"
                      >
                        ?
                      </button>
                    </div>
                    {showMergeHelp && (
                      <p className="m-0 rounded-lg border border-[#d6e5e7] bg-[#f5fafa] px-3.5 py-2.5 text-xs leading-relaxed text-[#29414e]">
                        {t.mergeHelpBody}
                      </p>
                    )}
                    {showMerge && !(savedPlaque && existingToken === savedPlaque.token) && (
                      <input
                        type="text"
                        value={existingToken}
                        onChange={(e) => setExistingToken(e.target.value)}
                        placeholder={t.mergePlaceholder}
                        className="w-full rounded-lg border border-[#b9cfd2] bg-[#f8fbfb] px-3.5 py-2.5 font-mono text-xs text-[#0b1826] placeholder:text-[#6f8793] outline-none focus:border-[#9e741f] focus:bg-white"
                      />
                    )}
                  </div>
                </>
              )}

              {error && (
                <div className="rounded-lg border border-[#e3a3a3] bg-[#fdf2f2] px-3.5 py-2.5 text-sm font-medium text-[#9b1c1c]">
                  {error}
                </div>
              )}

              <div className="flex justify-center">
                <TurnstileWidget
                  language={language}
                  onToken={setTurnstileToken}
                  resetSignal={turnstileReset}
                />
              </div>

              <button
                type="submit"
                disabled={busy || claimBusy}
                className="w-full cursor-pointer rounded-xl bg-[#0f2438] px-4 py-3 text-sm font-semibold text-[#f7de9c] shadow-xs transition hover:bg-[#173552] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? t.working : mode === "redeem" ? t.submitRedeem : t.submitRecover}
              </button>
            </form>

            {/* Result Card — Solid Deep Jewel Navy for High Contrast & Collectible Feel */}
            {result && (
              <div
                ref={resultRef}
                className="scroll-mt-24 space-y-4 rounded-2xl border border-[#b8923f] bg-[#0c1b2c] p-6 text-[#f2f6f7] shadow-lg"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 pb-3.5">
                  <h2 className="m-0 font-[var(--font-title)] text-lg font-semibold text-[#f8df9b]">
                    {t.resultTitle}
                  </h2>
                  <span className="rounded-full border border-[#d7b35b]/60 bg-[#d7b35b]/15 px-3 py-0.5 font-mono text-xs font-semibold text-[#f8df9b]">
                    {result.holder.id}
                  </span>
                </div>

                <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium text-[#9eb4c0]">{t.resultHolder}</dt>
                    <dd className="mt-1 ml-0 text-base font-semibold text-white">
                      {result.holder.name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[#9eb4c0]">{t.resultSerial}</dt>
                    <dd className="mt-1 ml-0 font-mono text-base font-semibold text-white">
                      {result.holder.id}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#9eb4c0]">{t.resultBadges}</div>
                  <div className="flex flex-wrap gap-2">
                    {result.holder.badges.map((bid) => {
                      const ed = formatEdition(result.holder.editions?.[bid]);
                      return (
                        <span
                          key={bid}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#d7b35b]/55 bg-[#d7b35b]/15 px-3 py-1 text-xs font-semibold text-[#fce5a6]"
                        >
                          <span>{resolveBadgeName(bid)}</span>
                          {ed && <span className="font-mono text-[#7ce6df]">{ed}</span>}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <textarea
                  readOnly
                  rows={3}
                  value={result.token}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full resize-none rounded-xl border border-white/15 bg-[#060f1a] p-3.5 font-mono text-xs leading-relaxed text-[#e8f1f5] outline-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={copyToken}
                    className="cursor-pointer rounded-lg bg-[#e2bc63] px-4 py-2 text-sm font-semibold text-[#0b1826] transition hover:bg-[#f2d07b]"
                  >
                    {copied ? t.copiedBtn : t.copyBtn}
                  </button>
                  <a
                    href={honorsPath(language)}
                    className="text-sm font-medium text-[#8be6df] hover:text-[#b6f3ee] hover:underline"
                  >
                    {t.wallLink} →
                  </a>
                </div>

                <p className="m-0 text-xs leading-relaxed text-[#b9ccd6]">{t.nextStep}</p>
                {result.holder.is_public && result.holder.wall_status === "pending" && (
                  <p className="m-0 rounded-lg border border-[#55b9bd]/45 bg-[#55b9bd]/15 px-3.5 py-2.5 text-xs leading-relaxed text-[#c6f5f2]">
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
