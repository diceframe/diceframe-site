import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { createHash, generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { handleHonorsApi } from "../src/honors/api.ts";

const schema = readFileSync(new URL("../workers/honors/schema.sql", import.meta.url), "utf8");
const migrationsDir = new URL("../workers/honors/migrations/", import.meta.url);
const { privateKey } = generateKeyPairSync("ed25519");
const BADGE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64url");

const codeHash = (code) =>
  createHash("sha256").update(code.trim().toUpperCase().replace(/\s+/g, "")).digest("hex");

function createSqliteD1({
  initSql = schema,
  failWordlistQuery = false,
  probeError = null,
  failIssueBackfill = false,
} = {}) {
  const db = new DatabaseSync(":memory:");
  if (initSql) db.exec(initSql);
  // Tests toggle these after the initial redemption to exercise a failure that
  // only starts later (e.g. the wordlist going down during a rename).
  const state = { failWordlistQuery, probeError, failIssueBackfill };

  const statement = (sql) => {
    let args = [];
    const runSync = () => {
      const result = db.prepare(sql).run(...args);
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(result.changes),
          last_row_id: Number(result.lastInsertRowid),
        },
      };
    };
    return {
      bind(...values) {
        args = values;
        return this;
      },
      first() {
        if (state.probeError && /AS outbox_task_id/i.test(sql)) {
          return Promise.reject(state.probeError);
        }
        return Promise.resolve(db.prepare(sql).get(...args) ?? null);
      },
      all() {
        if (state.failWordlistQuery && /FROM\s+honors_blocked_terms/i.test(sql)) {
          return Promise.reject(new Error("D1_ERROR: simulated wordlist query timeout"));
        }
        return Promise.resolve({ results: db.prepare(sql).all(...args), success: true, meta: {} });
      },
      run() {
        if (state.failIssueBackfill && /UPDATE\s+honors_review_tasks\s+SET\s+github_issue_number/i.test(sql)) {
          return Promise.reject(new Error("D1_ERROR: simulated github_issue_number backfill failure"));
        }
        return Promise.resolve(runSync());
      },
      syncRun: runSync,
    };
  };

  return {
    db,
    state,
    prepare: statement,
    batch(statements) {
      db.exec("BEGIN");
      const results = [];
      try {
        for (const s of statements) results.push(s.syncRun());
        db.exec("COMMIT");
      } catch (exc) {
        db.exec("ROLLBACK");
        throw exc;
      }
      return Promise.resolve(results);
    },
  };
}

function insertCode(db, code, badges, { batch = "personal_batch", maxUses = 1 } = {}) {
  const now = Math.floor(Date.now() / 1000);
  db.prepare(
    "INSERT INTO redemption_codes (code_hash, badge_ids_json, batch, status, created_at, max_uses, used_count) VALUES (?, ?, ?, 'unused', ?, ?, 0)",
  ).run(codeHash(code), JSON.stringify(badges), batch, now, maxUses);
}

async function redeem(env, body) {
  const fullEnv = {
    TURNSTILE_SECRET: "synth-turnstile-secret",
    TURNSTILE_HOSTNAMES: "diceframe.com",
    ...env,
  };
  const req = new Request("https://diceframe.com/badge/api/redeem", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.42" },
    body: JSON.stringify({ turnstile_token: "synth-ts-ok", ...body }),
  });
  const res = await handleHonorsApi(req, fullEnv);
  return { status: res.status, json: await res.json() };
}

function isTurnstileUrl(url) {
  return String(url).includes("challenges.cloudflare.com/turnstile/v0/siteverify");
}

function turnstileOkResponse() {
  return new Response(
    JSON.stringify({ success: true, action: "honors_submit", hostname: "diceframe.com" }),
    { status: 200 },
  );
}

