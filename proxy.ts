import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { limitApiRequest } from "./app/lib/auth-request";
import { isLocalContentPreview } from "./app/lib/local-content-preview";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (
    path.startsWith("/api/") &&
    !path.startsWith("/api/auth/") &&
    path !== "/api/security" &&
    !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
    !isLocalContentPreview(request)
  ) {
    const action =
      path.includes("/media") || path.endsWith("/avatar")
        ? "upload"
        : path.startsWith("/api/games/")
          ? "integration"
          : path === "/api/analytics"
            ? "analytics"
            : "api";
    const blocked = await limitApiRequest(request, action);
    if (blocked) return blocked;
  }
  const nonce = randomBytes(24).toString("base64");
  const development = process.env.NODE_ENV === "development";
  const policy = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; media-src 'self' https: data: blob:; font-src 'self' data:; connect-src 'self'${development ? " ws: wss:" : ""}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; frame-src https://www.youtube-nocookie.com`;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);
  requestHeaders.set("x-nonce", nonce);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  // Media handlers provide a stricter sandbox policy of their own.
  if (!path.startsWith("/api/media/")) response.headers.set("Content-Security-Policy", policy);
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
