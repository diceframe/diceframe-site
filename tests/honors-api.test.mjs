// handleRedeem merge-path wall status tests (C1/C2).
//
// The worker talks to D1 through narrow query shapes, so this suite drives
// handleHonorsApi with a pattern-matched in-memory fake D1. The merge cases
// chain from a real first redeem so the existing_token carries a genuine
// server-signed credential, then assert the wall status in both the response
// payload and the fake DB, plus whether a review Issue was emitted.
import assert from "node:assert/strict";
import test from "node:test";
import { createHash, generateKeyPairSync } from "node:crypto";
import { handleHonorsApi } from "../src/honors/api.ts";


const { privateKey } = generateKeyPairSync("ed25519");
const BADGE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64url");

/** Mirrors the worker: codes are looked up by SHA-256 of the normalized code. */
const codeHash = (code) => createHash("sha256").update(code.trim().toUpperCase().replace(/\s+/g, "")).digest("hex");

/** A minimal fake D1 covering exactly the statements the redeem path issues. */
function createDb(seed = {}) {
  const codes = new Map(seed.codes || []);
  const holders = new Map(seed.holders || []);
  const editions = [...(seed.editions || [])];
  const claims = new Map();
  const terms = [...(seed.terms || [])];
  const selfClaims = new Map();
  let holderSeq = seed.holderSeq || 100;

  function exec(query, args) {
    if (query.startsWith("SELECT") && query.includes("FROM redemption_codes WHERE code_hash = ?")) {
      return { results: [codes.get(args[0])].filter(Boolean), meta: {} };
    }
    if (query.includes("FROM campaign_code_claims WHERE code_hash = ? AND claimant_hash = ?")) {
      const hit = claims.has(`${args[0]}|${args[1]}`);
      return { results: hit ? [{ claimant_hash: args[1] }] : [], meta: {} };
    }
    if (query.includes("FROM badge_holders WHERE holder_id = ? AND revoked = 0")) {
      const row = holders.get(args[0]);
      return { results: row && !row.revoked ? [row] : [], meta: {} };
    }
    if (query.includes("FROM badge_editions WHERE holder_id = ?")) {
        return { results: editions.filter((e) => e.holder_id === args[0]), meta: {} };
    }
    if (query.startsWith("UPDATE redemption_codes SET status = 'claimed'")) {
      const [holderId, now, hash] = args;
      const row = codes.get(hash);
      if (!row || row.status !== "unused") return { rows: [], meta: { changes: 0 } };
      Object.assign(row, { status: "claimed", used_count: 1, holder_id: holderId, claimed_at: now });
      return { rows: [], meta: { changes: 1 } };
    }
    if (query.includes("UPDATE redemption_codes SET used_count = used_count + 1")) {
      const [now, hash] = args;
      const row = codes.get(hash);
      if (!row) return { rows: [], meta: { changes: 0 } };
      const maxUses = row.max_uses ?? 1;
      if (maxUses !== 0 && row.used_count >= maxUses) return { rows: [], meta: { changes: 0 } };
      row.used_count += 1;
      if (maxUses > 0 && row.used_count >= maxUses) row.status = "claimed";
      row.claimed_at = now;
      return { rows: [], meta: { changes: 1 } };
    }
    if (query.startsWith("INSERT OR IGNORE INTO campaign_code_claims")) {
      claims.set(`${args[0]}|${args[1]}`, { claimed_at: args[2] });
      return { rows: [], meta: { changes: 1 } };
    }
    if (query.startsWith("UPDATE badge_holders SET display_name")) {
      const [displayName, badgesJson, isPublic, wallStatus, updatedAt, holderId] = args;
      const row = holders.get(holderId);
      if (!row) return { rows: [], meta: { changes: 0 } };
      Object.assign(row, {
        display_name: displayName, badges_json: badgesJson,
        is_public: isPublic, wall_status: wallStatus, updated_at: updatedAt,
      });
      return { rows: [], meta: { changes: 1 } };
    }
    if (query.startsWith("INSERT INTO badge_holders")) {
      // (holder_id, display_name, badges_json, is_public, wall_status, issued_at, updated_at)
      const [tempId, displayName, badgesJson, isPublic, wallStatus, issuedAt, updatedAt] = args;
      const seq = ++holderSeq;
      holders.set(tempId, {
        seq, holder_id: tempId, display_name: displayName, badges_json: badgesJson,
        is_public: isPublic, wall_status: wallStatus, revoked: 0, issued_at: issuedAt, updated_at: updatedAt,
      });
      return { rows: [], meta: { changes: 1, last_row_id: seq } };
    }
    if (query.startsWith("UPDATE badge_holders SET holder_id = ? WHERE seq = ?")) {
      const [holderId, seq] = args;
      const entry = [...holders.entries()].find(([, row]) => row.seq === seq);
      if (!entry) return { rows: [], meta: { changes: 0 } };
      const [tempId, row] = entry;
      row.holder_id = holderId;
      holders.delete(tempId);
      holders.set(holderId, row);
      return { rows: [], meta: { changes: 1 } };
    }
    if (query.includes("SELECT COALESCE(MAX(edition_no)")) {
      const max = editions
        .filter((e) => e.badge_id === args[0])
        .reduce((acc, e) => Math.max(acc, e.edition_no), 0);
      return { results: [{ max_ed: max }], meta: {} };
    }
    if (query.startsWith("INSERT INTO badge_editions")) {
      const [badgeId, holderId, editionNo, awardedAt] = args;
      editions.push({ badge_id: badgeId, holder_id: holderId, edition_no: editionNo, awarded_at: awardedAt });
      return { rows: [], meta: { changes: 1 } };
    }
    if (query.startsWith("SELECT holder_id, display_name, badges_json")) {
      const approved = [...holders.values()].filter(
        (h) => h.is_public === 1 && h.wall_status === "approved" && !h.revoked
          && editions.some((e) => e.holder_id === h.holder_id),
      );
      const [, , , limitArg, offsetArg] = args;
      const page = approved
        .sort((a, b) => b.seq - a.seq)
        .slice(Number(offsetArg), Number(offsetArg) + Number(limitArg));
      return { results: page.map((h) => ({ holder_id: h.holder_id, display_name: h.display_name, badges_json: h.badges_json })), meta: {} };
    }
    if (query.startsWith("SELECT COUNT(*) AS total FROM badge_holders")) {
      // Approved holders on the wall: public, approved, alive, holding at least
      // one edition (the counter/NOT IN variant is approximated by the same rule).
      const approved = [...holders.values()].filter(
        (h) => h.is_public === 1 && h.wall_status === "approved" && !h.revoked
          && editions.some((e) => e.holder_id === h.holder_id),
      );
      return { results: [{ total: approved.length }], meta: {} };
    }
    if (query.startsWith("SELECT holder_id FROM badge_holders WHERE revoked = 1")) {
      return { results: [...holders.values()].filter((h) => h.revoked).map((h) => ({ holder_id: h.holder_id })), meta: {} };
    }
    if (query.startsWith("SELECT term, kind FROM honors_blocked_terms")) {
      return { results: terms, meta: {} };
    }
    if (query.startsWith("UPDATE badge_holders SET flagged = ? WHERE holder_id = ?")) {
      const row = holders.get(args[1]);
      if (!row) return { rows: [], meta: { changes: 0 } };
      row.flagged = args[0];
      return { rows: [], meta: { changes: 1 } };
    }
    // Only the pre-check; the code-minting INSERT contains the same subquery.
    if (query.startsWith("SELECT 1 FROM honors_self_claims WHERE claimant_hash = ? AND badge_id = ?")) {
      const hit = selfClaims.has(`${args[0]}|${args[1]}`);
      return { results: hit ? [{ 1: 1 }] : [], meta: {} };
    }
    if (query.startsWith("INSERT INTO honors_self_claims")) {
      // ... SELECT ?, ?, ? WHERE ? = 0 OR (SELECT COUNT(*) ... WHERE badge_id = ?) < ?
      const [claimant, badgeId, stamp, cap] = args;
      if (selfClaims.has(`${claimant}|${badgeId}`)) {
        throw new Error("UNIQUE constraint failed: honors_self_claims.claimant_hash, honors_self_claims.badge_id");
      }
      const taken = [...selfClaims.values()].filter((claim) => claim.badge_id === badgeId).length;
      if (cap !== 0 && taken >= cap) return { rows: [], meta: { changes: 0 } };
      selfClaims.set(`${claimant}|${badgeId}`, { badge_id: badgeId, created_at: stamp });
      return { rows: [], meta: { changes: 1 } };
    }
    if (query.startsWith("INSERT INTO redemption_codes") && query.includes("WHERE EXISTS")) {
      const [hash, badgesJson, createdAt, claimant, badgeId, stamp] = args;
      const claim = selfClaims.get(`${claimant}|${badgeId}`);
      if (!claim || claim.created_at !== stamp) return { rows: [], meta: { changes: 0 } };
      codes.set(hash, {
        code_hash: hash, badge_ids_json: badgesJson, batch: "self_claim",
        status: "unused", holder_id: null, claimed_at: null, max_uses: 1, used_count: 0,
        expires_at: null, created_at: createdAt,
      });
      return { rows: [], meta: { changes: 1 } };
    }
    throw new Error(`unhandled statement: ${query}`);
  }

  return {
    codes, holders, editions, claims, terms, selfClaims,
    prepare(query) {
      let args = [];
      return {
        bind(...values) {
          args = values;
          return this;
        },
        async first() {
          const { results } = exec(query, args);
          return results[0] ?? null;
        },
        async all() {
          return exec(query, args);
        },
        async run() {
          return exec(query, args);
        },
      };
    },
    // A D1 batch runs its statements in order inside one transaction. The
    // statements used in batches never write before they can fail, so running
    // them in sequence and letting an error abort is a faithful stand-in.
    async batch(statements) {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  };
}

function makeEnv(db, overrides = {}) {
  return {
    ...overrides,
    HONORS_DB: db,
    BADGE_PRIVATE_KEY,
    GITHUB_REVIEW_REPO: "diceframe/honors-ops",
    GITHUB_REVIEW_TOKEN: "test-token",
    TURNSTILE_SECRET: "test-secret",
    TURNSTILE_HOSTNAMES: "diceframe.com",
  };
}

function makeCtx() {
  const pending = [];
  return {
    ctx: { waitUntil: (p) => pending.push(p) },
    async drained() {
      await Promise.all(pending);
    },
  };
}

function redeem(body) {
  return new Request("https://diceframe.com/badge/api/redeem", {
    method: "POST",
    body: JSON.stringify({ turnstile_token: "test-token", ...body }),
  });
}

function personalCode(db, code, badges = ["pioneer"]) {
  const hash = codeHash(code);
  db.codes.set(hash, {
    code_hash: hash, badge_ids_json: JSON.stringify(badges), batch: "default",
    status: "unused", holder_id: null, claimed_at: null, max_uses: 1, used_count: 0, expires_at: null,
  });
}

function campaignCode(db, code, badges = ["voyage_mark"], { maxUses = 0, usedCount = 0 } = {}) {
  const hash = codeHash(code);
  db.codes.set(hash, {
    code_hash: hash, badge_ids_json: JSON.stringify(badges), batch: "campaign",
    status: "unused", holder_id: null, claimed_at: null, max_uses: maxUses, used_count: usedCount, expires_at: null,
  });
}

/** Runs a self-claim as if it came from `ip`. Only Turnstile is answered. */
async function claimWith(db, envOverrides = {}, ip = "203.0.113.7") {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ success: true, action: "honors_submit", hostname: "diceframe.com" }),
      { status: 200 },
    );
  try {
    const response = await handleHonorsApi(
      new Request("https://diceframe.com/badge/api/claim", {
        method: "POST",
        headers: { "CF-Connecting-IP": ip },
        body: JSON.stringify({ turnstile_token: "test-token" }),
      }),
      makeEnv(db, envOverrides),
    );
    return { response, body: await response.json() };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

/** Runs a redeem while recording the review-Issue fetches the handler emits. */
async function redeemWith(db, body) {
  const notifications = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("challenges.cloudflare.com/turnstile/v0/siteverify")) {
      return new Response(
        JSON.stringify({ success: true, action: "honors_submit", hostname: "diceframe.com" }),
        { status: 200 },
      );
    }
    notifications.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true }), { status: 201 });
  };
  const { ctx, drained } = makeCtx();
  try {
    const response = await handleHonorsApi(redeem(body), makeEnv(db), ctx);
    await drained();
    return { response, body: await response.json(), notifications };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

/** First redeem with a personal code to obtain a genuine signed token. */
async function redeemInitialPlaque(db, { name = "旧署名", isPublic = true } = {}) {
  personalCode(db, "INITIAL01");
  const { body } = await redeemWith(db, {
    code: "INITIAL01", display_name: name, is_public: isPublic,
  });
  assert.equal(body.ok, true, JSON.stringify(body));
  return body.token;
}

test("campaign merge with an approved plaque and a renamed holder re-enters review", async () => {
  const db = createDb();
  const token = await redeemInitialPlaque(db);
  db.holders.get("DF-0101").wall_status = "approved"; // organizer approved meanwhile
  campaignCode(db, "CAMPAIGN1");

  const { body, notifications } = await redeemWith(db, {
    code: "CAMPAIGN1", display_name: "新署名", existing_token: token,
  });

  assert.equal(body.ok, true, JSON.stringify(body));
  assert.equal(body.holder.wall_status, "pending");
  // C2: the response reflects the real post-redeem state.
  assert.equal(body.holder.is_public, true);
  assert.equal(db.holders.get("DF-0101").wall_status, "pending");
  assert.equal(notifications.length, 1);
  assert.ok(notifications[0].url.includes("diceframe/honors-ops"));
  assert.ok(notifications[0].body.title.includes("DF-0101"));
});

test("campaign merge while pending and renamed keeps pending and notifies again", async () => {
  const db = createDb();
  const token = await redeemInitialPlaque(db); // fresh personal plaque is pending
  assert.equal(db.holders.get("DF-0101").wall_status, "pending");
  campaignCode(db, "CAMPAIGN1");

  const { body, notifications } = await redeemWith(db, {
    code: "CAMPAIGN1", display_name: "新署名", existing_token: token,
  });

  assert.equal(body.holder.wall_status, "pending");
  assert.equal(notifications.length, 1);
});

test("campaign merge into a private plaque stays private without a review issue", async () => {
  const db = createDb();
  const token = await redeemInitialPlaque(db, { isPublic: false });
  assert.equal(db.holders.get("DF-0101").wall_status, "private");
  campaignCode(db, "CAMPAIGN1");

  const { body, notifications } = await redeemWith(db, {
    code: "CAMPAIGN1", display_name: "旧署名", is_public: false, existing_token: token,
  });

  assert.equal(body.holder.wall_status, "private");
  assert.equal(body.holder.is_public, false);
  assert.equal(notifications.length, 0);
});

test("personal-code merge with an approved plaque and unchanged name stays approved", async () => {
  const db = createDb({
    editions: [{ badge_id: "pioneer", holder_id: "DF-0009", edition_no: 4, awarded_at: 1764300000 }],
  });
  const token = await redeemInitialPlaque(db, { name: "同一署名" });
  db.holders.get("DF-0101").wall_status = "approved";
  personalCode(db, "PERSONAL1", ["chronicler"]);

  const { body, notifications } = await redeemWith(db, {
    code: "PERSONAL1", display_name: "同一署名", existing_token: token,
  });

  assert.equal(body.ok, true, JSON.stringify(body));
  assert.equal(body.holder.wall_status, "approved");
  assert.equal(body.holder.is_public, true);
  assert.equal(notifications.length, 0);
  assert.equal(db.holders.get("DF-0101").wall_status, "approved");
  // Serials are per badge: pioneer continues after the pre-seeded #4.
  const serials = db.editions
    .filter((e) => e.holder_id === "DF-0101")
    .map((e) => [e.badge_id, e.edition_no])
    .sort();
  assert.deepEqual(serials, [["chronicler", 1], ["pioneer", 5]]);
});

test("a hard wordlist term refuses the display name; a soft term only flags the holder", async () => {
  const db = createDb({ terms: [{ term: "冒充官方", kind: "hard" }, { term: "菜刀", kind: "soft" }] });
  personalCode(db, "HARD000001");
  const refused = await redeemWith(db, { code: "HARD000001", display_name: "我是冒充官方", is_public: true });
  assert.equal(refused.response.status, 400);
  assert.equal(refused.body.code, "name_not_allowed");
  assert.equal(db.holders.size, 0);
  // A refused name never consumes the code.
  assert.equal(db.codes.get(codeHash("HARD000001")).status, "unused");

  personalCode(db, "SOFT000001");
  // Zero-width characters inside the term are folded away before matching.
  const flagged = await redeemWith(db, { code: "SOFT000001", display_name: "卖​菜​刀的", is_public: true });
  assert.equal(flagged.body.ok, true, JSON.stringify(flagged.body));
  const holder = db.holders.get(flagged.body.holder.id);
  assert.equal(holder.flagged, 1);
  assert.equal(holder.wall_status, "pending");
  assert.equal(flagged.notifications.length, 1);
});

test("without a wordlist the moderation step stays quiet and redeem still works", async () => {
  const db = createDb();
  const token = await redeemInitialPlaque(db, { name: "普通署名" });
  assert.match(token, /^DFB1\./);
  assert.equal(db.holders.get("DF-0101").flagged, 0);
});

test("an open self-claim is advertised as a codeless campaign in the wall response", async () => {
  const db = createDb();
  const res = await claimWith(db, { SELF_CLAIM_BADGE: "pioneer" }, "203.0.113.7");
  assert.equal(res.body.ok, true);

  const wallResponse = await handleHonorsApi(
    new Request("https://diceframe.com/badge/api/honors?limit=1"),
    makeEnv(db, { SELF_CLAIM_BADGE: "pioneer", SELF_CLAIM_UNTIL: "1798761599" }),
  );
  const wall = await wallResponse.json();
  const claimCampaigns = wall.campaigns.filter((c) => c.claim);
  assert.equal(claimCampaigns.length, 1);
  const claimCampaign = claimCampaigns[0];
  assert.equal(claimCampaign.slug, "self_claim_pioneer");
  assert.equal(claimCampaign.badge_id, "pioneer");
  assert.equal(claimCampaign.code, "");
  assert.equal(claimCampaign.title_zh.includes("限时领取"), true);
  assert.ok(claimCampaign.expires_at > 0);
  // Code campaigns are untouched and stay distinguishable from the claim one.
  assert.equal(wall.campaigns.some((c) => c.claim && c.code !== ""), false);
});
test("self-claim is closed until configured, then issues one code per address within the cap", async () => {
  const db = createDb();
  const disabled = await claimWith(db, {}, "203.0.113.7");
  assert.equal(disabled.response.status, 403);
  assert.equal(disabled.body.code, "claim_disabled");

  const env = { SELF_CLAIM_BADGE: "pioneer", SELF_CLAIM_CAP: "2" };
  const first = await claimWith(db, env, "203.0.113.7");
  assert.equal(first.body.ok, true, JSON.stringify(first.body));
  assert.match(first.body.code, /^DF-[A-Z0-9]{16}$/);
  const issued = db.codes.get(codeHash(first.body.code));
  assert.equal(issued.batch, "self_claim");
  // The claim window never expires a code that was already issued.
  assert.equal(issued.expires_at, null);

  const again = await claimWith(db, env, "203.0.113.7");
  assert.equal(again.response.status, 409);
  assert.equal(again.body.code, "already_claimed");

  const second = await claimWith(db, env, "203.0.113.8");
  assert.equal(second.body.ok, true, JSON.stringify(second.body));
  const third = await claimWith(db, env, "203.0.113.9");
  assert.equal(third.response.status, 409);
  assert.equal(third.body.code, "claim_full");
  assert.equal(db.codes.size, 2);
  assert.equal(db.selfClaims.size, 2);
});
