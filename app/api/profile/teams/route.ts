import { getCurrentUser } from "../../../lib/auth";
import { profileTeams } from "../../../lib/events/profile-teams";
import { cancelTeamEntry, respondToInvitation } from "../../../lib/events/team-registration-server";
import { registrationResponseError } from "../../../lib/events/registration-server";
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
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Некоректне джерело запиту." }, { status: 403 });
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
    const blocked = (await limitApiRequest(request)) || (await consume("api", "email", user.email));
    if (blocked) return blocked;
    const body = await readJsonBody(request, 2048);
    if (
      !Number.isSafeInteger(body.id) ||
      body.id < 1 ||
      !["accept", "decline", "cancel"].includes(body.action) ||
      (body.action === "accept" && body.acceptedRules !== true)
    )
      return Response.json(
        { error: "Перевірте дані та підтвердьте умови участі." },
        { status: 400 },
      );
    const result =
      body.action === "cancel"
        ? await cancelTeamEntry(user, body.id)
        : await respondToInvitation(user, body.id, body.action === "accept");
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return registrationResponseError(error);
  }
}
