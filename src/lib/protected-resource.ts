export function normalizeProtectedResourcePath(
  resourceUrl: string,
  apiBaseUrl = "/api"
) {
  const raw = String(resourceUrl || "").trim();
  if (!raw) return "";

  let resourcePath = raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      resourcePath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return "";
    }
  } else if (!raw.startsWith("/")) {
    resourcePath = `/${raw}`;
  }

  let basePath = "/api";
  try {
    basePath = new URL(apiBaseUrl || "/api", "http://xiaoan.local").pathname
      .replace(/\/+$/, "");
  } catch {
    basePath = "/api";
  }

  if (
    basePath &&
    basePath !== "/" &&
    (resourcePath === basePath ||
      resourcePath.startsWith(`${basePath}/`) ||
      resourcePath.startsWith(`${basePath}?`))
  ) {
    return resourcePath.slice(basePath.length) || "/";
  }

  return resourcePath;
}
