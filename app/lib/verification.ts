import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32)
    throw new Error("AUTH_SECRET must contain at least 32 characters.");
  return value;
}

export function generateVerificationCode() {
  return String(randomInt(100000, 1000000));
}

export function hashVerificationCode(userId: number, code: string) {
  return createHmac("sha256", secret()).update(`${userId}:${code}`).digest("hex");
}

export function verificationCodeMatches(userId: number, code: string, expectedHash: string) {
  const actual = Buffer.from(hashVerificationCode(userId, code), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function hashPasswordResetCode(userId: number, code: string) {
  return createHmac("sha256", secret()).update(`reset:${userId}:${code}`).digest("hex");
}

export function passwordResetCodeMatches(userId: number, code: string, expectedHash: string) {
  const actual = Buffer.from(hashPasswordResetCode(userId, code), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function hashAccountDeletionCode(userId: number, sessionId: string, code: string) {
  return createHmac("sha256", secret())
    .update(`delete-account:${userId}:${sessionId}:${code}`)
    .digest("hex");
}

export function accountDeletionCodeMatches(
  userId: number,
  sessionId: string,
  code: string,
  expectedHash: string,
) {
  const actual = Buffer.from(hashAccountDeletionCode(userId, sessionId, code), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
