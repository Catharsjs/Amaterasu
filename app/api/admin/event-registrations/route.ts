import { securityDeniedResponse } from "../../../lib/security-log";
import { requireAdminSecurity } from "../../../lib/auth";
import { getCurrentUser } from "../../../lib/auth";
import { canManageSection, effectiveRole } from "../../../lib/access";
import { getDb } from "../../../../db";
import { eventInvitations } from "../../../../db/schema";
import { inArray } from "drizzle-orm";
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
      return await securityDeniedResponse(
        { error: "Доступ заборонено." },
        { status: 403 },
        "/api/admin/event-registrations",
        false,
      );
    const id = new URL(request.url).searchParams.get("eventId");
    if (id !== null && (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))))
      return Response.json({ error: "Некоректний ID події." }, { status: 400 });
    const rows = await eventRegistrationRows(
      id === null ? undefined : Number(id),
      new URL(request.url).searchParams.get("cursor") || "",
    );
    const invitations = await getDb()
      .select()
      .from(eventInvitations)
      .where(
        inArray(
          eventInvitations.teamId,
          rows.teams.map((team) => team.id),
        ),
      )
      .limit(1000);
    return Response.json(
      {
        nextCursor: rows.nextCursor,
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
