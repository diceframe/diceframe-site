/**
 * Cross-repository documentation health checker.
 *
 * 1. Verifies every (repo, zh, en) entry in src/docs/documents.ts resolves to a
 *    real file on GitHub `main` (HTTP 200).
 * 2. Verifies every `https://diceframe.com(/en)/docs/<id>` reference in the
 *    main repository's UI and top-level docs maps to a registered doc id so
 *    in-app help links can never 404 on the website.
 */
import { documents } from "../src/docs/documents.ts";

const OWNER = "diceframe";
const BRANCH = "main";
const TIMEOUT_MS = 10_000;

function rawUrl(repo: string, path: string): string {
  return `https://raw.githubusercontent.com/${OWNER}/${repo}/${BRANCH}/${path}`;
}

async function checkStatus(url: string): Promise<number> {
  const res = await fetch(url, {
    method: "HEAD",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return res.status;
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return await res.text();
}

async function main(): Promise<void> {
  const failures: string[] = [];
  const validIds = new Set(documents.map((doc) => doc.id));

  // 1. Every catalogued document must exist in both languages on GitHub main.
  const checks: Array<Promise<void>> = [];
  for (const doc of documents) {
    for (const lang of ["zh", "en"] as const) {
      const targetPath = doc[lang];
      const url = rawUrl(doc.repo, targetPath);
      checks.push(
        checkStatus(url)
          .then((status) => {
            if (status !== 200) {
              failures.push(
                `catalog[${doc.id}.${lang}] -> ${doc.repo}/${targetPath} returned HTTP ${status}`,
              );
            }
          })
          .catch((err) => {
            failures.push(
              `catalog[${doc.id}.${lang}] -> ${doc.repo}/${targetPath} failed: ${String(err)}`,
            );
          }),
      );
    }
  }
  await Promise.all(checks);

  // 2. Key in-app and main-repo files referencing diceframe.com/docs/<id>
  const appSources = [
    { repo: "diceframe", path: "README.md" },
    { repo: "diceframe", path: "README_zh-CN.md" },
    { repo: "diceframe", path: "docs/README.md" },
    { repo: "diceframe", path: "frontend-v3/src/pages/settings/InfraAboutSection.vue" },
    { repo: "diceframe", path: "frontend-v3/src/lib/contentPackSubmission.ts" },
  ];

  const docRouteRe = /https:\/\/diceframe\.com(?:\/en)?\/docs\/([a-z0-9-]+)/g;
  const legacyQueryRe = /https:\/\/diceframe\.com(?:\/en)?\/docs\?doc=/g;

  for (const src of appSources) {
    try {
      const text = await fetchText(rawUrl(src.repo, src.path));
      if (legacyQueryRe.test(text)) {
        failures.push(`${src.repo}/${src.path} still contains a legacy ?doc= URL`);
      }
      for (const match of text.matchAll(docRouteRe)) {
        const docId = match[1];
        if (!validIds.has(docId)) {
          failures.push(
            `${src.repo}/${src.path} links to unregistered website doc id: /docs/${docId}`,
          );
        }
      }
    } catch (err) {
      failures.push(`failed to inspect ${src.repo}/${src.path}: ${String(err)}`);
    }
  }

  if (failures.length > 0) {
    console.error("Cross-repo documentation link check failed:");
    for (const line of failures) {
      console.error(`  - ${line}`);
    }
    process.exit(1);
  }

  console.log(
    `OK: verified ${documents.length * 2} catalogued doc sources and ${appSources.length} main-repo link sources.`,
  );
}

await main();
