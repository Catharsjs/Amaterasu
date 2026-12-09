import { securityDeniedResponse } from "../../../../lib/security-log";
import { readJsonBody, RequestBodyError } from "../../../../lib/request-body";
import { getCurrentUser } from "../../../../lib/auth";
import { publishedRecord } from "../../../../lib/cms/published-record";
import { hasValidRequestOrigin } from "../../../../lib/request-origin";
import {
  eventRegistrationRows,
  publicRegistrationRows,
  registrationResponseError,
} from "../../../../lib/events/registration-server";
import { RegistrationError } from "../../../../lib/events/registration-model";
import { teamRegistrationInput } from "../../../../lib/events/team-registration-model";
import { submitTeamRegistration } from "../../../../lib/events/team-registration-server";
import { consume, limitApiRequest } from "../../../../lib/auth-request";
import { eventInvitations, eventTeams } from "../../../../../db/schema";
import { getDb } from "../../../../../db";
import { and, eq } from "drizzle-orm";
import { recordRegistrationAnalytics } from "../../../../lib/analytics/registration-server";
import { eventConsent } from "../../../../lib/events/event-consent";
import { snapshotEvent } from "../../../../lib/events/registration-transaction";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
async function eventId(context: Context) {
  const { id } = await context.params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))
    throw new RegistrationError("notFound", 404);
  return Number(id);
}
export async function GET(_request: Request, context: Context) {
  try {
    const id = await eventId(context);
    const event = await publishedRecord("events", String(id));
    if (!event) throw new RegistrationError("notFound", 404);
    const user = await getCurrentUser();
    const invitations = user
      ? await getDb()
          .select({ team: eventTeams, invitation: eventInvitations })
          .from(eventInvitations)
          .innerJoin(eventTeams, eq(eventTeams.id, eventInvitations.teamId))
          .where(
            and(
              eq(eventInvitations.eventKey, id),
              eq(eventInvitations.userId, user.id),
              eq(eventTeams.status, "confirmed"),
            ),
          )
      : [];
    const ownEntry = invitations[0]?.team;
    return Response.json(
      {
        ...publicRegistrationRows(
          await eventRegistrationRows(
            id,
            new URL(_request.url).searchParams.get("cursor") || "",
            user?.id,
            true,
          ),
          user?.id,
        ),
        rulesHash: eventConsent(snapshotEvent(event)).rulesHash,
        application: ownEntry
          ? { id: ownEntry.id, name: ownEntry.name, status: ownEntry.status }
          : null,
        viewer: user
          ? {
              id: user.id,
              publicId: user.publicId,
              nickname: user.nickname,
              firstName: user.firstName,
              lastName: user.lastName,
              email: user.email,
              profileReady: Boolean(user.firstName && user.lastName && user.nickname),
            }
          : null,
      },
      { headers: { "Cache-Control": "no-store", Vary: "Cookie" } },
    );
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return registrationResponseError(error);
  }
}
export async function POST(request: Request, context: Context) {
  if (!hasValidRequestOrigin(request))
    return await securityDeniedResponse(
      { error: "Некоректне джерело запиту." },
      { status: 403 },
      "/api/events/[id]/registrations",
      true,
    );
  try {
    const id = await eventId(context);
    const user = await getCurrentUser();
    if (!user) throw new RegistrationError("login", 401);
    const blocked = (await limitApiRequest(request)) || (await consume("api", "email", user.email));
    if (blocked) return blocked;
    const body = await readJsonBody(request, 32768);
    const result = await submitTeamRegistration(id, user, teamRegistrationInput(body));
    await recordRegistrationAnalytics(request, id);
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return registrationResponseError(error);
  }
}
