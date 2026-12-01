// Real-SQLite integration for the redemption transaction. The other suites use
// a pattern-matched fake D1; this one runs the actual SQL against node:sqlite
// with a batch adapter that mirrors D1's "one transaction per batch" contract,
// so the attempt guard, unique claims and SQL badge union are exercised by a
// real engine rather than by JavaScript bookkeeping.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createHash, generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { handleHonorsApi } from "../src/honors/api.ts";

const schema = readFileSync(new URL("../workers/honors/schema.sql", import.meta.url), "utf8");
const { privateKey } = generateKeyPairSync("ed25519");
const BADGE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64url");

const codeHash = (code) =>
  createHash("sha256").update(code.trim().toUpperCase().replace(/\s+/g, "")).digest("hex");

/** A D1-shaped adapter over node:sqlite. Batches run synchronously between BEGIN and COMMIT. */
function createD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(schema);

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
        return Promise.resolve(db.prepare(sql).get(...args) ?? null);
      },
      all() {
        return Promise.resolve({ results: db.prepare(sql).all(...args), success: true, meta: {} });
      },
      run() {
        return Promise.resolve(runSync());
      },
      syncRun: runSync,
    };
  };

  return {
    db,
    prepare: statement,
    batch(statements) {
      db.exec("BEGIN");
      const results = [];
      try {
        for (const statement of statements) results.push(statement.syncRun());
        db.exec("COMMIT");
      } catch (exc) {
        db.exec("ROLLBACK");
        throw exc;
      }
      return Promise.resolve(results);
    },
  };
}

function makeEnv(d1) {
  return {
    HONORS_DB: d1,
    BADGE_PRIVATE_KEY,
    GITHUB_REVIEW_REPO: "diceframe/honors-ops",
    GITHUB_REVIEW_TOKEN: "test-token",
    TURNSTILE_SECRET: "test-secret",
    TURNSTILE_HOSTNAMES: "diceframe.com",
  };
}

function seedCode(d1, code, badges, { maxUses = 1, batch = "default", status = "unused" } = {}) {
  d1.db
    .prepare(
      "INSERT INTO redemption_codes (code_hash, badge_ids_json, batch, status, created_at, max_uses, used_count) " +
        "VALUES (?, ?, ?, ?, ?, ?, 0)",
    )
    .run(codeHash(code), JSON.stringify(badges), batch, status, 1, maxUses);
}

