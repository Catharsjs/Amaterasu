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
import {
  transferCaptain,
  removeTeamMember,
  swapTeamPlayers,
  inviteEventReserve,
  swapEventPlayers,
} from "../../../lib/events/team-roster-server";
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
    if (body.action === "save" || body.action === "invite-player") {
      if (body.id !== undefined && !validId) throw new RegistrationError("invalid");
      if (
        body.action === "invite-player" &&
        (!Number.isSafeInteger(body.slot) ||
          body.slot < 0 ||
          body.slot > 6 ||
          !Array.isArray(body.invitations) ||
          !body.invitations.some((entry: { slot?: number }) => entry.slot === body.slot))
      )
        throw new RegistrationError("invalid");
      result = await savePlayerTeam(
        user,
        body,
        body.id,
        body.action === "invite-player" ? body.slot : undefined,
      );
    } else {
      if (!validId) throw new RegistrationError("invalid");
      switch (body.action) {
        case "transfer-captain":
        case "invite-reserve":
          if (!Number.isSafeInteger(body.memberId) || body.memberId < 1)
            throw new RegistrationError("invalid");
          result =
            body.action === "transfer-captain"
              ? await transferCaptain(user, body.id, body.memberId)
              : await inviteEventReserve(user, body.id, body.memberId);
          break;
        case "swap-team":
        case "swap-event":
          if (
            !Number.isSafeInteger(body.starterId) ||
            !Number.isSafeInteger(body.reserveId) ||
            body.starterId < 1 ||
            body.reserveId < 1
          )
            throw new RegistrationError("invalid");
          result =
            body.action === "swap-team"
              ? await swapTeamPlayers(user, body.id, body.starterId, body.reserveId)
              : await swapEventPlayers(user, body.id, body.starterId, body.reserveId);
          break;
        case "remove-player":
          if (!Number.isSafeInteger(body.memberId) || body.memberId < 1)
            throw new RegistrationError("invalid");
          result = await removeTeamMember(user, body.id, body.memberId);
          break;
        case "team-accept":
        case "team-decline":
          result = await respondToTeam(user, body.id, body.action === "team-accept");
          break;
        case "delete":
        case "leave":
          result = await leaveOrDeleteTeam(user, body.id, body.action === "delete");
          break;
        case "invite-event":
        case "gather-team":
          if (!Number.isSafeInteger(body.eventId) || body.eventId < 1)
            throw new RegistrationError("invalid");
          result = await inviteTeamToEvent(
            user,
            body.id,
            body.eventId,
            body,
            body.action !== "gather-team",
          );
          break;
        case "cancel":
          result = await cancelTeamEntry(user, body.id);
          break;
        case "accept":
        case "decline":
          if (
            body.action === "accept" &&
            (body.acceptedRules !== true || body.lockedConsent !== true)
          )
            throw new RegistrationError("consent");
          result = await respondToInvitation(user, body.id, body.action === "accept", body);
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
