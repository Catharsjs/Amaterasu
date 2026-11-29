import { readJsonBody, RequestBodyError } from "../../lib/request-body";
import { eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { users } from "../../../db/schema";
import { getCurrentUser } from "../../lib/auth";
import {
  cleanText,
  normalizeName,
  namePattern,
  nicknamePattern,
  profileLimits,
  isNicknameConflict,
} from "../../lib/auth-validation";
import { effectiveRole } from "../../lib/access";
import { hasValidRequestOrigin } from "../../lib/request-origin";

export const runtime = "nodejs";

export async function GET() {
  try {
    const identity = await getCurrentUser();
    if (!identity) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
    return Response.json({
      profile: {
        id: identity.id,
        publicId: identity.publicId,
        email: identity.email,
        displayName: identity.displayName,
        firstName: identity.firstName,
        lastName: identity.lastName,
        nickname: identity.nickname,
        avatarKey: identity.avatarKey,
        role: effectiveRole(identity.email, identity.role),
      },
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return Response.json({ error: "Профіль тимчасово недоступний." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    if (!hasValidRequestOrigin(request))
      return Response.json({ error: "Некоректне джерело запиту." }, { status: 403 });
    const identity = await getCurrentUser();
    if (!identity) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
    const body = (await readJsonBody(request, 8192)) as Record<string, unknown>;
    const firstName = normalizeName(body.firstName, profileLimits.firstName);
    const lastName = normalizeName(body.lastName, profileLimits.lastName);
    const nickname = cleanText(body.nickname, profileLimits.nickname);
    if (
      !namePattern.test(firstName) ||
      !namePattern.test(lastName) ||
      !nicknamePattern.test(nickname)
    ) {
      return Response.json({ error: "Перевірте ім’я, прізвище та нікнейм." }, { status: 400 });
    }
    const displayName = `${firstName} ${lastName}`;
    await getDb()
      .update(users)
      .set({
        displayName,
        firstName,
        lastName,
        nickname,
        updatedAt: new Date(),
      })
      .where(eq(users.id, identity.id));
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    if (isNicknameConflict(error))
      return Response.json(
        {
          error: "Цей нікнейм уже зайнятий. Оберіть інший.",
          fieldErrors: { nickname: "Цей нікнейм уже зайнятий. Оберіть інший." },
        },
        { status: 409 },
      );
    return Response.json({ error: "Не вдалося зберегти профіль." }, { status: 500 });
  }
}
