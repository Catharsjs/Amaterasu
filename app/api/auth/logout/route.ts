import { deleteCurrentSession } from "../../../lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  await deleteCurrentSession();
  return Response.json({ ok: true });
}
