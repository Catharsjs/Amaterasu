import { securityDeniedResponse } from "../../lib/security-log";
import { readJsonBody, RequestBodyError } from "../../lib/request-body";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../../db";
import { mediaAssets, playerTeams, teamMembers, users } from "../../../db/schema";
import { playerFromProfile } from "../../lib/events/player-profile";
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
        photoUrl: identity.photoUrl || "",
        discord: identity.discord || "",
        telegram: identity.telegram || "",
        emailVerified: identity.emailVerified === true,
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
      return await securityDeniedResponse(
        { error: "Некоректне джерело запиту." },
        { status: 403 },
        "/api/profile",
        true,
      );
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
    const contact = (key: "telegram" | "discord") => {
      if (body[key] === undefined) return identity[key] || "";
      if (
        typeof body[key] !== "string" ||
        body[key].trim().length > 100 ||
        /[\u0000-\u001f\u007f]/.test(body[key])
      )
        throw new RequestBodyError(400, "Перевірте Telegram і Discord (до 100 символів).");
      return body[key].trim();
    };
    const telegram = contact("telegram"),
      discord = contact("discord");
    const photoUrl = body.photoUrl === undefined ? identity.photoUrl || "" : body.photoUrl;
    if (
      typeof photoUrl !== "string" ||
      (photoUrl !== "" && !/^\/api\/media\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(photoUrl))
    )
      throw new RequestBodyError(400, "Фото потрібно завантажити з пристрою.");
    await getDb().transaction(async (tx) => {
      const [account] = await tx
        .select()
        .from(users)
        .where(eq(users.id, identity.id))
        .for("update");
      if (!account) throw new RequestBodyError(401);
      if (photoUrl && photoUrl !== account.photoUrl) {
        const [asset] = await tx
          .select({ file: mediaAssets.file })
          .from(mediaAssets)
          .where(
            and(
              eq(mediaAssets.file, photoUrl.split("/").at(-1)!),
              eq(mediaAssets.ownerId, identity.id),
            ),
          );
        if (!asset) throw new RequestBodyError(400, "Спочатку завантажте власну фотографію.");
      }
      const values = {
        displayName,
        firstName,
        lastName,
        nickname,
        telegram,
        discord,
        photoUrl,
        updatedAt: new Date(),
      };
      await tx.update(users).set(values).where(eq(users.id, identity.id));
      const memberships = await tx
        .select({ teamId: teamMembers.teamId })
        .from(teamMembers)
        .where(and(eq(teamMembers.userId, identity.id), eq(teamMembers.status, "accepted")));
      if (memberships.length) {
        await tx
          .select({ id: playerTeams.id })
          .from(playerTeams)
          .where(
            inArray(
              playerTeams.id,
              memberships.map((row) => row.teamId),
            ),
          )
          .orderBy(asc(playerTeams.id))
          .for("update");
        await tx
          .update(teamMembers)
          .set({ player: playerFromProfile({ ...account, ...values }) })
          .where(and(eq(teamMembers.userId, identity.id), eq(teamMembers.status, "accepted")));
        for (const { teamId } of memberships) {
          const members = await tx
            .select({ player: teamMembers.player })
            .from(teamMembers)
            .where(eq(teamMembers.teamId, teamId))
            .orderBy(asc(teamMembers.slot));
          await tx
            .update(playerTeams)
            .set({ roster: members.map((row) => row.player) })
            .where(eq(playerTeams.id, teamId));
        }
      }
    });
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
