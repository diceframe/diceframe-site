import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { handleHonorsApi } from "../src/honors/api.ts";
import { infoContent } from "../src/content/info.ts";

const schema = readFileSync(new URL("../workers/honors/schema.sql", import.meta.url), "utf8");
const privacyMd = readFileSync(new URL("../PRIVACY.md", import.meta.url), "utf8");
const honorsSubmitTsx = readFileSync(
  new URL("../src/components/honors/HonorsSubmitSection.tsx", import.meta.url),
  "utf8",
);
const { privateKey } = generateKeyPairSync("ed25519");
const BADGE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64url");

function createSqliteD1() {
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

test("H05-site-1: POST /badge/api/admin/codes is fail-closed disabled by default even when ADMIN_SECRET is set", async () => {
  const d1 = createSqliteD1();
  const req = () =>
    new Request("https://diceframe.com/badge/api/admin/codes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer synth-admin-secret",
      },
      body: JSON.stringify({ badges: ["pioneer"], count: 1 }),
    });

  // 1. Default (ENABLE_LEGACY_ADMIN_API unset): 403 disabled, zero DB writes.
  const rDefault = await handleHonorsApi(req(), {
    HONORS_DB: d1,
    BADGE_PRIVATE_KEY,
    ADMIN_SECRET: "synth-admin-secret",
  });
  assert.equal(rDefault.status, 403);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM redemption_codes").get().n, 0);

  // 2. Explicitly enabled + wrong secret: 401 unauthorized, zero DB writes.
  const rUnauth = await handleHonorsApi(
    new Request("https://diceframe.com/badge/api/admin/codes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer wrong" },
      body: JSON.stringify({ badges: ["pioneer"], count: 1 }),
    }),
    {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      ADMIN_SECRET: "synth-admin-secret",
      ENABLE_LEGACY_ADMIN_API: "true",
    },
  );
  assert.equal(rUnauth.status, 401);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM redemption_codes").get().n, 0);

  // 3. Explicitly enabled + unknown badge ID: 400 rejected, zero DB writes.
  const rBadBadge = await handleHonorsApi(
    new Request("https://diceframe.com/badge/api/admin/codes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer synth-admin-secret" },
      body: JSON.stringify({ badges: ["unknown_badge_xyz"], count: 1 }),
    }),
    {
      HONORS_DB: d1,
      BADGE_PRIVATE_KEY,
      ADMIN_SECRET: "synth-admin-secret",
      ENABLE_LEGACY_ADMIN_API: "true",
    },
  );
  assert.equal(rBadBadge.status, 400);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM redemption_codes").get().n, 0);

  // 4. Explicitly enabled + valid secret & badge: 200 ok.
  const rOk = await handleHonorsApi(req(), {
    HONORS_DB: d1,
    BADGE_PRIVATE_KEY,
    ADMIN_SECRET: "synth-admin-secret",
    ENABLE_LEGACY_ADMIN_API: "true",
  });
  assert.equal(rOk.status, 200);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM redemption_codes").get().n, 1);
});

test("H05-site-2: legacy admin mint rejects invalid count and batch inputs with 400", async () => {
  const d1 = createSqliteD1();
  const env = {
    HONORS_DB: d1,
    BADGE_PRIVATE_KEY,
    ADMIN_SECRET: "synth-admin-secret",
    ENABLE_LEGACY_ADMIN_API: "true",
  };
  const post = (body) =>
    handleHonorsApi(
      new Request("https://diceframe.com/badge/api/admin/codes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer synth-admin-secret",
        },
        body: JSON.stringify(body),
      }),
      env,
    );

  const invalidBodies = [
    { badges: ["pioneer"], count: true },
    { badges: ["pioneer"], count: false },
    { badges: ["pioneer"], count: 0 },
    { badges: ["pioneer"], count: 201 },
    { badges: ["pioneer"], count: 1.5 },
    { badges: ["pioneer"], count: "1.5" },
    { badges: ["pioneer"], count: 1, batch: "self_claim" },
    { badges: ["pioneer"], count: 1, batch: "SELF_CLAIM" },
    { badges: ["pioneer"], count: 1, batch: "bad batch!" },
    { badges: ["pioneer"], count: 1, batch: "a".repeat(49) },
    { badges: ["pioneer"], count: 1, batch: true },
  ];
  for (const body of invalidBodies) {
    const res = await post(body);
    assert.equal(res.status, 400, `${JSON.stringify(body)} should be rejected`);
  }
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM redemption_codes").get().n, 0);

  // Valid inputs (including a strictly parsed numeric string) still mint.
  const ok = await post({ badges: ["pioneer"], count: "2", batch: "launch_v3" });
  assert.equal(ok.status, 200);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM redemption_codes").get().n, 2);
});

