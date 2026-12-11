import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getCurrentUser, SESSION_COOKIE } from "./app/lib/auth";
import { consume, limitApiRequest } from "./app/lib/auth-request";
import { isLocalContentPreview } from "./app/lib/local-content-preview";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const nonce = randomBytes(24).toString("base64");
  const development = process.env.NODE_ENV === "development";
  const policy = `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;
  if (
    path.startsWith("/api/") &&
    !path.startsWith("/api/auth/") &&
    path !== "/api/security" &&
    path !== "/api/health" &&
    request.method !== "OPTIONS" &&
    !isLocalContentPreview(request)
  ) {
    const reading = ["GET", "HEAD"].includes(request.method);
    const action = reading
      ? "read"
      : path.includes("/media") || path.endsWith("/avatar")
        ? "upload"
        : path.startsWith("/api/games/")
          ? "integration"
          : path === "/api/analytics"
            ? "analytics"
            : "api";
    let blocked = await limitApiRequest(request, action);
    if (
      !blocked &&
      reading &&
      (path.startsWith("/api/admin/") || path.startsWith("/api/profile"))
    ) {
      try {
        const user = await getCurrentUser({
          allowPendingMfa: true,
          token: request.cookies.get(SESSION_COOKIE)?.value || "",
        });
        if (user) blocked = await consume("read", "email", String(user.id));
      } catch {
        blocked = new Response(null, { status: 503, headers: { "Retry-After": "60" } });
      }
    }
    if (blocked) {
      blocked.headers.set("Content-Security-Policy", policy);
      blocked.headers.set("X-Content-Type-Options", "nosniff");
      blocked.headers.set("X-Frame-Options", "DENY");
      return blocked;
    }
  }
  const pagePolicy = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; media-src 'self' https: data: blob:; font-src 'self' data:; connect-src 'self'${development ? " ws: wss:" : ""}; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; frame-src https://www.youtube-nocookie.com`;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", pagePolicy);
  requestHeaders.set("x-nonce", nonce);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path === "/profile" ||
    path.startsWith("/profile/") ||
    path === "/security" ||
    path === "/login" ||
    path === "/register" ||
    path.startsWith("/api/") ||
    /^\/events\/[^/]+\/register\/?$/.test(path)
  )
    response.headers.set("X-Robots-Tag", "noindex, follow");
  // Media handlers provide a stricter sandbox policy of their own.
  if (!path.startsWith("/api/media/")) response.headers.set("Content-Security-Policy", pagePolicy);
  if (
    path.startsWith("/admin") ||
    path === "/security" ||
    path.startsWith("/api/admin/") ||
    path.startsWith("/api/profile")
  )
    response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: [
    "/((?!api/admin/media(?:/|$)|api/media/|_next/static|_next/image|favicon.ico|assets/|fonts/|icons/|.*\\.(?:png|jpg|jpeg|webp|svg|woff2?|ttf)$).*)",
  ],
};
