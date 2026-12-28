import {
  GITHUB_ANDROID_RELEASES_URL,
  GITHUB_ANDROID_REPO_URL,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
} from "../config/site";

export const DOWNLOAD_PATHS = {
  android: "/download/android",
  windows: "/download/windows",
  windowsPortable: "/download/windows-portable",
} as const;

const ANDROID_MANIFEST_URL = `${GITHUB_ANDROID_REPO_URL}/releases/latest/download/android-manifest.json`;
const ANDROID_ASSET_PREFIX = `${GITHUB_ANDROID_REPO_URL}/releases/download/`;
const CORE_TAG_PATTERN = /^v\d+\.\d+\.\d+(?:[.-][A-Za-z0-9]+)*$/;
const FETCH_TIMEOUT_MS = 5000;
const EDGE_CACHE_TTL_SECONDS = 300;

type DownloadKind = "android" | "windows" | "windows-portable";

function matchDownloadKind(pathname: string): DownloadKind | null {
  const normalized = pathname.replace(/\/+$/, "");
  if (normalized === DOWNLOAD_PATHS.android) return "android";
  if (normalized === DOWNLOAD_PATHS.windows) return "windows";
  if (normalized === DOWNLOAD_PATHS.windowsPortable) return "windows-portable";
  return null;
}

export function isDownloadRedirectPath(pathname: string): boolean {
  return matchDownloadKind(pathname) !== null;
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

async function resolveAndroidApkUrl(): Promise<string | null> {
  try {
    const resp = await fetchWithTimeout(ANDROID_MANIFEST_URL, {
      method: "GET",
      headers: {
        accept: "application/json",
        "user-agent": "DiceFrame-Site-Downloader/1.0",
      },
      cf: { cacheTtl: EDGE_CACHE_TTL_SECONDS, cacheEverything: true },
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { apk_url?: unknown };
    const apkUrl = typeof data?.apk_url === "string" ? data.apk_url.trim() : "";
    // Strictly allow only official GitHub release assets from diceframe/diceframe-android
    if (
      apkUrl.startsWith(ANDROID_ASSET_PREFIX) &&
      apkUrl.endsWith(".apk") &&
      !apkUrl.includes("..") &&
      !apkUrl.includes("\\")
    ) {
      return apkUrl;
    }
    return null;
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
        "user-agent": "DiceFrame-Site-Downloader/1.0",
      },
      cf: { cacheTtl: EDGE_CACHE_TTL_SECONDS, cacheEverything: true },
    });
    const location = resp.headers.get("location") ?? "";
    const marker = "/releases/tag/";
    const idx = location.indexOf(marker);
    if (idx === -1) return null;
    const rawTag = location.slice(idx + marker.length).split(/[?#]/)[0].trim();
    return CORE_TAG_PATTERN.test(rawTag) ? rawTag : null;
  } catch {
    return null;
  }
}

export async function handleDownloadRedirect(
  request: Request,
  pathname: string,
): Promise<Response | null> {
  const kind = matchDownloadKind(pathname);
  if (!kind) return null;

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { allow: "GET, HEAD" },
    });
  }

  if (kind === "android") {
    const directUrl = await resolveAndroidApkUrl();
    return directUrl
      ? redirectResponse(directUrl, true)
      : redirectResponse(GITHUB_ANDROID_RELEASES_URL, false);
  }

  const tag = await resolveCoreLatestTag();
  if (!tag) {
    return redirectResponse(GITHUB_RELEASES_URL, false);
  }
  const filename =
    kind === "windows-portable"
      ? `DiceFrame-${tag}-windows-portable.zip`
      : `DiceFrame-${tag}-windows-setup.exe`;
  return redirectResponse(`${GITHUB_REPO_URL}/releases/download/${tag}/${filename}`, true);
}
