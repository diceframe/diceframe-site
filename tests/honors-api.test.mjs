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
  const ops = new Map();
  const reviewOutbox = new Map();
  const claimSecrets = [];
  let holderSeq = seed.holderSeq || 100;
  let beforeBatch = null;

  const opMatches = (opId, opToken) => {
    const op = ops.get(opId);
    return Boolean(op && op.op_token === opToken);
  };

  const parseBadges = (raw) => {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  const maxEdition = (badgeId) =>
    editions
      .filter((e) => e.badge_id === badgeId)
      .reduce((acc, e) => Math.max(acc, e.edition_no), 0);

  function exec(query, args) {
    // This fake models a pre-H03A database (no review task/outbox columns);
    // the real probe reports the missing schema, which is the only condition
    // the worker is allowed to treat as "tasks unsupported".
    if (query.includes("AS outbox_task_id")) {
      throw new Error("no such table: honors_review_tasks");
    }
    if (query.startsWith("SELECT code_hash, badge_ids_json, batch, status, holder_id, claimed_at, max_uses, used_count, expires_at FROM redemption_codes WHERE code_hash = ?")) {
      return { results: [codes.get(args[0])].filter(Boolean), meta: {} };
    }
    if (query.startsWith("SELECT status, max_uses, used_count FROM redemption_codes WHERE code_hash = ?")) {
      const row = codes.get(args[0]);
      return {
        results: row ? [{ status: row.status, max_uses: row.max_uses ?? 1, used_count: row.used_count ?? 0 }] : [],
        meta: {},
      };
    }
    if (query.startsWith("SELECT status FROM redemption_codes WHERE code_hash = ?")) {
      const row = codes.get(args[0]);
      return { results: row ? [{ status: row.status }] : [], meta: {} };
    }
    if (query.includes("FROM campaign_code_claims WHERE code_hash = ? AND claimant_hash = ?")) {
      const hit = claims.has(`${args[0]}|${args[1]}`);
      return { results: hit ? [{ claimant_hash: args[1] }] : [], meta: {} };
    }
    if (query.startsWith("SELECT") && query.includes("FROM honors_redeem_ops WHERE op_id = ?")) {
      const op = ops.get(args[0]);
      return { results: op ? [op] : [], meta: {} };
    }
    if (query.startsWith("INSERT INTO honors_redeem_ops")) {
      const multi = query.includes("campaign_code_claims");
      const [opId, opToken, codeHash, holderId, now] = args;
      const code = codes.get(codeHash);
      let allowed = false;
      if (code) {
        if (multi) {
          const claimant = args[args.length - 1];
          const maxUses = code.max_uses ?? 1;
          allowed =
            code.status !== "disabled" &&
            (maxUses === 0 || (code.used_count ?? 0) < maxUses) &&
            !claims.has(`${codeHash}|${claimant}`);
        } else {
          allowed = code.status === "unused";
        }
      }
      if (!allowed) return { results: [], meta: { changes: 0 } };
      if (ops.has(opId)) throw new Error("UNIQUE constraint failed: honors_redeem_ops.op_id");
      ops.set(opId, { op_id: opId, op_token: opToken, code_hash: codeHash, holder_id: holderId, created_at: now });
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("INSERT INTO campaign_code_claims")) {
      const [codeHash, claimant, now, opId, opToken] = args;
      if (!opMatches(opId, opToken)) return { results: [], meta: { changes: 0 } };
      if (claims.has(`${codeHash}|${claimant}`)) {
        throw new Error("UNIQUE constraint failed: campaign_code_claims.code_hash, campaign_code_claims.claimant_hash");
      }
      claims.set(`${codeHash}|${claimant}`, { claimed_at: now });
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("UPDATE badge_holders SET display_name = ?, badges_json = (")) {
      const [displayName, badgesJson, requestedPublic, , , now, holderId, opId, opToken] = args;
      const row = holders.get(holderId);
      if (!row || !opMatches(opId, opToken)) return { results: [], meta: { changes: 0 } };
      const merged = [...new Set([...parseBadges(row.badges_json), ...parseBadges(badgesJson)])].sort();
      const targetPublic = requestedPublic === null ? row.is_public : requestedPublic;
      const unchangedApproved = row.wall_status === "approved" && row.display_name === displayName;
      row.display_name = displayName;
      row.badges_json = JSON.stringify(merged);
      row.is_public = targetPublic;
      row.wall_status = targetPublic === 0 ? "private" : unchangedApproved ? "approved" : "pending";
      row.updated_at = now;
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("INSERT INTO badge_holders (seq, holder_id")) {
      const [seq, holderId, displayName, badgesJson, isPublic, wallStatus, issuedAt, updatedAt, opId, opToken] = args;
      if (!opMatches(opId, opToken)) return { results: [], meta: { changes: 0 } };
      if (holders.has(holderId) || [...holders.values()].some((row) => row.seq === seq)) {
        throw new Error("UNIQUE constraint failed: badge_holders.holder_id");
      }
      holders.set(holderId, {
        seq,
        holder_id: holderId,
        display_name: displayName,
        badges_json: badgesJson,
        is_public: isPublic,
        wall_status: wallStatus,
        flagged: 0,
        revoked: 0,
        issued_at: issuedAt,
        updated_at: updatedAt,
      });
      holderSeq = Math.max(holderSeq, seq);
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("UPDATE redemption_codes SET used_count = used_count + 1")) {
      const [now, hash, opId, opToken] = args;
      const row = codes.get(hash);
      if (!row || !opMatches(opId, opToken)) return { results: [], meta: { changes: 0 } };
      const maxUses = row.max_uses ?? 1;
      if (row.status === "disabled" || (maxUses > 0 && (row.used_count ?? 0) >= maxUses)) {
        return { results: [], meta: { changes: 0 } };
      }
      row.used_count = (row.used_count ?? 0) + 1;
      if (maxUses > 0 && row.used_count >= maxUses) row.status = "claimed";
      row.claimed_at = now;
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("UPDATE redemption_codes SET status = 'claimed', used_count = 1, holder_id = ?")) {
      const [holderId, now, hash, opId, opToken] = args;
      const row = codes.get(hash);
      if (!row || !opMatches(opId, opToken) || row.status !== "unused") {
        return { results: [], meta: { changes: 0 } };
      }
      Object.assign(row, { status: "claimed", used_count: 1, holder_id: holderId, claimed_at: now });
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("INSERT INTO badge_editions") && query.includes("WHERE EXISTS")) {
      const [badgeId, holderId, , now, opId, opToken] = args;
      if (!opMatches(opId, opToken)) return { results: [], meta: { changes: 0 } };
      if (editions.some((e) => e.badge_id === badgeId && e.holder_id === holderId)) {
        return { results: [], meta: { changes: 0 } };
      }
      editions.push({ badge_id: badgeId, holder_id: holderId, edition_no: maxEdition(badgeId) + 1, awarded_at: now });
      return { results: [], meta: { changes: 1 } };
    }
    if (query.includes("SELECT COALESCE((SELECT seq FROM sqlite_sequence")) {
      const max = [...holders.values()].reduce((acc, row) => Math.max(acc, row.seq), holderSeq);
      return { results: [{ last_seq: holderSeq, max_seq: max }], meta: {} };
    }
    if (query.includes("SELECT COALESCE(MAX(edition_no)")) {
      return { results: [{ max_ed: maxEdition(args[0]) }], meta: {} };
    }
    if (query.startsWith("INSERT INTO badge_editions")) {
      const [badgeId, holderId, editionNo, awardedAt] = args;
      if (editions.some((e) => e.badge_id === badgeId && e.edition_no === editionNo)) {
        throw new Error("UNIQUE constraint failed: badge_editions.badge_id, badge_editions.edition_no");
      }
      editions.push({ badge_id: badgeId, holder_id: holderId, edition_no: editionNo, awarded_at: awardedAt });
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("SELECT badge_id, edition_no FROM badge_editions WHERE holder_id = ?")) {
      return {
        results: editions
          .filter((e) => e.holder_id === args[0])
          .map((e) => ({ badge_id: e.badge_id, edition_no: e.edition_no })),
        meta: {},
      };
    }
    if (query.includes("FROM badge_holders WHERE holder_id = ?")) {
      const row = holders.get(args[0]);
      const wantAlive = query.includes("revoked = 0");
      return { results: row && (!wantAlive || !row.revoked) ? [row] : [], meta: {} };
    }
    if (query.includes("SELECT e.badge_id, COUNT(*) AS cnt")) {
      const out = [];
      for (const badgeId of args) {
        const cnt = editions.filter((e) => e.badge_id === badgeId && !holders.get(e.holder_id)?.revoked).length;
        if (cnt > 0) out.push({ badge_id: badgeId, cnt });
      }
      return { results: out, meta: {} };
    }
    if (query.includes("FROM honors_campaigns")) {
      return { results: [], meta: {} };
    }
    if (query.startsWith("SELECT holder_id, display_name, badges_json")) {
      const approved = [...holders.values()].filter(
        (h) =>
          h.is_public === 1 &&
          h.wall_status === "approved" &&
          !h.revoked &&
          editions.some((e) => e.holder_id === h.holder_id),
      );
      const [, , , limitArg, offsetArg] = args;
      const page = approved
        .sort((a, b) => b.seq - a.seq)
        .slice(Number(offsetArg), Number(offsetArg) + Number(limitArg));
      return {
        results: page.map((h) => ({ holder_id: h.holder_id, display_name: h.display_name, badges_json: h.badges_json })),
        meta: {},
      };
    }
    if (query.startsWith("SELECT COUNT(*) AS total FROM badge_holders")) {
      const approved = [...holders.values()].filter(
        (h) =>
          h.is_public === 1 &&
          h.wall_status === "approved" &&
          !h.revoked &&
          editions.some((e) => e.holder_id === h.holder_id),
      );
      return { results: [{ total: approved.length }], meta: {} };
    }
    if (query.startsWith("SELECT holder_id FROM badge_holders WHERE revoked = 1")) {
      return {
        results: [...holders.values()].filter((h) => h.revoked).map((h) => ({ holder_id: h.holder_id })),
        meta: {},
      };
    }
    if (query.startsWith("SELECT term, kind FROM honors_blocked_terms")) {
      return { results: terms, meta: {} };
    }
    if (query.startsWith("SELECT flagged FROM badge_holders LIMIT 1")) {
      return { results: [], meta: {} };
    }
    if (query.startsWith("UPDATE badge_holders SET flagged = CASE WHEN ? = 1")) {
      const [flag, holderId, opId, opToken] = args;
      if (args.length > 2 && !opMatches(opId, opToken)) return { results: [], meta: { changes: 0 } };
      const row = holders.get(holderId);
      if (!row) return { results: [], meta: { changes: 0 } };
      // Sticky: the real SQL never clears an existing flag.
      row.flagged = flag === 1 ? 1 : (row.flagged ?? 0);
      return { results: [], meta: { changes: 1 } };
    }
    // Only the pre-check; the code-minting INSERT contains the same subquery.
    if (query.startsWith("SELECT 1 FROM honors_self_claims WHERE claimant_hash = ? AND badge_id = ?")) {
      const hit = selfClaims.has(`${args[0]}|${args[1]}`);
      return { results: hit ? [{ 1: 1 }] : [], meta: {} };
    }
    if (query.startsWith("SELECT badge_id, code_cipher, code_iv, secret_hash FROM honors_claim_secrets WHERE secret_hash = ?")) {
      return { results: claimSecrets.filter((s) => s.secret_hash === args[0]), meta: {} };
    }
    if (query.startsWith("INSERT INTO honors_self_claims")) {
      // ... SELECT ?, ?, ? WHERE ? = 0 OR (SELECT COUNT(*) ... WHERE badge_id = ?) < ?
      const [claimant, badgeId, stamp, cap] = args;
      if (selfClaims.has(`${claimant}|${badgeId}`)) {
        throw new Error("UNIQUE constraint failed: honors_self_claims.claimant_hash, honors_self_claims.badge_id");
      }
      const taken = [...selfClaims.values()].filter((claim) => claim.badge_id === badgeId).length;
      if (cap !== 0 && taken >= cap) return { results: [], meta: { changes: 0 } };
      selfClaims.set(`${claimant}|${badgeId}`, { badge_id: badgeId, created_at: stamp });
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("INSERT INTO redemption_codes") && query.includes("WHERE EXISTS")) {
      const [hash, badgesJson, createdAt, claimant, badgeId, stamp] = args;
      const claim = selfClaims.get(`${claimant}|${badgeId}`);
      if (!claim || claim.created_at !== stamp) return { results: [], meta: { changes: 0 } };
      codes.set(hash, {
        code_hash: hash,
        badge_ids_json: badgesJson,
        batch: "self_claim",
        status: "unused",
        holder_id: null,
        claimed_at: null,
        max_uses: 1,
        used_count: 0,
        expires_at: null,
        created_at: createdAt,
      });
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("INSERT INTO honors_claim_secrets")) {
      const [claimant, badgeId, secretHash, cipher, iv, createdAt, claimOwner, claimBadge, stamp] = args;
      const claim = selfClaims.get(`${claimOwner}|${claimBadge}`);
      if (!claim || claim.created_at !== stamp) return { results: [], meta: { changes: 0 } };
      if (claimSecrets.some((s) => s.secret_hash === secretHash)) {
        throw new Error("UNIQUE constraint failed: honors_claim_secrets.secret_hash");
      }
      claimSecrets.push({
        claimant_hash: claimant,
        badge_id: badgeId,
        secret_hash: secretHash,
        code_cipher: cipher,
        code_iv: iv,
        created_at: createdAt,
      });
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("INSERT INTO honors_review_outbox") && query.includes("SELECT")) {
      const [opId, batch, isUpdate, now, holderId, selfClaimFlag, guardOpId, guardToken] = args;
      if (!opMatches(guardOpId, guardToken)) return { results: [], meta: { changes: 0 } };
      const holder = holders.get(holderId);
      if (!holder || holder.wall_status !== "pending" || selfClaimFlag !== 0) {
        return { results: [], meta: { changes: 0 } };
      }
      reviewOutbox.set(opId, {
        op_id: opId,
        holder_id: holder.holder_id,
        display_name: holder.display_name,
        badges_json: holder.badges_json,
        batch,
        is_update: isUpdate,
        issued_at: holder.issued_at,
        created_at: now,
        attempts: 0,
        next_retry_at: 0,
        lease_until: 0,
      });
      return { results: [], meta: { changes: 1 } };
    }
    if (query.includes("FROM honors_review_outbox WHERE lease_until <= ?")) {
      const [now, now2, limit] = args;
      const rows = [...reviewOutbox.values()]
        .filter((row) => row.lease_until <= now && row.next_retry_at <= now2)
        .sort((a, b) => a.created_at - b.created_at)
        .slice(0, Number(limit))
        .map((row) => ({ op_id: row.op_id }));
      return { results: rows, meta: {} };
    }
    if (query.startsWith("SELECT") && query.includes("FROM honors_review_outbox WHERE op_id = ?")) {
      const row = reviewOutbox.get(args[0]);
      return { results: row ? [row] : [], meta: {} };
    }
    if (query.startsWith("UPDATE honors_review_outbox SET lease_until = ?, attempts = attempts + 1")) {
      const force = !query.includes("AND next_retry_at <= ?");
      const [lease, opId, now, now2] = args;
      const row = reviewOutbox.get(opId);
      if (!row || row.lease_until > now) return { results: [], meta: { changes: 0 } };
      if (!force && row.next_retry_at > now2) return { results: [], meta: { changes: 0 } };
      row.lease_until = lease;
      row.attempts += 1;
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("UPDATE honors_review_outbox SET lease_until = 0, next_retry_at = ?")) {
      const [next, opId] = args;
      const row = reviewOutbox.get(opId);
      if (!row) return { results: [], meta: { changes: 0 } };
      row.lease_until = 0;
      row.next_retry_at = next;
      return { results: [], meta: { changes: 1 } };
    }
    if (query.startsWith("DELETE FROM honors_review_outbox WHERE op_id = ?")) {
      const had = reviewOutbox.delete(args[0]);
      return { results: [], meta: { changes: had ? 1 : 0 } };
    }
    if (query.startsWith("INSERT OR REPLACE INTO honors_review_outbox")) {
      const [opId, holderId, displayName, badgesJson, batch, isUpdate, issuedAt, createdAt] = args;
      reviewOutbox.set(opId, {
        op_id: opId,
        holder_id: holderId,
        display_name: displayName,
        badges_json: badgesJson,
        batch,
        is_update: isUpdate,
        issued_at: issuedAt,
        created_at: createdAt,
      });
      return { results: [], meta: { changes: 1 } };
    }
    throw new Error(`unhandled statement: ${query}`);
  }

  return {
    codes,
    holders,
    editions,
    claims,
    terms,
    selfClaims,
    ops,
    reviewOutbox,
    claimSecrets,
    // Simulates another request committing between the handler's pre-checks
    // and its batch (used by the attempt-guard race test).
    setBeforeBatch(fn) {
      beforeBatch = fn;
    },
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
    // Like D1: a batch is one transaction, so a failed statement rolls back
    // every statement that ran before it.
    async batch(statements) {
      const backup = {
        codes: new Map([...codes].map(([key, value]) => [key, { ...value }])),
        holders: new Map([...holders].map(([key, value]) => [key, { ...value }])),
        editions: editions.map((e) => ({ ...e })),
        claims: new Map([...claims].map(([key, value]) => [key, { ...value }])),
        selfClaims: new Map([...selfClaims].map(([key, value]) => [key, { ...value }])),
        ops: new Map([...ops].map(([key, value]) => [key, { ...value }])),
        reviewOutbox: new Map([...reviewOutbox].map(([key, value]) => [key, { ...value }])),
        claimSecrets: claimSecrets.map((s) => ({ ...s })),
      };
      const restore = () => {
        const resetMap = (map, saved) => {
          map.clear();
          for (const [key, value] of saved) map.set(key, value);
        };
        resetMap(codes, backup.codes);
        resetMap(holders, backup.holders);
        resetMap(claims, backup.claims);
        resetMap(selfClaims, backup.selfClaims);
        resetMap(ops, backup.ops);
        resetMap(reviewOutbox, backup.reviewOutbox);
        editions.length = 0;
        editions.push(...backup.editions);
        claimSecrets.length = 0;
        claimSecrets.push(...backup.claimSecrets);
      };
      const results = [];
      const hook = beforeBatch;
      beforeBatch = null;
      if (hook) hook();
      try {
        for (const statement of statements) results.push(await statement.run());
      } catch (exc) {
        restore();
        throw exc;
      }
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
async function claimWith(db, envOverrides = {}, ip = "203.0.113.7", secret = "") {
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
        body: JSON.stringify({
          turnstile_token: "test-token",
          ...(secret ? { claim_secret: secret } : {}),
        }),
      }),
      makeEnv(db, envOverrides),
    );
    return { response, body: await response.json() };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

/** Runs a redeem while recording the review-Issue fetches the handler emits. */
async function redeemWith(db, body, { reviewOk = true, searchHit = false } = {}) {
  const notifications = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("challenges.cloudflare.com/turnstile/v0/siteverify")) {
      return new Response(
        JSON.stringify({ success: true, action: "honors_submit", hostname: "diceframe.com" }),
        { status: 200 },
      );
    }
    if (String(url).includes("/search/issues")) {
      return new Response(JSON.stringify({ total_count: searchHit ? 1 : 0 }), { status: 200 });
    }
    notifications.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: reviewOk }), { status: reviewOk ? 201 : 500 });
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

