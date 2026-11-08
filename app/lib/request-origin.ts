// Reverse proxies can give Next.js an internal HTTP URL for a public HTTPS request.
// Trust the configured public origin, not client-supplied forwarding headers.
export function hasValidRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return false;

  const publicUrl = process.env.PUBLIC_SITE_URL;
  try {
    const expected = new URL(publicUrl ?? request.url);
    if (!["http:", "https:"].includes(expected.protocol)) return false;
    if (expected.username || expected.password) return false;
    if (publicUrl !== undefined && (expected.pathname !== "/" || expected.search || expected.hash))
      return false;
    return origin === expected.origin;
  } catch {
    return false;
  }
}
