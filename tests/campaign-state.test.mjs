// Browser-side honors state: privacy round-trips, campaign-only history and
// the self-claim secret that lets a lost code response be re-fetched.
import assert from "node:assert/strict";
import test from "node:test";

class MemoryStorage {
  #map = new Map();
  failWrites = false;

  getItem(key) {
    return this.#map.has(key) ? this.#map.get(key) : null;
  }

  setItem(key, value) {
    if (this.failWrites) throw new Error("storage full");
    this.#map.set(String(key), String(value));
  }

  removeItem(key) {
    this.#map.delete(key);
  }

  clear() {
    this.#map.clear();
  }
}

const storage = new MemoryStorage();
globalThis.window = { localStorage: storage };

const {
  clearPendingRedeem,
  fingerprintRedeemCode,
  readPendingRedeem,
  writePendingRedeem,
  readSavedPlaque,
  writeSavedPlaque,
  readCampaignClaimState,
  rememberClaimedCampaignCode,
  rememberStarUnlocked,
  pruneClaimedCampaignCodes,
  readOrCreateSelfClaimSecret,
  writeSelfClaimSecret,
  isCampaignClaimed,
} = await import("../src/honors/campaignState.ts");
const { isStarCampaign, STAR_BADGE_ID } = await import("../src/config/honors.ts");
const { displayedPrivacy, privacySubmission } = await import("../src/honors/privacy.ts");

test("a saved plaque round-trips its privacy state", () => {
  storage.clear();
  writeSavedPlaque({
    token: "DFB1.a.b",
    id: "DF-0001",
    name: "测试",
    badges: ["pioneer"],
    is_public: false,
    wall_status: "private",
  });
  const saved = readSavedPlaque();
  assert.equal(saved?.is_public, false);
  assert.equal(saved?.wall_status, "private");
});

test("pruning the campaign history drops personal codes and keeps live campaigns", () => {
  storage.clear();
  rememberClaimedCampaignCode("DF-PERSONAL-CODE");
  rememberClaimedCampaignCode(" DF-campaign-1 ");
  pruneClaimedCampaignCodes(["df-campaign-1"]);
  const state = readCampaignClaimState();
  assert.deepEqual([...state.claimedCodes], ["DF-CAMPAIGN-1"]);
});

test("a badge award still marks a campaign as claimed after pruning", () => {
  storage.clear();
  writeSavedPlaque({
    token: "DFB1.a.b",
    id: "DF-0001",
    name: "测试",
    badges: ["pioneer"],
  });
  const campaign = { slug: "p", code: "DF-CAMPAIGN-2", badge_id: "pioneer", badge_ids: ["pioneer"] };
  assert.equal(isCampaignClaimed(campaign, readCampaignClaimState()), true);
});

test("the self-claim secret is stable per badge and persisted", () => {
  storage.clear();
  const first = readOrCreateSelfClaimSecret("pioneer");
  assert.match(first, /^[A-Za-z0-9_-]{16,128}$/);
  assert.equal(readOrCreateSelfClaimSecret("pioneer"), first);
  assert.notEqual(readOrCreateSelfClaimSecret("voyage_mark"), first);
  writeSelfClaimSecret("pioneer", "claim-secret-aaaaaaaaaaaaaaaa");
  assert.equal(readOrCreateSelfClaimSecret("pioneer"), "claim-secret-aaaaaaaaaaaaaaaa");
});

test("a cached privacy value is never submitted without an explicit choice", () => {
  // The checkbox shows the server's last value for both states...
  assert.equal(displayedPrivacy(null, true), true);
  assert.equal(displayedPrivacy(null, false), false);
  assert.equal(displayedPrivacy(null, null), true);
  // ...but only an interaction produces an `is_public` field. A stale cached
  // `true` on this device cannot republish a plaque made private elsewhere.
  assert.deepEqual(privacySubmission(null), {});
  assert.deepEqual(privacySubmission(true), { is_public: true });
  assert.deepEqual(privacySubmission(false), { is_public: false });
});