test("campaign merge into an approved plaque with the same name stays approved", async () => {
  const db = createDb();
  const token = await redeemInitialPlaque(db, { name: "同一署名" });
  db.holders.get("DF-0101").wall_status = "approved";
  campaignCode(db, "CAMPAIGN1");

  const { body, notifications } = await redeemWith(db, {
    code: "CAMPAIGN1",
    display_name: "同一署名",
    existing_token: token,
  });

  assert.equal(body.ok, true, JSON.stringify(body));
  assert.equal(body.holder.wall_status, "approved");
  assert.equal(body.holder.is_public, true);
  assert.equal(notifications.length, 0);
});

test("a token issued before a serial renumber still authorizes a merge", async () => {
  const db = createDb();
  const token = await redeemInitialPlaque(db, { name: "旧署名" });
  // The old 0002 rewrote every serial, so the token's `ed` no longer matches D1.
  for (const edition of db.editions) edition.edition_no += 1000000;
  personalCode(db, "RENUMBER01", ["chronicler"]);

  const { body } = await redeemWith(db, {
    code: "RENUMBER01",
    display_name: "旧署名",
    existing_token: token,
  });

  assert.equal(body.ok, true, JSON.stringify(body));
  assert.equal(body.holder.id, "DF-0101");
});

test("a tampered credential is rejected and consumes nothing", async () => {
  const db = createDb();
  const token = await redeemInitialPlaque(db);
  const parts = token.split(".");
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  payload.name = "攻击者";
  parts[1] = Buffer.from(JSON.stringify(payload)).toString("base64url");
  personalCode(db, "TAMPER001", ["chronicler"]);

  const { response, body } = await redeemWith(db, {
    code: "TAMPER001",
    display_name: "攻击者",
    existing_token: parts.join("."),
  });

  assert.equal(response.status, 403);
  assert.equal(body.code, "invalid_existing_token");
  assert.equal(db.codes.get(codeHash("TAMPER001")).status, "unused");
  assert.equal(db.holders.size, 1);
});

