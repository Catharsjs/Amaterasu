import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { sql } from "drizzle-orm";
import { getDb } from "../../db";
import { normalizeEmail } from "./auth-validation";
import { readJsonBody, RequestBodyError } from "./request-body";
import { logSecurityEvent } from "./security-log";

// Independent account and network budgets; successful requests also consume quota.
export const authLimits = {
  login: { ip: 30, email: 10 },
  register: { ip: 10, email: 3 },
  "request-password-reset": { ip: 10, email: 3 },
  "request-account-deletion": { ip: 10, email: 3 },
  "delete-account": { ip: 30, email: 10 },
  "verify-email": { ip: 30, email: 10 },
  "reset-password": { ip: 30, email: 10 },
  mfa: { ip: 15, email: 10 },
  read: { ip: 600, email: 300 },
  api: { ip: 120, email: 60 },
  upload: { ip: 20, email: 10 },
  "news-import": { ip: 30, email: 15 },
  integration: { ip: 30, email: 15 },
  analytics: { ip: 120, email: 120 },
} as const;
type AuthAction = keyof typeof authLimits;
const windowSeconds = 15 * 60;
const maxBodyBytes = 8 * 1024;

function errorResponse(error: string, status: number, retryAfter?: number) {
  return Response.json(
    { error, ...(retryAfter ? { retryAfter } : {}) },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
      },
    },
  );
}

function clientNetwork(request: Request) {
  // Enable only when every request passes through a proxy that overwrites this
  // header and direct access to Next.js is blocked. Never trust arbitrary XFF.
  if (process.env.AUTH_TRUST_PROXY === "true") {
    const ip = request.headers.get("x-amaterasu-client-ip")?.trim();
    if (ip && isIP(ip)) {
      // URL canonicalization collapses equivalent IPv6 spellings.
      return isIP(ip) === 6 ? new URL(`http://[${ip}]`).hostname : ip;
    }
  }
  // No verified peer address is available through the Web Request API.
  // A shared budget is safer than trusting user-controlled forwarding headers.
  if (process.env.NODE_ENV === "production")
    throw new Error("Trusted client IP is required in production.");
  return "unverified-network";
}

export async function consume(action: AuthAction, scope: "ip" | "email", identity: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET is not configured.");
  const key = createHmac("sha256", secret).update(`${action}:${scope}:${identity}`).digest("hex");
  const limit = authLimits[action][scope];
  const db = getDb();
  // Atomic UPSERT serializes competing requests across all workers/replicas.
  // Blocked requests never extend the window. Two extra states deduplicate alerts.
  const rows = await db.execute(sql`
    INSERT INTO auth_rate_limits (key, attempts, expires_at)
    VALUES (${key}, 1, statement_timestamp() + ${windowSeconds} * interval '1 second')
    ON CONFLICT (key) DO UPDATE SET
      attempts = CASE WHEN auth_rate_limits.expires_at <= statement_timestamp()
        THEN 1 ELSE LEAST(auth_rate_limits.attempts + 1, ${limit + 2}) END,
      expires_at = CASE WHEN auth_rate_limits.expires_at <= statement_timestamp()
        THEN statement_timestamp() + ${windowSeconds} * interval '1 second'
        ELSE auth_rate_limits.expires_at END
    RETURNING attempts, GREATEST(1, CEIL(EXTRACT(EPOCH FROM
      (expires_at - statement_timestamp())))) AS retry_after
  `);
  const row = rows[0] as { attempts: number; retry_after: number | string };
  if (Number(row.attempts) === limit + 1) void logSecurityEvent("rate_limited", identity);
  // Bounded, indexed cleanup. Only expired keys are removed.
  await db.execute(sql`
    DELETE FROM auth_rate_limits WHERE expires_at <= statement_timestamp() AND key IN (
      SELECT key FROM auth_rate_limits WHERE expires_at <= statement_timestamp()
      ORDER BY expires_at LIMIT 100
    )
  `);
  return Number(row.attempts) > limit
    ? errorResponse("Забагато запитів. Спробуйте пізніше.", 429, Number(row.retry_after))
    : null;
}

export async function limitApiRequest(request: Request, action: AuthAction = "api") {
  try {
    return await consume(action, "ip", clientNetwork(request));
  } catch {
    return errorResponse("Сервіс тимчасово недоступний.", 503, 60);
  }
}

export async function prepareAuthRequest(
  request: Request,
  action: AuthAction,
): Promise<Record<string, unknown> | Response> {
  try {
    const blocked = await consume(action, "ip", clientNetwork(request));
    if (blocked) return blocked;
    const fields = await readJsonBody(request, maxBodyBytes);
    const email = normalizeEmail(fields.email);
    if (email) {
      const blocked = await consume(action, "email", email);
      if (blocked) return blocked;
    }
    return fields;
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    // Never fall back to unlimited authentication when storage is unavailable.
    console.error("Authentication request guard unavailable.");
    return errorResponse("Сервіс тимчасово недоступний. Спробуйте пізніше.", 503, 60);
  }
}
