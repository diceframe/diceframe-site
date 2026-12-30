import { documents } from "./documents";

export function normalizeRelativePath(path: string, currentPath: string): string {
  const base = currentPath.includes("/")
    ? currentPath.slice(0, currentPath.lastIndexOf("/") + 1)
    : "";
  const parts = `${base}${path}`.split("/");
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") resolved.pop();
    else resolved.push(part);
  }
  return resolved.join("/");
}

/**
 * Repo-relative doc links become in-site `/docs/{id}` links (or the GitHub
 * blob URL when the target is not a catalogued document).
 */
export function resolveLink(
  path: string,
  currentPath: string,
  repo: string,
  fallbackRoot: string,
): string {
  if (/^(https?:|mailto:|#)/i.test(path)) return path;
  const [cleanPath] = path.split(/[?#]/, 1);
  const suffix = path.slice(cleanPath.length);
  const target = normalizeRelativePath(cleanPath, currentPath);
  const known = documents.find(
    (entry) => entry.repo === repo && (entry.zh === target || entry.en === target),
  );
  if (!known) return `${fallbackRoot}/${target}${suffix}`;
  const prefix = known.en === target ? "/en" : "";
  return `${prefix}/docs/${known.id}${suffix}`;
}
