#!/usr/bin/env node
/**
 * Generate a one-time Ed25519 keypair for DiceFrame Honors:
 *   - BADGE_PRIVATE_KEY: PKCS#8 DER base64url -> store ONLY in Cloudflare Worker Secrets
 *   - DEFAULT_HONORS_PUBLIC_KEY: 32-byte raw base64url -> embed in DiceFrame Python client
 */
import { generateKeyPairSync } from "node:crypto";

function toB64Url(buf) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

const { publicKey, privateKey } = generateKeyPairSync("ed25519");

const privatePkcs8 = privateKey.export({ format: "der", type: "pkcs8" });
const publicSpki = publicKey.export({ format: "der", type: "spki" });
// Ed25519 SPKI DER is always a 12-byte header followed by the 32-byte raw public key.
const rawPublicKey = publicSpki.subarray(publicSpki.length - 32);

console.log("=== DiceFrame Honors Ed25519 Keypair ===");
console.log("");
console.log("1) Cloudflare Worker Secret (KEEP PRIVATE, NEVER COMMIT):");
console.log("   npx wrangler secret put BADGE_PRIVATE_KEY");
console.log(`   ${toB64Url(privatePkcs8)}`);
console.log("");
console.log("2) DiceFrame Client Public Key (safe to commit in src/webui/services/honors.py):");
console.log(`   DEFAULT_HONORS_PUBLIC_KEY = "${toB64Url(rawPublicKey)}"`);
