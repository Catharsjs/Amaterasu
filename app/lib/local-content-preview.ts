// Only the two read-only content tools can run without a database in local
// development. Authentication and every write endpoint keep their usual guards.
const paths: Record<string, number> = {
  "/api/admin/news/import": 30,
  "/api/admin/media/source": 20,
};
const windowMs = 15 * 60 * 1000;
type Bucket = { count: number; expires: number };
const previewGlobal = globalThis as typeof globalThis & {
  localContentBudgets?: Map<string, Bucket>;
};

export function isLocalContentPreview(request: Request) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.ADMIN_PREVIEW !== "true" ||
    request.method !== "POST"
  )
    return false;
  const url = new URL(request.url);
  return (
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && Object.hasOwn(paths, url.pathname)
  );
}

export function limitLocalContentPreview(request: Request) {
  if (!isLocalContentPreview(request)) throw new Error("Local content preview is disabled.");
  const key = new URL(request.url).pathname;
  const buckets = (previewGlobal.localContentBudgets ??= new Map());
  const now = Date.now();
  for (const [name, bucket] of buckets) if (bucket.expires <= now) buckets.delete(name);
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { count: 0, expires: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count = Math.min(paths[key] + 1, bucket.count + 1);
  if (bucket.count <= paths[key]) return null;
  const retryAfter = Math.max(1, Math.ceil((bucket.expires - now) / 1000));
  return Response.json(
    { error: "Забагато запитів. Спробуйте пізніше.", retryAfter },
    { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(retryAfter) } },
  );
}