test("retrying a redemption with the same redeem_id replays the plaque once", async () => {
  const db = createDb();
  personalCode(db, "REPLAY001");
  const first = await redeemWith(db, {
    code: "REPLAY001",
    display_name: "回放",
    redeem_id: "op-replay-0001",
  });
  assert.equal(first.body.ok, true, JSON.stringify(first.body));

  const second = await redeemWith(db, {
    code: "REPLAY001",
    display_name: "回放",
    redeem_id: "op-replay-0001",
  });
  assert.equal(second.body.ok, true, JSON.stringify(second.body));
  assert.equal(second.body.replayed, true);
  assert.equal(second.body.holder.id, first.body.holder.id);
  assert.equal(db.codes.get(codeHash("REPLAY001")).used_count, 1);
  assert.equal(db.holders.size, 1);

  const third = await redeemWith(db, {
    code: "REPLAY001",
    display_name: "回放",
    redeem_id: "op-replay-0002",
  });
  assert.equal(third.response.status, 409);
  assert.equal(third.body.code, "code_already_claimed");
});

test("a campaign code is consumed once per network even with different redeem ids", async () => {
  const db = createDb();
  campaignCode(db, "CAMPAIGN2", ["voyage_mark"], { maxUses: 0 });

  const first = await redeemWith(db, {
    code: "CAMPAIGN2",
    display_name: "甲",
    redeem_id: "op-campaign-0001",
  });
  assert.equal(first.body.ok, true, JSON.stringify(first.body));
  assert.equal(first.body.holder.wall_status, "private");

  const second = await redeemWith(db, {
    code: "CAMPAIGN2",
    display_name: "乙",
    redeem_id: "op-campaign-0002",
  });
  assert.equal(second.response.status, 409);
  assert.equal(second.body.code, "already_claimed_campaign");
  assert.equal(db.codes.get(codeHash("CAMPAIGN2")).used_count, 1);
  assert.equal(db.holders.size, 1);
});

