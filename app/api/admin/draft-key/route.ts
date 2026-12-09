import { createHmac } from "node:crypto";
import { getCurrentUser, requireAdminSecurity } from "../../../lib/auth";
export async function GET() {
  const denied = await requireAdminSecurity();
  if (denied) return denied;
  const user = await getCurrentUser();
  if (!user?.sessionId || !process.env.AUTH_SECRET) return new Response(null, { status: 401 });
  const key = createHmac("sha256", process.env.AUTH_SECRET)
    .update(`draft:v2:${user.id}:${user.sessionId}`)
    .digest("hex");
  return Response.json(
    { key },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } },
  );
}