test("H06-1: public /badge/api/honors never leaks private, pending, rejected, or revoked display names", async () => {
  const d1 = createSqliteD1();
  const now = 1700000000;
  d1.db.exec(`
    INSERT INTO badge_holders (holder_id, display_name, badges_json, is_public, wall_status, flagged, revoked, issued_at, updated_at) VALUES
      ('DF-0001', 'ApprovedPublicName', '["pioneer"]', 1, 'approved', 0, 0, ${now}, ${now}),
      ('DF-0002', 'SecretPrivateName', '["pioneer"]', 0, 'private', 0, 0, ${now}, ${now}),
      ('DF-0003', 'SecretPendingName', '["pioneer"]', 1, 'pending', 0, 0, ${now}, ${now}),
      ('DF-0004', 'SecretRejectedName', '["pioneer"]', 0, 'rejected', 0, 0, ${now}, ${now}),
      ('DF-0005', 'SecretRevokedName', '["pioneer"]', 1, 'approved', 0, 1, ${now}, ${now});

    INSERT INTO badge_editions (badge_id, holder_id, edition_no, awarded_at) VALUES
      ('pioneer', 'DF-0001', 1, ${now}),
      ('pioneer', 'DF-0002', 2, ${now}),
      ('pioneer', 'DF-0003', 3, ${now}),
      ('pioneer', 'DF-0004', 4, ${now}),
      ('pioneer', 'DF-0005', 5, ${now});
  `);

  const res = await handleHonorsApi(
    new Request("https://diceframe.com/badge/api/honors", { method: "GET" }),
    { HONORS_DB: d1, BADGE_PRIVATE_KEY },
  );
  assert.equal(res.status, 200);
  const text = await res.text();
  const json = JSON.parse(text);

  assert.equal(text.includes("ApprovedPublicName"), true);
  assert.equal(text.includes("SecretPrivateName"), false);
  assert.equal(text.includes("SecretPendingName"), false);
  assert.equal(text.includes("SecretRejectedName"), false);
  assert.equal(text.includes("SecretRevokedName"), false);

  // Revoked list only exposes minimal holder_id, no display name.
  assert.deepEqual(json.revoked, ["DF-0005"]);
  const wallList = json.entries || json.holders || json.items || [];
  assert.equal(wallList.length, 1);
  assert.equal(wallList[0].id || wallList[0].holder_id, "DF-0001");
});

test("H06-2: PRIVACY.md, bilingual infoContent, and submit form keep privacy notices concise without leaking internal architecture", () => {
  assert.match(privacyMd, /Self-hosted/i);
  assert.match(privacyMd, /Cloudflare/);
  assert.match(privacyMd, /Turnstile/);
  assert.match(privacyMd, /GitHub/);
  assert.match(privacyMd, /DFB1\./);

  const zhText = JSON.stringify(infoContent.zh.privacy);
  const enText = JSON.stringify(infoContent.en.privacy);

  // No unresolved placeholders and no internal repo/DB/ops implementation details leaked to users.
  const leakedInternalPatterns = [
    /待维护者确认/,
    /Retention period pending|pending maintainer confirmation/i,
    /honors-ops/i,
    /Cloudflare D1|\bD1\b/,
    /SHA-256/i,
    /\boutbox\b|待发队列/i,
    /\bArtifacts\b|发码\s*Artifacts/i,
    /holder_id|badge_holders/i,
    /pending\/approved\/rejected|pending\s*\/\s*approved/i,
    /workers\/honors\/README\.md/i,
    /私有\s*GitHub|private\s+(?:maintainer\s+)?GitHub/i,
    /私有审核仓库|审核仓库/,
  ];
  for (const text of [privacyMd, zhText, enText, honorsSubmitTsx]) {
    for (const pattern of leakedInternalPatterns) {
      assert.doesNotMatch(text, pattern, `unexpected internal detail matched ${pattern}`);
    }
  }

  // Long-term ledger rationale, periodic cleanup, and hide/de-identify requests.
  assert.match(privacyMd, /for as long as the official Honors service operates/i);
  assert.match(privacyMd, /prevent(?:ing)? plaque ID reuse/i);
  assert.match(privacyMd, /routine service retention cycles/i);
  assert.match(privacyMd, /hiding or de-identification/i);

  assert.match(zhText, /随官方荣誉服务持续保留/);
  assert.match(zhText, /编号复用/);
  assert.match(zhText, /定期清理/);
  assert.match(zhText, /隐藏或去标识化/);

  // The English page must be fully English: no CJK characters at all.
  assert.doesNotMatch(enText, /[㐀-鿿豈-﫿]/);
  assert.match(enText, /for as long as the official Honors service operates/i);
  assert.match(enText, /plaque ID reuse/i);
  assert.match(enText, /routine service retention cycles/i);
  assert.match(enText, /hiding or de-identification/i);

  for (const text of [zhText, enText]) {
    assert.match(text, /Cloudflare/);
    assert.match(text, /Turnstile/);
    assert.match(text, /GitHub/);
    assert.match(text, /DFB1\./);
  }
});
