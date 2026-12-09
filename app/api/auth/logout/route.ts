import { securityDeniedResponse } from "../../../lib/security-log";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { deleteCurrentSession } from "../../../lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Invalid request origin." },
      { status: 403 },
      "/api/auth/logout",
      true,
    );
  await deleteCurrentSession();
  return Response.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store", "Clear-Site-Data": '"storage"' } },
  );
}
