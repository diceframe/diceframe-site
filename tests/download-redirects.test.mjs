import assert from "node:assert/strict";
import test from "node:test";
import { SECURITY_HEADERS } from "../src/securityHeaders.ts";

async function loadWorker() {
  const workerUrl = new URL(
    `../dist/server/index.js?dl-test=${process.pid}-${Date.now()}`,
    import.meta.url,
  );
  const { default: worker } = await import(workerUrl.href);
  return worker;
}

function workerEnv() {
  return [{}, { waitUntil() {}, passThroughOnException() {} }];
}

function withMockFetch(handler, fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = realFetch;
    });
}

test("/download/android resolves latest APK from android-manifest.json with 5-minute edge cache", async () => {
  const worker = await loadWorker();
  const expectedApk =
    "https://github.com/diceframe/diceframe-android/releases/download/v5.0.8-android.21/diceframe-android-5.0.8-b21-ac55a20.apk";

  await withMockFetch(
    async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      assert.equal(
        url,
        "https://github.com/diceframe/diceframe-android/releases/latest/download/android-manifest.json",
      );
      return new Response(JSON.stringify({ apk_url: expectedApk }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
    async () => {
      const res = await worker.fetch(
        new Request("https://diceframe.com/download/android"),
        ...workerEnv(),
      );
      assert.equal(res.status, 302);
      assert.equal(res.headers.get("location"), expectedApk);
      assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
      assert.match(res.headers.get("cache-control") ?? "", /max-age=300/);
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        assert.equal(res.headers.get(name), value, name);
      }
    },
  );
});

test("/download/android rejects untrusted apk_url and falls back to GitHub Releases", async () => {
  const worker = await loadWorker();

  await withMockFetch(
    async () =>
      new Response(JSON.stringify({ apk_url: "https://evil.example/malware.apk" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    async () => {
      const res = await worker.fetch(
        new Request("https://diceframe.com/download/android"),
        ...workerEnv(),
      );
      assert.equal(res.status, 302);
      assert.equal(
        res.headers.get("location"),
        "https://github.com/diceframe/diceframe-android/releases/latest",
      );
      assert.equal(res.headers.get("cache-control"), "no-store");
    },
  );
});

test("/download/windows and /download/windows-portable resolve latest release tag via HEAD redirect", async () => {
  const worker = await loadWorker();

  await withMockFetch(
    async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      assert.equal(url, "https://github.com/diceframe/diceframe/releases/latest");
      assert.equal(init?.method, "HEAD");
      assert.equal(init?.redirect, "manual");
      return new Response(null, {
        status: 302,
        headers: {
          location: "https://github.com/diceframe/diceframe/releases/tag/v5.0.8",
        },
      });
    },
    async () => {
      const setupRes = await worker.fetch(
        new Request("https://diceframe.com/download/windows"),
        ...workerEnv(),
      );
      assert.equal(setupRes.status, 302);
      assert.equal(
        setupRes.headers.get("location"),
        "https://github.com/diceframe/diceframe/releases/download/v5.0.8/DiceFrame-v5.0.8-windows-setup.exe",
      );

      const portableRes = await worker.fetch(
        new Request("https://diceframe.com/download/windows-portable/"),
        ...workerEnv(),
      );
      assert.equal(portableRes.status, 302);
      assert.equal(
        portableRes.headers.get("location"),
        "https://github.com/diceframe/diceframe/releases/download/v5.0.8/DiceFrame-v5.0.8-windows-portable.zip",
      );
    },
  );
});

test("/download/* falls back cleanly on upstream errors and rejects non-GET/HEAD methods", async () => {
  const worker = await loadWorker();

  await withMockFetch(
    async () => {
      throw new Error("simulated network outage");
    },
    async () => {
      const winFallback = await worker.fetch(
        new Request("https://diceframe.com/download/windows"),
        ...workerEnv(),
      );
      assert.equal(winFallback.status, 302);
      assert.equal(
        winFallback.headers.get("location"),
        "https://github.com/diceframe/diceframe/releases/latest",
      );

      const postRes = await worker.fetch(
        new Request("https://diceframe.com/download/android", { method: "POST" }),
        ...workerEnv(),
      );
      assert.equal(postRes.status, 405);
    },
  );
});
