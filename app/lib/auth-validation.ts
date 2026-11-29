export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// U+02BC is a Unicode letter, but here it must behave as an apostrophe separator.
export const namePattern = /^(?=.{2,30}$)(?:(?!ʼ)\p{L}\p{M}*)+(?:['’ʼ -](?:(?!ʼ)\p{L}\p{M}*)+)*$/u;
export const nicknamePattern = /^[\p{L}\p{N}_.-]{3,24}$/u;
export const profileLimits = { firstName: 30, lastName: 30, nickname: 24 } as const;

export function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase().slice(0, 254) : "";
}

export function cleanText(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  const text = value.trim().normalize("NFC");
  return text.length <= max ? text : "";
}
export function normalizeName(value: unknown, max = profileLimits.firstName) {
  return cleanText(value, max).replace(/['ʼ]/g, "’");
}
export function isNicknameConflict(error: unknown) {
  const failure = error as {
    code?: string;
    constraint_name?: string;
    cause?: { code?: string; constraint_name?: string };
  };
  return [failure, failure?.cause].some(
    (value) => value?.code === "23505" && value.constraint_name === "users_nickname_unique",
  );
}

export const passwordLimits = { min: 8, max: 64 } as const;
export function passwordTypes(value: string) {
  return [/[\p{Ll}\p{Lo}\p{Lm}]/u, /[\p{Lu}\p{Lt}]/u, /\p{N}/u, /[\p{P}\p{S}]/u].filter((pattern) =>
    pattern.test(value),
  ).length;
}
export function passwordRequirements(value: string) {
  return { uppercase: /[\p{Lu}\p{Lt}]/u.test(value), symbol: /[\p{P}\p{S}]/u.test(value) };
}
export function validPassword(value: unknown): value is string {
  if (typeof value !== "string" || !value.isWellFormed()) return false;
  const length = Array.from(value).length;
  const requirements = passwordRequirements(value);
  const common = /^(password|qwerty|123456|admin|letmein|welcome|iloveyou|пароль)[\d\W_]*$/iu.test(
    value,
  );
  return (
    length >= passwordLimits.min &&
    length <= passwordLimits.max &&
    requirements.uppercase &&
    requirements.symbol &&
    !common &&
    !/^(.)\1+$/u.test(value)
  );
}
export function passwordStrength(value: string) {
  if (!value) return 0;
  if (!validPassword(value)) return 1;
  const length = Array.from(value).length;
  if (length >= 16 && passwordTypes(value) >= 3) return 4;
  if (length >= 12 && passwordTypes(value) >= 3) return 3;
  return 2;
}