test("merging two personal codes keeps both badges on the plaque", async () => {
  const db = createDb();
  personalCode(db, "MERGE001", ["pioneer"]);
  const first = await redeemWith(db, { code: "MERGE001", display_name: "汇", is_public: true });
  assert.equal(first.body.ok, true, JSON.stringify(first.body));

  personalCode(db, "MERGE002", ["chronicler"]);
  const second = await redeemWith(db, {
    code: "MERGE002",
    display_name: "汇",
    existing_token: first.body.token,
  });
  assert.equal(second.body.ok, true, JSON.stringify(second.body));
  assert.deepEqual(second.body.holder.badges, ["chronicler", "pioneer"]);
});

test("a self-claim retry with the same secret returns the same code", async () => {
  const db = createDb();
  const env = { SELF_CLAIM_BADGE: "pioneer" };
  const secret = "claim-secret-aaaaaaaaaaaaaaaa";
  const first = await claimWith(db, env, "203.0.113.10", secret);
  assert.equal(first.body.ok, true, JSON.stringify(first.body));
  assert.equal(first.body.claim_secret, secret);

  // A different network, same secret: still the same person and the same code.
  const again = await claimWith(db, env, "198.51.100.99", secret);
  assert.equal(again.body.ok, true, JSON.stringify(again.body));
  assert.equal(again.body.code, first.body.code);
  assert.equal(again.body.replayed, true);
  assert.equal(db.codes.size, 1);
  assert.equal(db.selfClaims.size, 1);
  assert.equal(db.claimSecrets.length, 1);
  assert.equal(db.claimSecrets[0].code_cipher.includes(first.body.code), false);
});

