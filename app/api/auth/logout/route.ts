import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { deleteCurrentSession } from "../../../lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  await deleteCurrentSession();
  return Response.json({ ok: true });
}
