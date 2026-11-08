import { hasValidRequestOrigin } from "../../../lib/request-origin";
import { hashPassword } from "../../../lib/password";
import { eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { emailVerificationCodes, users } from "../../../../db/schema";
import {
  cleanText,
  normalizeName,
  emailPattern,
  namePattern,
  nicknamePattern,
  normalizeEmail,
  validPassword,
  profileLimits,
  isNicknameConflict,
} from "../../../lib/auth-validation";
import { emailDevMode, sendVerificationEmail } from "../../../lib/email";
import { generateVerificationCode, hashVerificationCode } from "../../../lib/verification";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const firstName = normalizeName(body.firstName, profileLimits.firstName);
    const lastName = normalizeName(body.lastName, profileLimits.lastName);
    const nickname = cleanText(body.nickname, profileLimits.nickname);
    const email = normalizeEmail(body.email);
    const password = body.password;

    if (
      !namePattern.test(firstName) ||
      !namePattern.test(lastName) ||
      !nicknamePattern.test(nickname) ||
      !emailPattern.test(email) ||
      !validPassword(password)
    ) {
      return Response.json({ error: "Перевірте правильність заповнених полів." }, { status: 400 });
    }

    const db = getDb();
    const [existing] = await db
      .select({ id: users.id, verified: users.emailVerified })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing?.verified) {
      return Response.json(
        {
          error: "Акаунт із такою електронною поштою вже існує.",
          fieldErrors: { email: "Акаунт із такою електронною поштою вже існує." },
        },
        { status: 409 },
      );
    }

    const passwordHash = await hashPassword(password);
    const displayName = `${firstName} ${lastName}`;
    const code = generateVerificationCode();
    const user = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          email,
          passwordHash,
          displayName,
          firstName,
          lastName,
          nickname,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: { passwordHash, displayName, firstName, lastName, nickname, updatedAt: new Date() },
          setWhere: eq(users.emailVerified, false),
        })
        .returning({ id: users.id });

      if (!user) return null;
      await tx
        .insert(emailVerificationCodes)
        .values({
          userId: user.id,
          codeHash: hashVerificationCode(user.id, code),
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        })
        .onConflictDoUpdate({
          target: emailVerificationCodes.userId,
          set: {
            codeHash: hashVerificationCode(user.id, code),
            attempts: 0,
            expiresAt: new Date(Date.now() + 15 * 60 * 1000),
            createdAt: new Date(),
          },
        });

      return user;
    });
    if (!user)
      return Response.json(
        { error: "Акаунт із такою електронною поштою вже існує." },
        { status: 409 },
      );
    await sendVerificationEmail(email, code);
    return Response.json({
      ok: true,
      email,
      ...(emailDevMode() ? { devCode: code } : {}),
    });
  } catch (error) {
    if (isNicknameConflict(error))
      return Response.json(
        {
          error: "Цей нікнейм уже зайнятий. Оберіть інший.",
          fieldErrors: { nickname: "Цей нікнейм уже зайнятий. Оберіть інший." },
        },
        { status: 409 },
      );
    console.error("Registration failed", error);
    return Response.json(
      { error: "Не вдалося створити акаунт. Спробуйте пізніше." },
      { status: 500 },
    );
  }
}