test("a concurrent attempt cannot match another attempt's operation row", async () => {
  const db = createDb();
  personalCode(db, "RACE0001", ["pioneer"]);
  const hash = codeHash("RACE0001");
  db.setBeforeBatch(() => {
    // Another attempt with the same redeem_id committed between our pre-check
    // and our batch: code consumed, op row present with a different nonce.
    Object.assign(db.codes.get(hash), { status: "claimed", holder_id: "DF-0700", used_count: 1 });
    db.holders.set("DF-0700", {
      seq: 700,
      holder_id: "DF-0700",
      display_name: "先到",
      badges_json: JSON.stringify(["pioneer"]),
      is_public: 1,
      wall_status: "pending",
      flagged: 0,
      revoked: 0,
      issued_at: 1000,
      updated_at: 1000,
    });
    db.ops.set("op-race-0001", {
      op_id: "op-race-0001",
      op_token: "another-attempt",
      code_hash: hash,
      holder_id: "DF-0700",
      created_at: 1000,
    });
  });

  const { body } = await redeemWith(db, {
    code: "RACE0001",
    display_name: "后到",
    redeem_id: "op-race-0001",
  });

  assert.equal(body.ok, true, JSON.stringify(body));
  assert.equal(body.replayed, true);
  assert.equal(body.holder.id, "DF-0700");
  assert.equal(db.holders.size, 1);
  assert.equal(db.codes.get(hash).used_count, 1);
  assert.equal(db.ops.size, 1);
  assert.equal(db.editions.filter((e) => e.holder_id === "DF-0700").length, 1);
});