test("a pending redeem id is stored without the plaintext code and expires", async () => {
  storage.clear();
  const hash = await fingerprintRedeemCode("  df-abc 123 ");
  assert.match(hash, /^[0-9a-f]{64}$/);
  // The server normalizes case and whitespace, so the fingerprint must too.
  assert.equal(await fingerprintRedeemCode("DF-ABC123"), hash);
  assert.notEqual(await fingerprintRedeemCode("DF-ABC124"), hash);

  writePendingRedeem("op-pending-0001", hash);
  const pending = readPendingRedeem(hash);
  assert.equal(pending?.id, "op-pending-0001");
  assert.equal(pending?.code_hash, hash);
  const raw = storage.getItem("diceframe:honors:pendingRedeem");
  assert.equal(raw.includes("DF-ABC123"), false);
  assert.equal(raw.includes("df-abc"), false);
  writePendingRedeem("op-pending-0002", await fingerprintRedeemCode("DF-OTHER"));

  // Stale operations are ignored instead of replaying an ancient request.
  assert.equal(readPendingRedeem(hash, Date.now() + 8 * 24 * 60 * 60 * 1000), null);
  clearPendingRedeem();
  assert.equal(readPendingRedeem(hash), null);
});

test("pending redeem ids are per code and clearing one keeps the others", async () => {
  storage.clear();
  const hashA = await fingerprintRedeemCode("DF-CODE-A");
  const hashB = await fingerprintRedeemCode("DF-CODE-B");
  writePendingRedeem("op-multi-0001", hashA);
  writePendingRedeem("op-multi-0002", hashB);

  assert.equal(readPendingRedeem(hashA)?.id, "op-multi-0001");
  assert.equal(readPendingRedeem(hashB)?.id, "op-multi-0002");

  clearPendingRedeem(hashA);
  assert.equal(readPendingRedeem(hashA), null);
  assert.equal(readPendingRedeem(hashB)?.id, "op-multi-0002");

  // A record written by the previous single-slot build is still readable.
  storage.clear();
  storage.setItem(
    "diceframe:honors:pendingRedeem",
    JSON.stringify({ id: "op-legacy-0001", code_hash: hashA, created_at: Date.now() }),
  );
  assert.equal(readPendingRedeem(hashA)?.id, "op-legacy-0001");
});

test("a failed credential save reports failure", () => {
  storage.clear();
  storage.failWrites = true;
  assert.equal(
    writeSavedPlaque({ token: "DFB1.a.b", id: "DF-0001", name: "测试" }),
    false,
  );
  storage.failWrites = false;
  assert.equal(
    writeSavedPlaque({ token: "DFB1.a.b", id: "DF-0001", name: "测试" }),
    true,
  );
});

test("GitHub Star campaigns are recognized and unlock state persists per slug", () => {
  storage.clear();
  const starCampaign = {
    slug: "github_star",
    badge_id: STAR_BADGE_ID,
    badge_ids: [STAR_BADGE_ID],
    code: "DF-STAR-DICEFRAME",
    title_zh: "点亮 Star 领勋章",
    title_en: "Star on GitHub",
    summary_zh: "",
    summary_en: "",
    expires_at: null,
  };
  const regularCampaign = {
    ...starCampaign,
    slug: "voyage_launch",
    badge_id: "voyage_mark",
    badge_ids: ["voyage_mark"],
  };
  assert.equal(isStarCampaign(starCampaign), true);
  assert.equal(isStarCampaign(regularCampaign), false);
  assert.equal(readCampaignClaimState().starUnlockedSlugs.has("github_star"), false);

  const next = rememberStarUnlocked("github_star");
  assert.equal(next.starUnlockedSlugs.has("github_star"), true);
  assert.equal(readCampaignClaimState().starUnlockedSlugs.has("github_star"), true);
});