test("H03A-1: full append-only migration chain preserves historical statuses & backfills pending tasks without forging issue numbers", () => {
  const db = new DatabaseSync(":memory:");
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  assert.ok(files.includes("2026-12-01-review-revision-and-tasks.sql"));

  const preH03aFiles = files.filter((f) => f !== "2026-12-01-review-revision-and-tasks.sql");
  for (const file of preH03aFiles) {
    const sql = readFileSync(new URL(file, migrationsDir), "utf8");
    for (const stmt of sql.split("--> statement-breakpoint")) {
      const trimmed = stmt.trim();
      if (trimmed) db.exec(trimmed);
    }
  }

  // Seed historical rows before applying H03A migration, including:
  // - DF-0005: pure self_claim pending
  // - DF-0006: mixed self_claim + personal pending (MUST fail closed to 'personal')
  const now = 1700000000;
  db.exec(`
    INSERT INTO badge_holders (holder_id, display_name, badges_json, is_public, wall_status, flagged, revoked, issued_at, updated_at) VALUES
      ('DF-0001', 'ApprovedUser', '["pioneer"]', 1, 'approved', 0, 0, ${now}, ${now}),
      ('DF-0002', 'PrivateUser', '["pioneer"]', 0, 'private', 0, 0, ${now}, ${now}),
      ('DF-0003', 'RejectedUser', '["pioneer"]', 0, 'rejected', 0, 0, ${now}, ${now}),
      ('DF-0004', 'RevokedUser', '["pioneer"]', 1, 'approved', 0, 1, ${now}, ${now}),
      ('DF-0005', 'LegacySelfPending', '["voyage_mark"]', 1, 'pending', 0, 0, ${now}, ${now}),
      ('DF-0006', 'LegacyMixedPending', '["voyage_mark","pioneer"]', 1, 'pending', 0, 0, ${now}, ${now});

    INSERT INTO redemption_codes (code_hash, badge_ids_json, batch, status, holder_id, claimed_at, created_at, max_uses, used_count) VALUES
      ('h_leg_self_5', '["voyage_mark"]', 'self_claim', 'claimed', 'DF-0005', ${now}, ${now}, 1, 1),
      ('h_leg_self_6', '["voyage_mark"]', 'self_claim', 'claimed', 'DF-0006', ${now}, ${now}, 1, 1),
      ('h_leg_pers_6', '["pioneer"]', 'contest_01', 'claimed', 'DF-0006', ${now}, ${now}, 1, 1);
  `);

  // Apply H03A migration.
  const h03aSql = readFileSync(new URL("2026-12-01-review-revision-and-tasks.sql", migrationsDir), "utf8");
  for (const stmt of h03aSql.split("--> statement-breakpoint")) {
    const trimmed = stmt.trim();
    if (trimmed) db.exec(trimmed);
  }

  const holders = db.prepare("SELECT holder_id, wall_status, revoked, review_revision FROM badge_holders ORDER BY holder_id").all();
  assert.deepEqual(
    holders.map((h) => ({ id: h.holder_id, status: h.wall_status, revoked: h.revoked, rev: h.review_revision })),
    [
      { id: "DF-0001", status: "approved", revoked: 0, rev: 1 },
      { id: "DF-0002", status: "private", revoked: 0, rev: 1 },
      { id: "DF-0003", status: "rejected", revoked: 0, rev: 1 },
      { id: "DF-0004", status: "approved", revoked: 1, rev: 1 },
      { id: "DF-0005", status: "pending", revoked: 0, rev: 1 },
      { id: "DF-0006", status: "pending", revoked: 0, rev: 1 },
    ],
  );

  // DF-0005 -> self_claim; DF-0006 (mixed) -> personal (fail-closed); neither forges github_issue_number.
  const tasks = db
    .prepare("SELECT holder_id, review_revision, source, status, github_issue_number FROM honors_review_tasks ORDER BY holder_id")
    .all();
  assert.deepEqual(
    tasks.map((t) => ({ id: t.holder_id, rev: t.review_revision, source: t.source, status: t.status, issue: t.github_issue_number })),
    [
      { id: "DF-0005", rev: 1, source: "self_claim", status: "pending", issue: null },
      { id: "DF-0006", rev: 1, source: "personal", status: "pending", issue: null },
    ],
  );
});

