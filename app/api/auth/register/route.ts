import { securityDeniedResponse } from "../../../lib/security-log";
import { prepareAuthRequest } from "../../../lib/auth-request";
import { assertNewPassword } from "../../../lib/password-policy";
import { RequestBodyError } from "../../../lib/request-body";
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
    return await securityDeniedResponse(
      { error: "Invalid request origin." },
      { status: 403 },
      "/api/auth/register",
      true,
    );
  let registrationEmail = "";
  const genericResponse = () => ({
    ok: true,
    email: registrationEmail,
    message:
      "Якщо дані доступні для реєстрації, код підтвердження надіслано. Якщо акаунт уже існує — увійдіть або відновіть пароль.",
  });
  try {
    const body = await prepareAuthRequest(request, "register");
    if (body instanceof Response) return body;
    const firstName = normalizeName(body.firstName, profileLimits.firstName);
    const lastName = normalizeName(body.lastName, profileLimits.lastName);
    const nickname = cleanText(body.nickname, profileLimits.nickname);
    const email = normalizeEmail(body.email);
    registrationEmail = email;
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
    await assertNewPassword(password);
    const passwordHash = await hashPassword(password);
    const generic = genericResponse();
    const [existing] = await db
      .select({ id: users.id, verified: users.emailVerified })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing?.verified) return Response.json(generic);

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
    if (!user) return Response.json(generic);
    await sendVerificationEmail(email, code);
    return Response.json({
      ...generic,
      ...(emailDevMode() ? { devCode: code } : {}),
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    // Uniqueness errors must not become an oracle for whether the email exists.
    if (isNicknameConflict(error)) return Response.json(genericResponse());
    console.error("Registration failed");
    return Response.json(
      { error: "Не вдалося створити акаунт. Спробуйте пізніше." },
      { status: 500 },
    );
  }
}
