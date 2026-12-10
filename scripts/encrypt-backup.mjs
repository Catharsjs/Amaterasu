import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, stat, mkdtemp, link, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
const [mode, input, output] = process.argv.slice(2);
const password = process.env.BACKUP_ENCRYPTION_PASSWORD;
if (
  !password ||
  /change[_ -]|local-development|example/i.test(password) ||
  password.length < 32 ||
  !input ||
  !output ||
  !["encrypt", "decrypt"].includes(mode)
)
  throw new Error("Backup encryption configuration is invalid.");
const key = (salt) =>
  scryptSync(password, salt, 32, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
// Private sibling staging; atomic publication never overwrites existing output.
const temporary = await mkdtemp(path.join(path.dirname(path.resolve(output)), ".backup-crypto-"));
const staged = path.join(temporary, "result");
const controller = new AbortController();
const stop = () => controller.abort();
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
try {
  if (mode === "encrypt") {
    const salt = randomBytes(16),
      iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(salt), iv);
    const header = Buffer.concat([Buffer.from("AMTBK001"), salt, iv]);
    cipher.setAAD(header);
    const file = await open(staged, "wx", 0o600);
    await file.write(header);
    await file.close();
    await pipeline(createReadStream(input), cipher, createWriteStream(staged, { flags: "a" }), {
      signal: controller.signal,
    });
    const append = await open(staged, "a");
    try {
      await append.write(cipher.getAuthTag());
    } finally {
      await append.close();
    }
  } else {
    const size = (await stat(input)).size;
    if (size < 52) throw new Error("Invalid backup");
    const file = await open(input, "r");
    const header = Buffer.alloc(36),
      tag = Buffer.alloc(16);
    try {
      await file.read(header, 0, 36, 0);
      await file.read(tag, 0, 16, size - 16);
    } finally {
      await file.close();
    }
    if (header.subarray(0, 8).toString() !== "AMTBK001") throw new Error("Invalid backup version");
    const cipher = createDecipheriv(
      "aes-256-gcm",
      key(header.subarray(8, 24)),
      header.subarray(24),
    );
    cipher.setAAD(header);
    cipher.setAuthTag(tag);
    await pipeline(
      size === 52 ? Readable.from([]) : createReadStream(input, { start: 36, end: size - 17 }),
      cipher,
      createWriteStream(staged, { flags: "wx", mode: 0o600 }),
      { signal: controller.signal },
    );
  }
  controller.signal.throwIfAborted();
  const completed = await open(staged, "r+");
  try {
    await completed.sync();
  } finally {
    await completed.close();
  }
  await link(staged, output);
} finally {
  process.off("SIGTERM", stop);
  process.off("SIGINT", stop);
  await rm(temporary, { recursive: true, force: true });
}
