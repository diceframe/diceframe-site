// Browser-side honors state: privacy round-trips, campaign-only history and
// the self-claim secret that lets a lost code response be re-fetched.
import assert from "node:assert/strict";
import test from "node:test";

class MemoryStorage {
  #map = new Map();

  getItem(key) {
    return this.#map.has(key) ? this.#map.get(key) : null;
  }

  setItem(key, value) {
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
  readSavedPlaque,
  writeSavedPlaque,
  readCampaignClaimState,
  rememberClaimedCampaignCode,
  pruneClaimedCampaignCodes,
  readOrCreateSelfClaimSecret,
  writeSelfClaimSecret,
  isCampaignClaimed,
} = await import("../src/honors/campaignState.ts");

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