test("H03A-2: personal redeem creates review task, escapes user markdown/markers, and backfills trusted github_issue_number", async () => {
  const d1 = createSqliteD1();
  insertCode(d1.db, "DF-H03A-0001", ["pioneer"]);

  const createdIssues = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    const u = String(url);
    if (u.includes("/search/issues")) {
      return new Response(JSON.stringify({ total_count: 0, items: [] }), { status: 200 });
    }
    if (u.includes("/repos/diceframe/honors-ops/issues") && init?.method === "POST") {
      const payload = JSON.parse(String(init.body));
      createdIssues.push(payload);
      return new Response(JSON.stringify({ number: 421 }), { status: 201 });
    }
    return new Response("unexpected", { status: 500 });
  };

  try {
    const env = {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      GITHUB_REVIEW_REPO: "diceframe/honors-ops",
      GITHUB_REVIEW_TOKEN: "synth-gh-token",
    };

    const { status, json } = await redeem(env, {
      code: "DF-H03A-0001",
      display_name: "Knight [bold] *x*",
      is_public: true,
      redeem_id: "op_h03a_personal_1",
    });
    assert.equal(status, 200);
    assert.equal(json.ok, true);

    assert.equal(createdIssues.length, 1);
    const issueBody = createdIssues[0].body;
    // Structured server marker present & parseable
    const markerMatch = issueBody.match(/<!-- honors-review-v1:(\{[^>]+\}) -->/);
    assert.ok(markerMatch, "structured honors-review-v1 marker missing");
    const marker = JSON.parse(markerMatch[1]);
    assert.equal(marker.holder_id, "DF-0001");
    assert.equal(marker.op_id, "op_h03a_personal_1");
    assert.equal(marker.review_revision, 1);
    assert.ok(marker.task_id.startsWith("rt_"));

    // User display_name markdown brackets/asterisks are escaped
    assert.ok(issueBody.includes("Knight \\[bold\\] \\*x\\*"));

    // Task row has trusted github_issue_number backfilled and outbox row deleted
    const task = d1.db.prepare("SELECT * FROM honors_review_tasks WHERE op_id = 'op_h03a_personal_1'").get();
    assert.equal(task.holder_id, "DF-0001");
    assert.equal(task.review_revision, 1);
    assert.equal(task.source, "personal");
    assert.equal(task.status, "pending");
    assert.equal(task.github_issue_number, 421);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox").get().n, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-3: rename A->B->A monotonically bumps review_revision (1->2->3) and supersedes old pending tasks; approved+same name keeps approved & revision", async () => {
  const d1 = createSqliteD1();
  insertCode(d1.db, "DF-H03A-R1", ["pioneer"]);
  insertCode(d1.db, "DF-H03A-R2", ["world_weaver"]);
  insertCode(d1.db, "DF-H03A-R3", ["chronicler"]);
  insertCode(d1.db, "DF-H03A-R4", ["arcane_forger"]);

  let issueSeq = 500;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    if (String(url).includes("/search/issues")) {
      return new Response(JSON.stringify({ total_count: 0, items: [] }), { status: 200 });
    }
    if (init?.method === "POST") {
      issueSeq += 1;
      return new Response(JSON.stringify({ number: issueSeq }), { status: 201 });
    }
    return new Response("unexpected", { status: 500 });
  };

  try {
    const env = {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      GITHUB_REVIEW_REPO: "diceframe/honors-ops",
      GITHUB_REVIEW_TOKEN: "synth-gh-token",
    };

    // 1. Initial redeem as "NameA" -> rev 1
    const r1 = await redeem(env, { code: "DF-H03A-R1", display_name: "NameA", is_public: true, redeem_id: "op_r1" });
    assert.equal(r1.status, 200);
    const token1 = r1.json.token;

    // 2. Rename to "NameB" -> rev 2
    const r2 = await redeem(env, {
      code: "DF-H03A-R2",
      display_name: "NameB",
      is_public: true,
      existing_token: token1,
      redeem_id: "op_r2",
    });
    assert.equal(r2.status, 200);
    const token2 = r2.json.token;

    // 3. Rename back to "NameA" (A -> B -> A) -> rev 3!
    const r3 = await redeem(env, {
      code: "DF-H03A-R3",
      display_name: "NameA",
      is_public: true,
      existing_token: token2,
      redeem_id: "op_r3",
    });
    assert.equal(r3.status, 200);
    const token3 = r3.json.token;

    const holderAfterR3 = d1.db.prepare("SELECT review_revision, wall_status FROM badge_holders WHERE holder_id = 'DF-0001'").get();
    assert.equal(holderAfterR3.review_revision, 3);
    assert.equal(holderAfterR3.wall_status, "pending");

    const tasksAfterR3 = d1.db
      .prepare("SELECT review_revision, status, github_issue_number FROM honors_review_tasks WHERE holder_id = 'DF-0001' ORDER BY review_revision")
      .all();
    assert.deepEqual(
      tasksAfterR3.map((t) => ({ rev: t.review_revision, status: t.status, issue: t.github_issue_number })),
      [
        { rev: 1, status: "superseded", issue: 501 },
        { rev: 2, status: "superseded", issue: 502 },
        { rev: 3, status: "pending", issue: 503 },
      ],
    );

    // 4. Approve DF-0001 at rev 3, then merge another badge with SAME name "NameA" and is_public=true:
    // Must stay approved, review_revision stays 3, no new issue created!
    d1.db.prepare("UPDATE badge_holders SET wall_status = 'approved' WHERE holder_id = 'DF-0001'").run();
    d1.db.prepare("UPDATE honors_review_tasks SET status = 'approved' WHERE holder_id = 'DF-0001' AND review_revision = 3").run();

    const r4 = await redeem(env, {
      code: "DF-H03A-R4",
      display_name: "NameA",
      is_public: true,
      existing_token: token3,
      redeem_id: "op_r4",
    });
    assert.equal(r4.status, 200);
    const holderAfterR4 = d1.db.prepare("SELECT review_revision, wall_status FROM badge_holders WHERE holder_id = 'DF-0001'").get();
    assert.equal(holderAfterR4.review_revision, 3);
    assert.equal(holderAfterR4.wall_status, "approved");
    assert.equal(issueSeq, 503); // No new issue created
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-4: self_claim creates review task with source='self_claim' and never spams GitHub issues", async () => {
  const d1 = createSqliteD1();
  insertCode(d1.db, "DF-SELF-0001", ["voyage_mark"], { batch: "self_claim", maxUses: 1 });

  let fetchCalled = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    fetchCalled += 1;
    return new Response(JSON.stringify({ number: 999 }), { status: 201 });
  };

  try {
    const env = {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      GITHUB_REVIEW_REPO: "diceframe/honors-ops",
      GITHUB_REVIEW_TOKEN: "synth-gh-token",
    };

    const res = await redeem(env, {
      code: "DF-SELF-0001",
      display_name: "SelfClaimUser",
      is_public: true,
      redeem_id: "op_self_1",
    });
    assert.equal(res.status, 200);
    assert.equal(fetchCalled, 0);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox").get().n, 0);

    const task = d1.db.prepare("SELECT source, status, review_revision, github_issue_number FROM honors_review_tasks WHERE op_id = 'op_self_1'").get();
    assert.deepEqual(
      { source: task.source, status: task.status, rev: task.review_revision, issue: task.github_issue_number },
      { source: "self_claim", status: "pending", rev: 1, issue: null },
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-5: notification failure never rolls back redemption; replay finds existing issue via search and backfills issue_number", async () => {
  const d1 = createSqliteD1();
  insertCode(d1.db, "DF-RETRY-0001", ["pioneer"]);

  let mode = "fail";
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    const u = String(url);
    if (mode === "fail") {
      return new Response("github unavailable", { status: 503 });
    }
    if (u.includes("/search/issues")) {
      return new Response(JSON.stringify({ total_count: 1, items: [{ number: 777 }] }), { status: 200 });
    }
    if (init?.method === "POST") {
      throw new Error("should not create duplicate issue when search matched");
    }
    return new Response("unexpected", { status: 500 });
  };

  try {
    const env = {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      GITHUB_REVIEW_REPO: "diceframe/honors-ops",
      GITHUB_REVIEW_TOKEN: "synth-gh-token",
    };

    // First attempt: GitHub fails, but redemption STILL commits & returns 200.
    const first = await redeem(env, {
      code: "DF-RETRY-0001",
      display_name: "RetryHolder",
      is_public: true,
      redeem_id: "op_retry_777",
    });
    assert.equal(first.status, 200);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox WHERE op_id = 'op_retry_777'").get().n, 1);
    assert.equal(
      d1.db.prepare("SELECT github_issue_number FROM honors_review_tasks WHERE op_id = 'op_retry_777'").get().github_issue_number,
      null,
    );

    // Expire lease so replay can retry and find existing issue #777 without creating duplicate.
    d1.db.prepare("UPDATE honors_review_outbox SET lease_until = 0, next_retry_at = 0 WHERE op_id = 'op_retry_777'").run();
    mode = "search_hit";

    const second = await redeem(env, {
      code: "DF-RETRY-0001",
      display_name: "RetryHolder",
      is_public: true,
      redeem_id: "op_retry_777",
    });
    assert.equal(second.status, 200);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox WHERE op_id = 'op_retry_777'").get().n, 0);
    assert.equal(
      d1.db.prepare("SELECT github_issue_number FROM honors_review_tasks WHERE op_id = 'op_retry_777'").get().github_issue_number,
      777,
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-6 (H04 site side): distinguishes genuinely empty wordlist (flagged=0) from D1 wordlist query failure (fail-closed flagged=1)", async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    return new Response("unexpected", { status: 500 });
  };
  try {
    // 1. Genuinely empty honors_blocked_terms -> flagged = 0
    const d1Empty = createSqliteD1({ failWordlistQuery: false });
    insertCode(d1Empty.db, "DF-WL-EMPTY", ["voyage_mark"], { batch: "self_claim" });
    const rEmpty = await redeem({ HONORS_DB: d1Empty, BADGE_PRIVATE_KEY }, {
      code: "DF-WL-EMPTY",
      display_name: "CleanName",
      is_public: true,
      redeem_id: "op_wl_empty",
    });
    assert.equal(rEmpty.status, 200);
    assert.equal(d1Empty.db.prepare("SELECT flagged FROM badge_holders WHERE holder_id = 'DF-0001'").get().flagged, 0);

    // 2. D1 query failure on honors_blocked_terms -> fail-closed flagged = 1 (never auto-approved)
    const d1Fail = createSqliteD1({ failWordlistQuery: true });
    insertCode(d1Fail.db, "DF-WL-FAIL", ["voyage_mark"], { batch: "self_claim" });
    const rFail = await redeem({ HONORS_DB: d1Fail, BADGE_PRIVATE_KEY }, {
      code: "DF-WL-FAIL",
      display_name: "SuspectName",
      is_public: true,
      redeem_id: "op_wl_fail",
    });
    assert.equal(rFail.status, 200);
    assert.equal(d1Fail.db.prepare("SELECT flagged FROM badge_holders WHERE holder_id = 'DF-0001'").get().flagged, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-7: same-name pending merges (self_claim->personal bumps rev & creates personal task; personal->personal avoids unlinked duplicate issue)", async () => {
  const d1 = createSqliteD1();
  insertCode(d1.db, "DF-SC-M1", ["voyage_mark"], { batch: "self_claim", maxUses: 1 });
  insertCode(d1.db, "DF-PERS-M2", ["pioneer"], { batch: "personal_batch", maxUses: 1 });
  insertCode(d1.db, "DF-PERS-M3", ["world_weaver"], { batch: "personal_batch", maxUses: 1 });

  let issueSeq = 800;
  const createdIssues = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    if (String(url).includes("/search/issues")) {
      return new Response(JSON.stringify({ total_count: 0, items: [] }), { status: 200 });
    }
    if (init?.method === "POST") {
      issueSeq += 1;
      createdIssues.push({ number: issueSeq, body: JSON.parse(String(init.body)).body });
      return new Response(JSON.stringify({ number: issueSeq }), { status: 201 });
    }
    return new Response("unexpected", { status: 500 });
  };

  try {
    const env = {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      GITHUB_REVIEW_REPO: "diceframe/honors-ops",
      GITHUB_REVIEW_TOKEN: "synth-gh-token",
    };

    // 1. Self-claim redeem (pending, rev=1, source='self_claim', no issue)
    const r1 = await redeem(env, {
      code: "DF-SC-M1",
      display_name: "SameNameHero",
      is_public: true,
      redeem_id: "op_merge_0001",
    });
    assert.equal(r1.status, 200);
    assert.equal(createdIssues.length, 0);

    // 2. Merge personal code while still pending with SAME display_name & is_public=true:
    // MUST bump review_revision to 2, supersede old self_claim task, create 'personal' task, and deliver bound issue #801.
    const r2 = await redeem(env, {
      code: "DF-PERS-M2",
      display_name: "SameNameHero",
      is_public: true,
      existing_token: r1.json.token,
      redeem_id: "op_merge_0002",
    });
    assert.equal(r2.status, 200);
    assert.equal(createdIssues.length, 1);

    const tasksAfterM2 = d1.db
      .prepare("SELECT review_revision, op_id, source, status, github_issue_number FROM honors_review_tasks WHERE holder_id = 'DF-0001' ORDER BY review_revision")
      .all();
    assert.deepEqual(
      tasksAfterM2.map((t) => ({ rev: t.review_revision, op: t.op_id, source: t.source, status: t.status, issue: t.github_issue_number })),
      [
        { rev: 1, op: "op_merge_0001", source: "self_claim", status: "superseded", issue: null },
        { rev: 2, op: "op_merge_0002", source: "personal", status: "pending", issue: 801 },
      ],
    );

    // 3. Merge another personal code while still pending with SAME display_name:
    // review_revision stays 2, existing personal task (op_merge_0002, issue #801) stays intact,
    // and NO unlinked duplicate issue is queued!
    const r3 = await redeem(env, {
      code: "DF-PERS-M3",
      display_name: "SameNameHero",
      is_public: true,
      existing_token: r2.json.token,
      redeem_id: "op_merge_0003",
    });
    assert.equal(r3.status, 200);
    assert.equal(createdIssues.length, 1); // Still only issue #801
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox").get().n, 0);
    assert.equal(d1.db.prepare("SELECT review_revision FROM badge_holders WHERE holder_id = 'DF-0001'").get().review_revision, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-8: a transient D1 fault while probing the H03A schema fails closed instead of skipping review tasks", async () => {
  const d1 = createSqliteD1({ probeError: new Error("D1_ERROR: D1_TIMEOUT while probing schema") });
  insertCode(d1.db, "DF-PROBE-TIMEOUT", ["pioneer"]);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    return new Response("unexpected", { status: 500 });
  };
  try {
    await assert.rejects(
      redeem({ HONORS_DB: d1, BADGE_PRIVATE_KEY }, {
        code: "DF-PROBE-TIMEOUT",
        display_name: "TimeoutName",
        is_public: true,
        redeem_id: "op_probe_timeout",
      }),
      /D1_TIMEOUT/,
    );
    // Fail closed: nothing was committed and no review row was silently skipped.
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM badge_holders").get().n, 0);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox").get().n, 0);
    assert.equal(
      d1.db.prepare("SELECT status FROM redemption_codes WHERE code_hash = ?").get(codeHash("DF-PROBE-TIMEOUT")).status,
      "unused",
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-9: only 'no such table'/'no such column' degrades the H03A probe to legacy behavior", async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    return new Response("unexpected", { status: 500 });
  };
  try {
    // Missing column: a half-applied migration still counts as "unmigrated".
    const missingColumn = createSqliteD1();
    missingColumn.db.exec("ALTER TABLE badge_holders DROP COLUMN review_revision");
    insertCode(missingColumn.db, "DF-SCHEMA-COL", ["voyage_mark"], { batch: "self_claim" });
    const rCol = await redeem({ HONORS_DB: missingColumn, BADGE_PRIVATE_KEY }, {
      code: "DF-SCHEMA-COL",
      display_name: "LegacyColumn",
      is_public: true,
      redeem_id: "op_schema_col",
    });
    assert.equal(rCol.status, 200);
    assert.equal(missingColumn.db.prepare("SELECT COUNT(*) AS n FROM badge_holders").get().n, 1);

    // Missing table: the pre-H03A database keeps working through the legacy path.
    const missingTable = createSqliteD1();
    missingTable.db.exec("DROP TABLE honors_review_tasks");
    insertCode(missingTable.db, "DF-SCHEMA-TABLE", ["voyage_mark"], { batch: "self_claim" });
    const rTable = await redeem({ HONORS_DB: missingTable, BADGE_PRIVATE_KEY }, {
      code: "DF-SCHEMA-TABLE",
      display_name: "LegacyTable",
      is_public: true,
      redeem_id: "op_schema_table",
    });
    assert.equal(rTable.status, 200);
    assert.equal(missingTable.db.prepare("SELECT COUNT(*) AS n FROM badge_holders").get().n, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-10: a failed github_issue_number backfill keeps the outbox row for a later retry", async () => {
  const d1 = createSqliteD1({ failIssueBackfill: true });
  insertCode(d1.db, "DF-BACKFILL-1", ["pioneer"]);

  let posts = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    const u = String(url);
    if (u.includes("/search/issues")) {
      return new Response(JSON.stringify({ total_count: 1, items: [{ number: 777 }] }), { status: 200 });
    }
    if (init?.method === "POST") {
      posts += 1;
      return new Response(JSON.stringify({ number: 778 }), { status: 201 });
    }
    return new Response("unexpected", { status: 500 });
  };

  try {
    const env = {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      GITHUB_REVIEW_REPO: "diceframe/honors-ops",
      GITHUB_REVIEW_TOKEN: "synth-gh-token",
    };

    const first = await redeem(env, {
      code: "DF-BACKFILL-1",
      display_name: "BackfillHero",
      is_public: true,
      redeem_id: "op_backfill_1",
    });
    assert.equal(first.status, 200);
    assert.equal(posts, 0);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox WHERE op_id = 'op_backfill_1'").get().n, 1);
    assert.equal(
      d1.db.prepare("SELECT github_issue_number FROM honors_review_tasks WHERE op_id = 'op_backfill_1'").get().github_issue_number,
      null,
    );

    // Expire the retry window and replay: the same found issue is bound now.
    d1.state.failIssueBackfill = false;
    d1.db.prepare("UPDATE honors_review_outbox SET lease_until = 0, next_retry_at = 0 WHERE op_id = 'op_backfill_1'").run();
    const second = await redeem(env, {
      code: "DF-BACKFILL-1",
      display_name: "BackfillHero",
      is_public: true,
      redeem_id: "op_backfill_1",
    });
    assert.equal(second.status, 200);
    assert.equal(posts, 0);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox").get().n, 0);
    assert.equal(
      d1.db.prepare("SELECT github_issue_number FROM honors_review_tasks WHERE op_id = 'op_backfill_1'").get().github_issue_number,
      777,
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-11: a GitHub search hit without a usable issue number does not drop the outbox row", async () => {
  const d1 = createSqliteD1();
  insertCode(d1.db, "DF-UNPARSED-1", ["pioneer"]);

  let posts = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    const u = String(url);
    if (u.includes("/search/issues")) {
      // A hit whose item cannot yield a trusted positive integer.
      return new Response(JSON.stringify({ total_count: 1, items: [{ number: null }] }), { status: 200 });
    }
    if (init?.method === "POST") {
      posts += 1;
      return new Response(JSON.stringify({ number: 900 }), { status: 201 });
    }
    return new Response("unexpected", { status: 500 });
  };

  try {
    const env = {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      GITHUB_REVIEW_REPO: "diceframe/honors-ops",
      GITHUB_REVIEW_TOKEN: "synth-gh-token",
    };
    const res = await redeem(env, {
      code: "DF-UNPARSED-1",
      display_name: "UnparsedHero",
      is_public: true,
      redeem_id: "op_unparsed_1",
    });
    assert.equal(res.status, 200);
    assert.equal(posts, 0);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox WHERE op_id = 'op_unparsed_1'").get().n, 1);
    assert.equal(
      d1.db.prepare("SELECT github_issue_number FROM honors_review_tasks WHERE op_id = 'op_unparsed_1'").get().github_issue_number,
      null,
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-12: superseded revisions drop their queued outbox and a stale row never creates an outdated issue", async () => {
  const d1 = createSqliteD1();
  insertCode(d1.db, "DF-STALE-1", ["pioneer"]);
  insertCode(d1.db, "DF-STALE-2", ["world_weaver"]);

  let mode = "fail";
  const postedBodies = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    const u = String(url);
    if (u.includes("/search/issues")) {
      return new Response(JSON.stringify({ total_count: 0, items: [] }), { status: 200 });
    }
    if (init?.method === "POST") {
      if (mode === "fail") return new Response("github unavailable", { status: 503 });
      postedBodies.push(JSON.parse(String(init.body)).body);
      return new Response(JSON.stringify({ number: 700 + postedBodies.length }), { status: 201 });
    }
    return new Response("unexpected", { status: 500 });
  };

  try {
    const env = {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      GITHUB_REVIEW_REPO: "diceframe/honors-ops",
      GITHUB_REVIEW_TOKEN: "synth-gh-token",
    };

    // 1. rev 1 delivery fails, leaving its outbox row queued.
    const r1 = await redeem(env, {
      code: "DF-STALE-1",
      display_name: "StaleNameA",
      is_public: true,
      redeem_id: "op_stale_1",
    });
    assert.equal(r1.status, 200);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox WHERE op_id = 'op_stale_1'").get().n, 1);

    // 2. Rename bumps to rev 2; the batch supersedes rev 1 and must remove its
    //    queued notification in the same transaction.
    const r2 = await redeem(env, {
      code: "DF-STALE-2",
      display_name: "StaleNameB",
      is_public: true,
      existing_token: r1.json.token,
      redeem_id: "op_stale_2",
    });
    assert.equal(r2.status, 200);
    assert.deepEqual(
      d1.db
        .prepare("SELECT op_id, review_revision FROM honors_review_outbox ORDER BY op_id")
        .all()
        .map((row) => ({ op: row.op_id, rev: row.review_revision })),
      [{ op: "op_stale_2", rev: 2 }],
    );
    assert.deepEqual(
      d1.db
        .prepare("SELECT review_revision, status FROM honors_review_tasks WHERE holder_id = 'DF-0001' ORDER BY review_revision")
        .all()
        .map((row) => ({ rev: row.review_revision, status: row.status })),
      [
        { rev: 1, status: "superseded" },
        { rev: 2, status: "pending" },
      ],
    );

    // 3. Simulate a stale row that escaped cleanup (e.g. a crash before the
    //    migration): replaying it must delete it without contacting GitHub.
    const now = Math.floor(Date.now() / 1000);
    d1.db
      .prepare(
        "INSERT INTO honors_review_outbox " +
          "(op_id, holder_id, display_name, badges_json, batch, is_update, issued_at, created_at, review_revision, task_id) " +
          "SELECT ?, holder_id, display_name, badges_json, 'personal_batch', 0, issued_at, ?, 1, " +
          "(SELECT task_id FROM honors_review_tasks WHERE holder_id = ? AND review_revision = 1) " +
          "FROM badge_holders WHERE holder_id = ?",
      )
      .run("op_stale_1", now, "DF-0001", "DF-0001");
    mode = "ok";
    const staleReplay = await redeem(env, {
      code: "DF-STALE-1",
      display_name: "StaleNameA",
      is_public: true,
      redeem_id: "op_stale_1",
    });
    assert.equal(staleReplay.status, 200);
    assert.equal(postedBodies.length, 0);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox WHERE op_id = 'op_stale_1'").get().n, 0);

    // 4. The current revision still delivers exactly one issue, carrying rev 2.
    d1.db.prepare("UPDATE honors_review_outbox SET lease_until = 0, next_retry_at = 0 WHERE op_id = 'op_stale_2'").run();
    const currentReplay = await redeem(env, {
      code: "DF-STALE-2",
      display_name: "StaleNameB",
      is_public: true,
      redeem_id: "op_stale_2",
    });
    assert.equal(currentReplay.status, 200);
    assert.equal(postedBodies.length, 1);
    const marker = JSON.parse(postedBodies[0].match(/<!-- honors-review-v1:(\{[^>]+\}) -->/)[1]);
    assert.equal(marker.review_revision, 2);
    assert.equal(marker.op_id, "op_stale_2");
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM honors_review_outbox").get().n, 0);
    assert.equal(
      d1.db.prepare("SELECT github_issue_number FROM honors_review_tasks WHERE op_id = 'op_stale_2'").get().github_issue_number,
      701,
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-14: the stored batch label cannot inject Markdown or HTML into the review issue", async () => {
  const d1 = createSqliteD1();
  insertCode(d1.db, "DF-BATCH-EVIL", ["pioneer"], { batch: "evil`\n<!-- hide -->\n`" });

  const created = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    const u = String(url);
    if (u.includes("/search/issues")) {
      return new Response(JSON.stringify({ total_count: 0, items: [] }), { status: 200 });
    }
    if (init?.method === "POST") {
      created.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ number: 950 }), { status: 201 });
    }
    return new Response("unexpected", { status: 500 });
  };

  try {
    const res = await redeem(
      {
        HONORS_DB: d1,
        BADGE_PRIVATE_KEY,
        GITHUB_REVIEW_REPO: "diceframe/honors-ops",
        GITHUB_REVIEW_TOKEN: "synth-gh-token",
      },
      {
        code: "DF-BATCH-EVIL",
        display_name: "BatchHero",
        is_public: true,
        redeem_id: "op_batch_evil",
      },
    );
    assert.equal(res.status, 200);
    assert.equal(created.length, 1);
    const body = created[0].body;
    const batchLine = body.split("\n").find((line) => line.startsWith("- **batch**: "));
    assert.ok(batchLine, "batch line missing from issue body");
    assert.ok(!batchLine.includes("<!--"), "HTML comment opener leaked into the batch line");
    assert.ok(!batchLine.includes("-->"), "HTML comment terminator leaked into the batch line");
    assert.equal(batchLine, "- **batch**: `evil'  hide  '`");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("H03A-13: renaming an existing holder with a failing wordlist sets flagged=1 and never clears an existing flag", async () => {
  const d1 = createSqliteD1();
  insertCode(d1.db, "DF-WL-R1", ["pioneer"]);
  insertCode(d1.db, "DF-WL-R2", ["world_weaver"]);
  insertCode(d1.db, "DF-WL-R3", ["chronicler"]);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (isTurnstileUrl(url)) return turnstileOkResponse();
    return new Response("unexpected", { status: 500 });
  };
  try {
    const env = { HONORS_DB: d1, BADGE_PRIVATE_KEY };

    // Initial clean redemption: not flagged.
    const r1 = await redeem(env, {
      code: "DF-WL-R1",
      display_name: "CleanBefore",
      is_public: true,
      redeem_id: "op_wl_rename_1",
    });
    assert.equal(r1.status, 200);
    assert.equal(d1.db.prepare("SELECT flagged FROM badge_holders WHERE holder_id = 'DF-0001'").get().flagged, 0);

    // Rename while the wordlist query fails: fail closed to flagged=1.
    d1.state.failWordlistQuery = true;
    const r2 = await redeem(env, {
      code: "DF-WL-R2",
      display_name: "CleanAfter",
      is_public: true,
      existing_token: r1.json.token,
      redeem_id: "op_wl_rename_2",
    });
    assert.equal(r2.status, 200);
    assert.equal(d1.db.prepare("SELECT flagged FROM badge_holders WHERE holder_id = 'DF-0001'").get().flagged, 1);

    // Once flagged, a later clean rename must not clear the flag.
    d1.state.failWordlistQuery = false;
    const r3 = await redeem(env, {
      code: "DF-WL-R3",
      display_name: "CleanAgain",
      is_public: true,
      existing_token: r2.json.token,
      redeem_id: "op_wl_rename_3",
    });
    assert.equal(r3.status, 200);
    assert.equal(d1.db.prepare("SELECT flagged FROM badge_holders WHERE holder_id = 'DF-0001'").get().flagged, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});
