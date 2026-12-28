import {
  DOWNLOAD_ANDROID_PATH,
  DOWNLOAD_WINDOWS_PATH,
  DOWNLOAD_WINDOWS_PORTABLE_PATH,
  GITHUB_ANDROID_RELEASES_URL,
  GITHUB_ANDROID_REPO_URL,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
  SITE_URL,
} from "../config/site";
import type { ExecutionContextLike } from "../honors/api";

const ANDROID_MANIFEST_URL = `${GITHUB_ANDROID_REPO_URL}/releases/latest/download/android-manifest.json`;
const ANDROID_APK_PATH_PATTERN =
  /^\/diceframe\/diceframe-android\/releases\/download\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+\.apk)$/;
const CORE_TAG_PREFIX = "/diceframe/diceframe/releases/tag/";
const CORE_TAG_PATTERN = /^v?\d+\.\d+\.\d+(?:[.-][A-Za-z0-9]+)*$/;
const USER_AGENT = "DiceFrame-Site-Downloader/1.0";
const FETCH_TIMEOUT_MS = 5000;
const EDGE_CACHE_TTL_SECONDS = 300;

type DownloadKind = "android" | "windows" | "windows-portable";

interface EdgeCacheLike {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

function getEdgeCache(): EdgeCacheLike | null {
  const storage = (globalThis as { caches?: { default?: EdgeCacheLike } }).caches;
  const def = storage?.default;
  if (def && typeof def.match === "function" && typeof def.put === "function") {
    return def;
  }
  return null;
}

function matchDownloadKind(pathname: string): DownloadKind | null {
  const normalized = pathname.replace(/\/+$/, "");
  if (normalized === DOWNLOAD_ANDROID_PATH) return "android";
  if (normalized === DOWNLOAD_WINDOWS_PATH) return "windows";
  if (normalized === DOWNLOAD_WINDOWS_PORTABLE_PATH) return "windows-portable";
  return null;
}

function canonicalDownloadPath(kind: DownloadKind): string {
  if (kind === "android") return DOWNLOAD_ANDROID_PATH;
  if (kind === "windows-portable") return DOWNLOAD_WINDOWS_PORTABLE_PATH;
  return DOWNLOAD_WINDOWS_PATH;
}

function buildCacheKey(kind: DownloadKind): Request {
  // Always normalize to GET + canonical path (no query string or trailing slash)
  // so Cloudflare's Cache API serves both GET and HEAD from one shared entry.
  return new Request(`${SITE_URL}${canonicalDownloadPath(kind)}`, {
    method: "GET",
  });
}

function redirectResponse(targetUrl: string, cached: boolean): Response {
  return new Response(null, {
    status: 302,
    headers: {
      location: targetUrl,
      "x-robots-tag": "noindex, nofollow",
      "cache-control": cached
        ? `public, max-age=${EDGE_CACHE_TTL_SECONDS}, s-maxage=${EDGE_CACHE_TTL_SECONDS}`
        : "no-store",
    },
  });
}

async function cancelBody(resp: Response): Promise<void> {
  try {
    await resp.body?.cancel();
  } catch {
    // Ignore stream cancellation failures.
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit & { cf?: Record<string, unknown> },
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isSafePathSegment(segment: string): boolean {
  return segment.length > 0 && segment !== "." && segment !== ".." && !segment.includes("..");
}

function isSafeAndroidApkUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== "github.com" ||
    parsed.port !== "" ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.search !== "" ||
    parsed.hash !== ""
  ) {
    return false;
  }
  const match = ANDROID_APK_PATH_PATTERN.exec(parsed.pathname);
  if (!match) return false;
  const [, tagSegment, fileSegment] = match;
  return isSafePathSegment(tagSegment) && isSafePathSegment(fileSegment);
}

async function resolveAndroidApkUrl(): Promise<string | null> {
  try {
    const resp = await fetchWithTimeout(ANDROID_MANIFEST_URL, {
      method: "GET",
      headers: {
        accept: "application/json",
        "user-agent": USER_AGENT,
      },
      cf: { cacheTtl: EDGE_CACHE_TTL_SECONDS, cacheEverything: true },
    });
    if (!resp.ok) {
      await cancelBody(resp);
      return null;
    }
    const data = (await resp.json()) as { apk_url?: unknown };
    const apkUrl = typeof data?.apk_url === "string" ? data.apk_url.trim() : "";
    // Strictly allow only official GitHub release APK assets from diceframe/diceframe-android
    return isSafeAndroidApkUrl(apkUrl) ? apkUrl : null;
  } catch {
    return null;
  }
}

async function resolveCoreLatestTag(): Promise<string | null> {
  try {
    // Use HEAD on /releases/latest (manual redirect) to read the tag from Location
    // without touching api.github.com (avoids anonymous REST API rate limits completely).
    const resp = await fetchWithTimeout(GITHUB_RELEASES_URL, {
      method: "HEAD",
      redirect: "manual",
      headers: {
        "user-agent": USER_AGENT,
      },
      cf: { cacheTtl: EDGE_CACHE_TTL_SECONDS, cacheEverything: true },
    });
    await cancelBody(resp);
    if (resp.status < 300 || resp.status >= 400) return null;
    const location = resp.headers.get("location");
    if (!location) return null;
    const parsed = new URL(location, GITHUB_RELEASES_URL);
    if (
      parsed.protocol !== "https:" ||
      parsed.hostname !== "github.com" ||
      !parsed.pathname.startsWith(CORE_TAG_PREFIX)
    ) {
      return null;
    }
    const rawTag = parsed.pathname.slice(CORE_TAG_PREFIX.length).replace(/\/+$/, "");
    return CORE_TAG_PATTERN.test(rawTag) ? rawTag : null;
  } catch {
    return null;
  }
}

async function verifyReleaseAssetExists(assetUrl: string): Promise<boolean> {
  try {
    const resp = await fetchWithTimeout(assetUrl, {
      method: "HEAD",
      redirect: "manual",
      headers: {
        "user-agent": USER_AGENT,
      },
      cf: { cacheTtl: EDGE_CACHE_TTL_SECONDS, cacheEverything: true },
    });
    await cancelBody(resp);
    if (resp.status === 200) return true;
    return resp.status >= 300 && resp.status < 400 && Boolean(resp.headers.get("location"));
  } catch {
    return false;
  }
}

async function resolveDirectDownloadUrl(kind: DownloadKind): Promise<string | null> {
  if (kind === "android") {
    return resolveAndroidApkUrl();
  }

  const tag = await resolveCoreLatestTag();
  if (!tag) return null;

  const filename =
    kind === "windows-portable"
      ? `DiceFrame-${tag}-windows-portable.zip`
      : `DiceFrame-${tag}-windows-setup.exe`;
  const assetUrl = `${GITHUB_REPO_URL}/releases/download/${tag}/${filename}`;
  const exists = await verifyReleaseAssetExists(assetUrl);
  return exists ? assetUrl : null;
}

export async function handleDownloadRedirect(
  request: Request,
  pathname: string,
  ctx?: ExecutionContextLike,
): Promise<Response | null> {
  const kind = matchDownloadKind(pathname);
  if (!kind) return null;

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { allow: "GET, HEAD" },
    });
  }

  const edgeCache = getEdgeCache();
  const cacheKey = edgeCache ? buildCacheKey(kind) : null;
  if (edgeCache && cacheKey) {
    try {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        return new Response(null, {
          status: cached.status,
          statusText: cached.statusText,
          headers: new Headers(cached.headers),
        });
      }
    } catch {
      // Ignore cache lookup errors and resolve from upstream.
    }
  }

  const directUrl = await resolveDirectDownloadUrl(kind);
  if (!directUrl) {
    const fallbackUrl =
      kind === "android" ? GITHUB_ANDROID_RELEASES_URL : GITHUB_RELEASES_URL;
    return redirectResponse(fallbackUrl, false);
  }

  const response = redirectResponse(directUrl, true);
  if (edgeCache && cacheKey) {
    const putPromise = edgeCache.put(cacheKey, response.clone()).catch(() => {});
    if (ctx?.waitUntil) {
      ctx.waitUntil(putPromise);
    } else {
      await putPromise;
    }
  }
  return response;
}
