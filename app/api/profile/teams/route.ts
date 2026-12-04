import { getCurrentUser } from "../../../lib/auth";
import { profileTeams } from "../../../lib/events/profile-teams";
import {
  cancelTeamEntry,
  inviteTeamToEvent,
  leaveOrDeleteTeam,
  respondToInvitation,
  respondToTeam,
  savePlayerTeam,
} from "../../../lib/events/team-management-server";
import { registrationResponseError } from "../../../lib/events/registration-server";
import { RegistrationError } from "../../../lib/events/registration-model";
import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { consume, limitApiRequest } from "../../../lib/auth-request";
import { readJsonBody, RequestBodyError } from "../../../lib/request-body";
export const dynamic = "force-dynamic";
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
  try {
    return Response.json(await profileTeams(user), {
      headers: { "Cache-Control": "no-store", Vary: "Cookie" },
    });
  } catch (error) {
    return registrationResponseError(error);
  }
}
export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request)) return new Response(null, { status: 403 });
  try {
    const user = await getCurrentUser();
    if (!user) throw new RegistrationError("login", 401);
    const blocked = (await limitApiRequest(request)) || (await consume("api", "email", user.email));
    if (blocked) return blocked;
    const body = await readJsonBody(request, 32768);
    const validId = Number.isSafeInteger(body.id) && body.id > 0;
    let result;
    if (body.action === "save") {
      if (body.id !== undefined && !validId) throw new RegistrationError("invalid");
      result = await savePlayerTeam(user, body, body.id);
    } else {
      if (!validId) throw new RegistrationError("invalid");
      switch (body.action) {
        case "team-accept":
        case "team-decline":
          result = await respondToTeam(user, body.id, body.action === "team-accept");
          break;
        case "delete":
        case "leave":
          result = await leaveOrDeleteTeam(user, body.id, body.action === "delete");
          break;
        case "invite-event":
          if (!Number.isSafeInteger(body.eventId) || body.eventId < 1)
            throw new RegistrationError("invalid");
          result = await inviteTeamToEvent(user, body.id, body.eventId);
          break;
        case "cancel":
          result = await cancelTeamEntry(user, body.id);
          break;
        case "accept":
        case "decline":
          if (body.action === "accept" && body.acceptedRules !== true)
            throw new RegistrationError("invalid");
          result = await respondToInvitation(user, body.id, body.action === "accept");
          break;
        default:
          throw new RegistrationError("invalid");
      }
    }
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return registrationResponseError(error);
  }
}