test("a failed review notification is retried by a replay", async () => {
  const db = createDb();
  personalCode(db, "OUTBOX001");
  const first = await redeemWith(
    db,
    { code: "OUTBOX001", display_name: "待审", is_public: true, redeem_id: "op-outbox-0001" },
    { reviewOk: false },
  );
  assert.equal(first.body.ok, true, JSON.stringify(first.body));
  assert.equal(first.notifications.length, 1);
  assert.equal(db.reviewOutbox.size, 1);

  const second = await redeemWith(db, {
    code: "OUTBOX001",
    display_name: "待审",
    is_public: true,
    redeem_id: "op-outbox-0001",
  });
  assert.equal(second.body.ok, true, JSON.stringify(second.body));
  assert.equal(second.body.replayed, true);
  assert.equal(second.notifications.length, 1);
  assert.equal(db.reviewOutbox.size, 0);
});

test("a token from a previous identity version is rejected", async () => {
  const db = createDb();
  const token = await redeemInitialPlaque(db);
  db.holders.get("DF-0101").issued_at += 1;
  personalCode(db, "VERS0001", ["chronicler"]);

  const { response, body } = await redeemWith(db, {
    code: "VERS0001",
    display_name: "旧署名",
    existing_token: token,
  });

  assert.equal(response.status, 403);
  assert.equal(body.code, "invalid_existing_token");
  assert.equal(db.codes.get(codeHash("VERS0001")).status, "unused");
});

