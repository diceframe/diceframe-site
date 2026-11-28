#!/usr/bin/env node
/**
 * Batch-generate high-entropy one-time redemption codes and SQL inserts (SHA-256 hashes only).
 *
 * Usage:
 *   node workers/honors/scripts/gen-codes.mjs --badges pioneer,voyage_mark --count 50 --batch launch_v3
 *   node workers/honors/scripts/gen-codes.mjs --badges world_weaver --count 10 --batch contest_01 --apply
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const BADGE_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;

function parseArgs(argv) {
  const args = { badges: [], count: 10, batch: "default", apply: false, local: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--badges" && argv[i + 1]) {
      args.badges = argv[++i]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (token === "--count" && argv[i + 1]) {
      args.count = Number(argv[++i]);
    } else if (token === "--batch" && argv[i + 1]) {
      args.batch = argv[++i].trim();
    } else if (token === "--apply") {
      args.apply = true;
    } else if (token === "--local") {
      args.local = true;
    }
  }
  return args;
}

function makeCode() {
  const bytes = randomBytes(12);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return `DF-${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`;
}

function sqlEscape(value) {
  return value.replaceAll("'", "''");
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.badges.length || !opts.badges.every((b) => BADGE_RE.test(b))) {
  console.error("Error: provide valid --badges (comma-separated, e.g. --badges pioneer,voyage_mark)");
  process.exit(1);
}
if (!Number.isInteger(opts.count) || opts.count < 1 || opts.count > 5000) {
  console.error("Error: --count must be an integer between 1 and 5000");
  process.exit(1);
}

const now = Math.floor(Date.now() / 1000);
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const baseDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(baseDir, "out");
mkdirSync(outDir, { recursive: true });

const badgeJson = JSON.stringify([...new Set(opts.badges)]);
const codes = [];
const sqlLines = [
  `-- Batch: ${opts.batch} | Badges: ${badgeJson} | Count: ${opts.count}`,
];

for (let i = 0; i < opts.count; i += 1) {
  const code = makeCode();
  const hash = createHash("sha256").update(code, "utf8").digest("hex");
  codes.push(code);
  sqlLines.push(
    `INSERT INTO redemption_codes (code_hash, badge_ids_json, batch, status, created_at) VALUES ('${hash}', '${sqlEscape(badgeJson)}', '${sqlEscape(opts.batch)}', 'unused', ${now});`,
  );
}

const safeBatch = opts.batch.replace(/[^a-zA-Z0-9_-]/g, "_");
const txtPath = path.join(outDir, `codes_${safeBatch}_${stamp}.txt`);
const sqlPath = path.join(outDir, `insert_${safeBatch}_${stamp}.sql`);

writeFileSync(txtPath, `${codes.join("\n")}\n`, "utf8");
writeFileSync(sqlPath, `${sqlLines.join("\n")}\n`, "utf8");

console.log(`Generated ${codes.length} redemption codes.`);
console.log(`Plaintext codes (DO NOT COMMIT): ${txtPath}`);
console.log(`Hashed D1 SQL file:              ${sqlPath}`);

if (opts.apply) {
  const targetFlag = opts.local ? "--local" : "--remote";
  const repoRoot = path.resolve(baseDir, "..", "..");
  console.log(`Importing hashes into D1 (${targetFlag})...`);
  execFileSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["wrangler", "d1", "execute", "diceframe-honors", targetFlag, `--file=${sqlPath}`, "--config", path.join(repoRoot, "wrangler.jsonc")],
    { stdio: "inherit", cwd: repoRoot },
  );
}
