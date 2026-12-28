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
  const pending = [];
  const ctx = {
    waitUntil(promise) {
      pending.push(Promise.resolve(promise));
    },
    passThroughOnException() {},
  };
  return {
    args: [{}, ctx],
    flush: () => Promise.all(pending),
  };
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

function withMockEdgeCache(fn) {
  const realDescriptor = Object.getOwnPropertyDescriptor(globalThis, "caches");
  const store = new Map();
  const mockCache = {
    store,
    async match(req) {
      const key = `${req.method}:${req.url}`;
      const hit = store.get(key);
      return hit ? hit.clone() : undefined;
    },
    async put(req, res) {
      const key = `${req.method}:${req.url}`;
      store.set(key, res.clone());
    },
  };
  Object.defineProperty(globalThis, "caches", {
    value: { default: mockCache },
    configurable: true,
    writable: true,
  });
  return Promise.resolve()
    .then(() => fn(mockCache))
    .finally(() => {
      if (realDescriptor) {
        Object.defineProperty(globalThis, "caches", realDescriptor);
      } else {
        delete globalThis.caches;
      }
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
      const env = workerEnv();
      const res = await worker.fetch(
        new Request("https://diceframe.com/download/android"),
        ...env.args,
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

test("/download/android rejects untrusted or malformed apk_url and falls back to GitHub Releases", async () => {
  const worker = await loadWorker();
  const maliciousUrls = [
    "https://evil.example/malware.apk",
    "https://github.com/diceframe/diceframe-android/releases/download/v5.0.8/evil.exe?x=.apk",
    "https://github.com/diceframe/diceframe-android/releases/download/v5.0.8/evil.exe#.apk",
    "https://github.com/diceframe/diceframe-android/releases/download/v5.0.8/%2e%2e/evil.apk",
    "https://github.com/diceframe/diceframe-android/releases/download/../evil.apk",
    "https://github.com/diceframe/diceframe-android/releases/download/v5.0.8/sub/evil.apk",
  ];

  for (const candidate of maliciousUrls) {
    await withMockFetch(
      async () =>
        new Response(JSON.stringify({ apk_url: candidate }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      async () => {
        const env = workerEnv();
        const res = await worker.fetch(
          new Request("https://diceframe.com/download/android"),
          ...env.args,
        );
        assert.equal(res.status, 302, candidate);
        assert.equal(
          res.headers.get("location"),
          "https://github.com/diceframe/diceframe-android/releases/latest",
          candidate,
        );
        assert.equal(res.headers.get("cache-control"), "no-store", candidate);
      },
    );
  }
});

test("/download/windows and /download/windows-portable resolve latest release tag and verify asset via HEAD", async () => {
  const worker = await loadWorker();

  await withMockFetch(
    async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      assert.equal(init?.method, "HEAD");
      assert.equal(init?.redirect, "manual");
      if (url === "https://github.com/diceframe/diceframe/releases/latest") {
        return new Response(null, {
          status: 302,
          headers: {
            location: "https://github.com/diceframe/diceframe/releases/tag/v5.0.8",
          },
        });
      }
      if (
        url ===
          "https://github.com/diceframe/diceframe/releases/download/v5.0.8/DiceFrame-v5.0.8-windows-setup.exe" ||
        url ===
          "https://github.com/diceframe/diceframe/releases/download/v5.0.8/DiceFrame-v5.0.8-windows-portable.zip"
      ) {
        return new Response(null, {
          status: 302,
          headers: {
            location: "https://release-assets.githubusercontent.com/signed-asset",
          },
        });
      }
      throw new Error(`unexpected URL: ${url}`);
    },
    async () => {
      const env1 = workerEnv();
      const setupRes = await worker.fetch(
        new Request("https://diceframe.com/download/windows"),
        ...env1.args,
      );
      assert.equal(setupRes.status, 302);
      assert.equal(
        setupRes.headers.get("location"),
        "https://github.com/diceframe/diceframe/releases/download/v5.0.8/DiceFrame-v5.0.8-windows-setup.exe",
      );

      const env2 = workerEnv();
      const portableRes = await worker.fetch(
        new Request("https://diceframe.com/download/windows-portable/"),
        ...env2.args,
      );
      assert.equal(portableRes.status, 302);
      assert.equal(
        portableRes.headers.get("location"),
        "https://github.com/diceframe/diceframe/releases/download/v5.0.8/DiceFrame-v5.0.8-windows-portable.zip",
      );
    },
  );
});

test("/download/windows falls back when release asset is not uploaded yet (404) without caching fallback", async () => {
  const worker = await loadWorker();

  await withMockEdgeCache(async (mockCache) => {
    await withMockFetch(
      async (input) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url === "https://github.com/diceframe/diceframe/releases/latest") {
          return new Response(null, {
            status: 302,
            headers: {
              location: "https://github.com/diceframe/diceframe/releases/tag/v5.0.9",
            },
          });
        }
        return new Response(null, { status: 404 });
      },
      async () => {
        const env = workerEnv();
        const res = await worker.fetch(
          new Request("https://diceframe.com/download/windows"),
          ...env.args,
        );
        await env.flush();
        assert.equal(res.status, 302);
        assert.equal(
          res.headers.get("location"),
          "https://github.com/diceframe/diceframe/releases/latest",
        );
        assert.equal(res.headers.get("cache-control"), "no-store");
        assert.equal(mockCache.store.size, 0);
      },
    );
  });
});

test("/download/* caches verified 302 redirects in caches.default across GET, HEAD, and query params", async () => {
  const worker = await loadWorker();
  const expectedApk =
    "https://github.com/diceframe/diceframe-android/releases/download/v5.0.8-android.21/diceframe-android-5.0.8-b21-ac55a20.apk";
  let upstreamCalls = 0;

  await withMockEdgeCache(async (mockCache) => {
    await withMockFetch(
      async () => {
        upstreamCalls += 1;
        return new Response(JSON.stringify({ apk_url: expectedApk }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
      async () => {
        const env1 = workerEnv();
        const first = await worker.fetch(
          new Request("https://diceframe.com/download/android?utm_source=home"),
          ...env1.args,
        );
        await env1.flush();
        assert.equal(first.status, 302);
        assert.equal(first.headers.get("location"), expectedApk);
        assert.equal(upstreamCalls, 1);
        assert.equal(mockCache.store.size, 1);
        assert.ok(mockCache.store.has("GET:https://diceframe.com/download/android"));

        const env2 = workerEnv();
        const second = await worker.fetch(
          new Request("https://diceframe.com/download/android/", { method: "HEAD" }),
          ...env2.args,
        );
        await env2.flush();
        assert.equal(second.status, 302);
        assert.equal(second.headers.get("location"), expectedApk);
        assert.equal(upstreamCalls, 1, "expected edge cache hit without upstream fetch");
        for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
          assert.equal(second.headers.get(name), value, name);
        }
      },
    );
  });
});

test("/download/* falls back cleanly on upstream errors and rejects non-GET/HEAD methods", async () => {
  const worker = await loadWorker();

  await withMockFetch(
    async () => {
      throw new Error("simulated network outage");
    },
    async () => {
      const env1 = workerEnv();
      const winFallback = await worker.fetch(
        new Request("https://diceframe.com/download/windows"),
        ...env1.args,
      );
      assert.equal(winFallback.status, 302);
      assert.equal(
        winFallback.headers.get("location"),
        "https://github.com/diceframe/diceframe/releases/latest",
      );

      const env2 = workerEnv();
      const postRes = await worker.fetch(
        new Request("https://diceframe.com/download/android", { method: "POST" }),
        ...env2.args,
      );
      assert.equal(postRes.status, 405);
    },
  );
});
