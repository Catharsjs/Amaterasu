import { createHash } from "node:crypto";
import { passwordLimits, validPassword } from "./auth-validation";
import { readRequestBytes, RequestBodyError } from "./request-body";

export async function assertNewPassword(password: string) {
  if (!validPassword(password))
    throw new RequestBodyError(
      400,
      `Пароль має містити ${passwordLimits.min}–${passwordLimits.max} символи, велику літеру та спеціальний символ і не бути поширеним.`,
    );
  // k-anonymity: send only the first five SHA-1 hex characters, never the password.
  const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
  const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
    headers: { "Add-Padding": "true", "User-Agent": "Amaterasu-Password-Security" },
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok)
    throw new RequestBodyError(503, "Перевірка безпеки пароля тимчасово недоступна.");
  const request = new Request("https://local.invalid", {
    method: "POST",
    body: response.body,
    duplex: "half",
  } as RequestInit);
  const text = new TextDecoder().decode(await readRequestBytes(request, 2 * 1024 * 1024, 5000));
  if (
    !text.trim() ||
    !text.split(/\r?\n/).every((line) => !line || /^[A-F0-9]{35}:\d+$/.test(line))
  )
    throw new RequestBodyError(503, "Перевірка безпеки пароля тимчасово недоступна.");
  if (
    text.split(/\r?\n/).some((line) => {
      const [suffix, count] = line.split(":");
      return suffix === hash.slice(5) && Number(count) > 0;
    })
  )
    throw new RequestBodyError(400, "Цей пароль є у відомих витоках. Оберіть інший пароль.");
}
