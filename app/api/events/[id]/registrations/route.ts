import { readRequestBytes, RequestBodyError } from "../../../../lib/request-body";
import { getCurrentUser } from "../../../../lib/auth";
import { publishedRecord } from "../../../../lib/cms/published-record";
import { hasValidRequestOrigin } from "../../../../lib/request-origin";
import {
  eventRegistrationRows,
  publicRegistrationRows,
  registrationResponseError,
  submitRegistration,
} from "../../../../lib/events/registration-server";
import { RegistrationError, registrationInput } from "../../../../lib/events/registration-model";
import { recordRegistrationAnalytics } from "../../../../lib/analytics/registration-server";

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
    return Response.json(
      {
        ...publicRegistrationRows(await eventRegistrationRows(id), user?.id),
        viewer: user
          ? {
              id: user.id,
              publicId: user.publicId,
              nickname: user.nickname,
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
    return Response.json({ error: "Некоректне джерело запиту." }, { status: 403 });
  try {
    const id = await eventId(context);
    const user = await getCurrentUser();
    if (!user) throw new RegistrationError("login", 401);
    const raw = new TextDecoder().decode(await readRequestBytes(request, 8192));
    if (raw.length > 8192) throw new RegistrationError("invalid", 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new RegistrationError("invalid");
    }
    const result = await submitRegistration(id, user, registrationInput(body));
    await recordRegistrationAnalytics(request, id);
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return registrationResponseError(error);
  }
}