/** Fires the given requests concurrently against one env and drains waitUntil work. */
async function runRedeems(d1, specs, { githubOk = true } = {}) {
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
    // A real GitHub issue response always carries the new issue number; the
    // worker needs it to bind the review task.
    return new Response(
      JSON.stringify(githubOk ? { number: 900 + notifications.length } : { ok: false }),
      { status: githubOk ? 201 : 500 },
    );
  };

  const waits = [];
  const ctx = { waitUntil: (promise) => waits.push(promise) };
  const env = makeEnv(d1);
  try {
    const requests = specs.map(({ body, ip = "203.0.113.5" }) =>
      handleHonorsApi(
        new Request("https://diceframe.com/badge/api/redeem", {
          method: "POST",
          headers: { "CF-Connecting-IP": ip },
          body: JSON.stringify({ turnstile_token: "test-token", ...body }),
        }),
        env,
        ctx,
      ),
    );
    const responses = await Promise.all(requests);
    const bodies = await Promise.all(responses.map((response) => response.json()));
    await Promise.all(waits);
    return { responses, bodies, notifications };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function count(d1, sql, ...args) {
  const row = d1.db.prepare(sql).get(...args);
  return Number(row?.n || 0);
}

test("two concurrent retries of one redeem_id produce one plaque and one use", async () => {
  const d1 = createD1();
  seedCode(d1, "SQLRACE01", ["pioneer"]);

  const { bodies, notifications } = await runRedeems(d1, [
    { body: { code: "SQLRACE01", display_name: "并发", redeem_id: "op-sql-race-0001" } },
    { body: { code: "SQLRACE01", display_name: "并发", redeem_id: "op-sql-race-0001" } },
  ]);

  assert.equal(bodies.every((body) => body.ok), true, JSON.stringify(bodies));
  assert.equal(bodies[0].holder.id, bodies[1].holder.id);
  assert.equal(count(d1, "SELECT COUNT(*) AS n FROM badge_holders"), 1);
  assert.equal(
    Number(d1.db.prepare("SELECT used_count FROM redemption_codes WHERE code_hash = ?").get(codeHash("SQLRACE01")).used_count),
    1,
  );
  assert.equal(count(d1, "SELECT COUNT(*) AS n FROM badge_editions"), 1);
  // The review issue is sent once, and the outbox is drained.
  assert.equal(notifications.length, 1);
  assert.equal(count(d1, "SELECT COUNT(*) AS n FROM honors_review_outbox"), 0);
});

test("two concurrent campaign claims from one network consume a single slot", async () => {
  const d1 = createD1();
  seedCode(d1, "SQLCAMP01", ["voyage_mark"], { maxUses: 0, batch: "campaign" });

  const { responses, bodies } = await runRedeems(d1, [
    { body: { code: "SQLCAMP01", display_name: "甲", redeem_id: "op-sql-camp-0001" }, ip: "203.0.113.9" },
    { body: { code: "SQLCAMP01", display_name: "乙", redeem_id: "op-sql-camp-0002" }, ip: "203.0.113.9" },
  ]);

  const okBodies = bodies.filter((body) => body.ok);
  assert.equal(okBodies.length, 1, JSON.stringify(bodies));
  const failedIndex = responses.findIndex((response) => response.status === 409);
  assert.notEqual(failedIndex, -1, JSON.stringify(bodies));
  assert.equal(bodies[failedIndex].code, "already_claimed_campaign");
  assert.equal(
    Number(d1.db.prepare("SELECT used_count FROM redemption_codes WHERE code_hash = ?").get(codeHash("SQLCAMP01")).used_count),
    1,
  );
  assert.equal(count(d1, "SELECT COUNT(*) AS n FROM campaign_code_claims"), 1);
  assert.equal(count(d1, "SELECT COUNT(*) AS n FROM badge_holders"), 1);
});

test("parallel personal merges keep every badge", async () => {
  const d1 = createD1();
  seedCode(d1, "SQLMERGE1", ["pioneer"]);
  const first = await runRedeems(d1, [
    { body: { code: "SQLMERGE1", display_name: "合并", is_public: true } },
  ]);
  const token = first.bodies[0].token;
  assert.match(token, /^DFB1\./);

  seedCode(d1, "SQLMERGE2", ["chronicler"]);
  seedCode(d1, "SQLMERGE3", ["arcane_forger"]);
  const { bodies } = await runRedeems(d1, [
    { body: { code: "SQLMERGE2", display_name: "合并", existing_token: token } },
    { body: { code: "SQLMERGE3", display_name: "合并", existing_token: token } },
  ]);

  assert.equal(bodies.every((body) => body.ok), true, JSON.stringify(bodies));
  const row = d1.db.prepare("SELECT badges_json FROM badge_holders").get();
  assert.deepEqual(JSON.parse(row.badges_json).sort(), ["arcane_forger", "chronicler", "pioneer"]);
  assert.equal(count(d1, "SELECT COUNT(*) AS n FROM badge_holders"), 1);
});

test("a lost review notification is repaired by a replay", async () => {
  const d1 = createD1();
  seedCode(d1, "SQLOUTBOX", ["pioneer"]);

  const first = await runRedeems(
    d1,
    [{ body: { code: "SQLOUTBOX", display_name: "待审", is_public: true, redeem_id: "op-sql-outbox-0001" } }],
    { githubOk: false },
  );
  assert.equal(first.bodies[0].ok, true, JSON.stringify(first.bodies));
  assert.equal(count(d1, "SELECT COUNT(*) AS n FROM honors_review_outbox"), 1);

  const second = await runRedeems(d1, [
    { body: { code: "SQLOUTBOX", display_name: "待审", is_public: true, redeem_id: "op-sql-outbox-0001" } },
  ]);
  assert.equal(second.bodies[0].replayed, true);
  assert.equal(second.notifications.length, 1);
  assert.equal(count(d1, "SELECT COUNT(*) AS n FROM honors_review_outbox"), 0);
});

test("sqlite_sequence prevents reusing a deleted plaque id", async () => {
  const d1 = createD1();
  // A fresh campaign plaque is not referenced by redemption_codes.holder_id,
  // so it can be physically deleted like an operator cleanup would.
  seedCode(d1, "SQLID0001", ["voyage_mark"], { maxUses: 0, batch: "campaign" });
  const first = await runRedeems(d1, [{ body: { code: "SQLID0001", display_name: "第一" } }]);
  const firstId = first.bodies[0].holder.id;
  d1.db.prepare("DELETE FROM badge_holders WHERE holder_id = ?").run(firstId);

  seedCode(d1, "SQLID0002", ["chronicler"]);
  const second = await runRedeems(d1, [{ body: { code: "SQLID0002", display_name: "第二" } }]);
  assert.equal(second.bodies[0].ok, true, JSON.stringify(second.bodies));
  assert.notEqual(second.bodies[0].holder.id, firstId);
});