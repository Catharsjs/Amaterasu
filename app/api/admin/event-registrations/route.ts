import { requireAdminSecurity } from "../../../lib/auth";
import { getCurrentUser } from "../../../lib/auth";
import { canManageSection, effectiveRole } from "../../../lib/access";
import { getDb } from "../../../../db";
import { eventInvitations } from "../../../../db/schema";
import { eq } from "drizzle-orm";
import {
  eventRegistrationRows,
  registrationResponseError,
} from "../../../lib/events/registration-server";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const security = await requireAdminSecurity();
  if (security) return security;
  try {
    const user = await getCurrentUser();
    if (!user || !canManageSection(effectiveRole(user.email, user.role), "events"))
      return Response.json({ error: "Доступ заборонено." }, { status: 403 });
    const id = new URL(request.url).searchParams.get("eventId");
    if (id !== null && (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))))
      return Response.json({ error: "Некоректний ID події." }, { status: 400 });
    const rows = await eventRegistrationRows(id === null ? undefined : Number(id));
    const invitations = await getDb()
      .select()
      .from(eventInvitations)
      .where(id === null ? undefined : eq(eventInvitations.eventKey, Number(id)));
    return Response.json(
      {
        registrations: rows.registrations,
        teams: rows.teams,
        invitations,
      },
      { headers: { "Cache-Control": "no-store", Vary: "Cookie" } },
    );
  } catch (error) {
    return registrationResponseError(error);
  }
}