test("a deleted plaque id is never handed to a new redemption", async () => {
  const db = createDb();
  await redeemInitialPlaque(db); // DF-0101
  db.holders.delete("DF-0101");

  personalCode(db, "NEXT0001", ["chronicler"]);
  const { body } = await redeemWith(db, { code: "NEXT0001", display_name: "后来" });

  assert.equal(body.ok, true, JSON.stringify(body));
  assert.equal(body.holder.id, "DF-0102");
  assert.equal(db.holders.has("DF-0101"), false);
});

test("a self-claim secret still recovers after the activity switches or closes", async () => {
  const db = createDb();
  const secret = "claim-secret-bbbbbbbbbbbbbbbb";
  const first = await claimWith(db, { SELF_CLAIM_BADGE: "pioneer" }, "203.0.113.20", secret);
  assert.equal(first.body.ok, true, JSON.stringify(first.body));

  // The configured badge changed; the secret still proves ownership.
  const switched = await claimWith(db, { SELF_CLAIM_BADGE: "voyage_mark" }, "203.0.113.20", secret);
  assert.equal(switched.body.ok, true, JSON.stringify(switched.body));
  assert.equal(switched.body.code, first.body.code);

  // The activity window closed; an issued code stays recoverable.
  const closed = await claimWith(
    db,
    { SELF_CLAIM_BADGE: "pioneer", SELF_CLAIM_UNTIL: "1" },
    "203.0.113.20",
    secret,
  );
  assert.equal(closed.body.ok, true, JSON.stringify(closed.body));
  assert.equal(closed.body.code, first.body.code);
});

