import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newMfaSecret() {
  const bytes = randomBytes(20);
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  return bits
    .match(/.{5}/g)!
    .map((part) => alphabet[parseInt(part, 2)])
    .join("");
}
function decodeBase32(secret: string) {
  if (!/^[A-Z2-7]{32}$/.test(secret)) throw new Error("Invalid MFA secret");
  const bits = [...secret]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, "0"))
    .join("");
  return Buffer.from(bits.match(/.{8}/g)!.map((part) => parseInt(part, 2)));
}
export function totp(secret: string, counter: number, digits = 6) {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(counter));
  const hash = createHmac("sha1", decodeBase32(secret)).update(bytes).digest();
  const offset = hash[19] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
}
export function matchingTotpCounter(
  secret: string,
  code: string,
  lastCounter: number,
  now = Date.now(),
) {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 30000);
  for (const counter of [current, current - 1, current + 1])
    if (
      counter > lastCounter &&
      timingSafeEqual(Buffer.from(totp(secret, counter)), Buffer.from(code))
    )
      return counter;
  return null;
}
function encryptionKey() {
  const secret = process.env.MFA_ENCRYPTION_KEY;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret))
    throw new Error("MFA_ENCRYPTION_KEY must be 32 random bytes in hex.");
  return Buffer.from(secret, "hex");
}
export function encryptMfaSecret(secret: string, userId: number) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`mfa:${userId}`));
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((bytes) => bytes.toString("base64url")).join(".");
}
export function decryptMfaSecret(value: string, userId: number) {
  const [iv, tag, data] = value.split(".").map((part) => Buffer.from(part, "base64url"));
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`mfa:${userId}`));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(data), cipher.final()]).toString("utf8");
}
export function recoveryHash(code: string) {
  return createHash("sha256").update(code.trim().toLowerCase()).digest("hex");
}
export function newRecoveryCodes() {
  return Array.from({ length: 10 }, () => randomBytes(16).toString("hex"));
}

export async function matchingRecoveryHash(code: string, hashes: string[]) {
  const clean = code.trim().toLowerCase();
  if (!/^(?:[a-f0-9]{24}|[a-f0-9]{32})$/.test(clean)) return null;
  const digest = recoveryHash(clean);
  for (const stored of hashes) {
    if (clean.length === 32 && /^[a-f0-9]{64}$/.test(stored) && stored === digest) return stored;
    const parts = /^legacy-scrypt\$([a-f0-9]{32})\$([a-f0-9]{64})$/.exec(stored);
    if (!parts) continue;
    const derived = await new Promise<Buffer>((resolve, reject) =>
      scrypt(
        digest,
        Buffer.from(parts[1], "hex"),
        32,
        { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
        (error, key) => (error ? reject(error) : resolve(key)),
      ),
    );
    if (timingSafeEqual(derived, Buffer.from(parts[2], "hex"))) return stored;
  }
  return null;
}
