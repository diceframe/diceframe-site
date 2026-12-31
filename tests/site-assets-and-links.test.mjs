import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { SITE_UPDATED } from "../src/config/site.ts";

import { resolveLink } from "../src/docs/docLinks.ts";

test("relative help links respect the exact language path, repository and section", () => {
  const from = "docs/zh/community-store.md";
  const link = (href, file = from, repo = "diceframe-content") =>
    resolveLink(href, file, repo, "https://example.org/main");
  assert.equal(link("plugin-registry.md"), "/docs/plugin-registry");
  assert.equal(link("deploy.md#linux"), "/docs/docker#linux");
  assert.equal(link("../en/community-store.md"), "/en/docs/community-store");
  assert.equal(link("community-store.md", "docs/en/guide.md"), "/en/docs/community-store");
  assert.equal(link("community-store.md", "docs/zh/guide.md"), "/docs/community-store");
  assert.equal(link("community-store.md", from, "diceframe"), "https://example.org/main/docs/zh/community-store.md");
  assert.equal(link("#section"), "#section");
});

const DIST_CLIENT = new URL("../dist/client/", import.meta.url);
const CLOUDFLARE_MAX_ASSET_BYTES = 25 * 1024 * 1024; // 25 MiB Workers Static Assets limit

async function walkFiles(dirPath) {
  const entries = await readdir(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(full)));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

test("all built static assets stay under Cloudflare's 25 MiB single-file limit", async () => {
  const rootDir = new URL(".", DIST_CLIENT);
  const files = await walkFiles(rootDir.pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  assert.ok(files.length > 0, "expected built client assets");

  for (const file of files) {
    const info = await stat(file);
    assert.ok(
      info.size < CLOUDFLARE_MAX_ASSET_BYTES,
      `static asset exceeds Cloudflare 25 MiB limit: ${file} (${info.size} bytes)`,
    );
  }
});

test("all local scene, media, and brand assets referenced by homepage HTML & CSS exist in dist/client", async () => {
  const zhHtml = await readFile(new URL("index.html", DIST_CLIENT), "utf8");
  const v5Css = await readFile(
    new URL("../src/styles/v5-home.css", import.meta.url),
    "utf8",
  );
  const homeTsx = await readFile(
    new URL("../src/pages/HomePage.tsx", import.meta.url),
    "utf8",
  );
  const worldTsx = await readFile(
    new URL("../src/components/home/WorldGallery.tsx", import.meta.url),
    "utf8",
  );
  const modalTsx = await readFile(
    new URL("../src/components/home/TrailerModal.tsx", import.meta.url),
    "utf8",
  );

  const combined = [zhHtml, v5Css, homeTsx, worldTsx, modalTsx].join("\n");
  const assetPattern = /["'(](\/(?:scenes|media)\/[a-zA-Z0-9._-]+|\/diceframe-(?:app\.(?:jpg|webp)|logo\.svg)|\/favicon\.svg)(?:\?[^"')]+)?["')]/g;
  const referenced = new Set();
  for (const match of combined.matchAll(assetPattern)) {
    referenced.add(match[1]);
  }

  assert.ok(referenced.size >= 8, `expected at least 8 local assets, found ${referenced.size}`);

  for (const rel of referenced) {
    const fileUrl = new URL(rel.slice(1), DIST_CLIENT);
    const info = await stat(fileUrl);
    assert.ok(info.size > 0, `referenced static asset is empty: ${rel}`);
  }
});

test("llms.txt freshness date matches SITE_UPDATED and globals.css has no retired .demo- rules", async () => {
  const llms = await readFile(
    new URL("../public/llms.txt", import.meta.url),
    "utf8",
  );
  assert.ok(
    llms.includes(SITE_UPDATED),
    `public/llms.txt should reflect SITE_UPDATED (${SITE_UPDATED})`,
  );

  const globalsCss = await readFile(
    new URL("../src/styles/globals.css", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    globalsCss,
    /^\.demo-page\s*\{/m,
    "retired /demo styles should stay removed from globals.css",
  );
  assert.doesNotMatch(
    globalsCss,
    /--cyan(?:-dark|-bright)?\b|Starsea Codex/,
    "retired Starsea cyan theme rules should stay removed from globals.css",
  );
  assert.match(
    globalsCss,
    /\.docs-sidebar\s*\{[^}]*position:\s*sticky;[^}]*max-height:\s*calc\(100d?vh\s*-\s*\d+px\);[^}]*overflow-y:\s*auto;/s,
    "desktop .docs-sidebar should scroll independently inside the viewport",
  );
});
