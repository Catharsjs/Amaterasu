import { getCurrentUser } from "../../../lib/auth";
import { canAccessAdmin, effectiveRole } from "../../../lib/access";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  return Response.json(
    {
      authenticated: Boolean(user),
      canAccessAdmin: Boolean(user && canAccessAdmin(effectiveRole(user.email, user.role))),
      user: user
        ? { displayName: user.displayName, nickname: user.nickname, email: user.email }
        : null,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