test("an existing review issue is recognized by its operation marker", async () => {
  const db = createDb();
  personalCode(db, "MARKER001");
  const first = await redeemWith(
    db,
    { code: "MARKER001", display_name: "标记", is_public: true, redeem_id: "op-marker-0001" },
    { reviewOk: false },
  );
  assert.equal(first.body.ok, true, JSON.stringify(first.body));
  assert.equal(db.reviewOutbox.size, 1);

  const second = await redeemWith(
    db,
    { code: "MARKER001", display_name: "标记", is_public: true, redeem_id: "op-marker-0001" },
    { searchHit: true },
  );
  assert.equal(second.body.replayed, true);
  assert.equal(second.notifications.length, 0);
  assert.equal(db.reviewOutbox.size, 0);
});

test("the wall background drain retries a due review notification", async () => {
  const db = createDb();
  personalCode(db, "DRAIN001");
  const first = await redeemWith(
    db,
    { code: "DRAIN001", display_name: "排水", is_public: true, redeem_id: "op-drain-0001" },
    { reviewOk: false },
  );
  assert.equal(first.body.ok, true, JSON.stringify(first.body));
  const queued = [...db.reviewOutbox.values()][0];
  queued.lease_until = 0;
  queued.next_retry_at = 0;

  const notifications = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("challenges.cloudflare.com/turnstile/v0/siteverify")) {
      return new Response(
        JSON.stringify({ success: true, action: "honors_submit", hostname: "diceframe.com" }),
        { status: 200 },
      );
    }
    if (String(url).includes("/search/issues")) {
      return new Response(JSON.stringify({ total_count: 0 }), { status: 200 });
    }
    notifications.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ ok: true }), { status: 201 });
  };
  const pending = [];
  try {
    const response = await handleHonorsApi(
      new Request("https://diceframe.com/badge/api/honors?page=1&limit=1"),
      makeEnv(db),
      { waitUntil: (promise) => pending.push(promise) },
    );
    assert.equal(response.status, 200);
    await Promise.all(pending);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(notifications.length, 1);
  assert.equal(db.reviewOutbox.size, 0);
});

test("catalog exposes stargazer counter badge and renders star-crest SVG artwork", async () => {
  const db = createDb();
  const res = await handleHonorsApi(
    new Request("https://diceframe.com/badge/api/honors?page=1&limit=1"),
    makeEnv(db),
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  const stargazer = body.catalog.find((entry) => entry.id === "stargazer");
  assert.ok(stargazer, "stargazer badge must be in catalog");
  assert.equal(stargazer.category, "community");
  assert.equal(stargazer.shape, "star");
  assert.equal(stargazer.wall_mode, "counter");
  assert.equal(stargazer.theme, "solaris");
  assert.equal(stargazer.name["zh-CN"], "点星人");
  assert.equal(stargazer.name.en, "Stargazer");
  assert.equal(stargazer.image_url, "https://diceframe.com/badge/badges/stargazer.svg");

  const svgRes = await handleHonorsApi(
    new Request("https://diceframe.com/badge/badges/stargazer.svg"),
    makeEnv(db),
  );
  assert.equal(svgRes.status, 200);
  const svgText = await svgRes.text();
  assert.match(svgText, /#1d356e/);
  assert.match(svgText, /150,76 156\.8,93\.7/);

  const headRes = await handleHonorsApi(
    new Request("https://diceframe.com/badge/badges/stargazer.svg", { method: "HEAD" }),
    makeEnv(db),
  );
  assert.equal(headRes.status, 200);
  assert.match(headRes.headers.get("content-type") ?? "", /image\/svg\+xml/);
});
