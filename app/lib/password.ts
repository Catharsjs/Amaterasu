import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { compare } from "bcryptjs";
import { validPassword } from "./auth-validation";

// v1 fixes the parameters so stored hashes cannot request arbitrary work factors.
const prefix = "scrypt-v1";
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  if (!validPassword(password)) throw new Error("Invalid password length or Unicode.");
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${prefix}$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  // Bound input before doing expensive work; preserve spaces and Unicode exactly.
  if (!password.isWellFormed() || Array.from(password).length > 128) return false;
  if (/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(stored)) return compare(password, stored);
  const match = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(stored);
  if (!match) return false;
  const actual = await derive(password, Buffer.from(match[1], "hex"));
  return timingSafeEqual(actual, Buffer.from(match[2], "hex"));
}
