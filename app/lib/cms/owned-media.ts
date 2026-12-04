import "server-only";
import { eq, sql } from "drizzle-orm";
import { mkdir, rename, statfs, unlink } from "node:fs/promises";
import path from "node:path";
import { getDb } from "../../../db";
import { mediaAssets, mediaDeletionJobs, mediaStorageLock, users } from "../../../db/schema";
import { RequestBodyError } from "../request-body";
import { storeMedia } from "./media-storage";
import type { AuthUser } from "../auth";
import { canManageContent } from "./config";
import { isOwner } from "../access";

function quota(name: string, fallback: number) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isSafeInteger(value) || value < 10 || value > 1_000_000)
    throw new Error("Invalid media quota");
  return value * 1024 * 1024;
}
export async function storeOwnedMedia(
  bytes: Uint8Array | string,
  extension: Parameters<typeof storeMedia>[1],
  user: AuthUser,
  namespace: "content" | "avatars" = "content",
) {
  const size = typeof bytes === "string" ? Buffer.byteLength(bytes) : bytes.byteLength;
  let written: string | undefined;
  let writtenPath: string | undefined;
  try {
    return await getDb().transaction(async (tx) => {
      // Same user lock as account deletion: a deleted account cannot publish a late upload.
      const [account] = await tx
        .select({ id: users.id, avatarKey: users.avatarKey })
        .from(users)
        .where(eq(users.id, user.id))
        .for("update");
      if (!account) throw new RequestBodyError(401);
      await tx.insert(mediaStorageLock).values({ id: 1 }).onConflictDoNothing();
      await tx.select().from(mediaStorageLock).where(eq(mediaStorageLock.id, 1)).for("update");
      const [usage] = await tx
        .select({
          total: sql<number>`coalesce(sum(${mediaAssets.bytes}),0)`,
          own: sql<number>`coalesce(sum(case when ${mediaAssets.ownerId}=${user.id} then ${mediaAssets.bytes} else 0 end),0)`,
        })
        .from(mediaAssets);
      const admin = canManageContent(user, isOwner(user.email));
      if (
        Number(usage.own) + size >
        quota(admin ? "MEDIA_ADMIN_QUOTA_MB" : "MEDIA_USER_QUOTA_MB", admin ? 2048 : 250)
      )
        throw new RequestBodyError(507, "Перевищено ліміт сховища вашого акаунта.");
      if (Number(usage.total) + size > quota("MEDIA_TOTAL_QUOTA_MB", 10240))
        throw new RequestBodyError(
          507,
          "Сховище тимчасово заповнене. Зверніться до адміністратора.",
        );
      await mkdir(path.join(process.cwd(), "data", "uploads"), { recursive: true });
      const disk = await statfs(path.join(process.cwd(), "data", "uploads"));
      if (
        disk.bavail * disk.bsize - size < 512 * 1024 * 1024 ||
        (disk.files > 0 && disk.ffree < 1024)
      )
        throw new RequestBodyError(507, "Недостатньо вільного місця для завантаження.");
      written = await storeMedia(bytes, extension);
      const filename = written.split("/").at(-1)!;
      writtenPath = path.join(process.cwd(), "data", "uploads", "content", filename);
      if (namespace === "avatars") {
        const target = path.join(process.cwd(), "data", "uploads", "avatars");
        await mkdir(target, { recursive: true });
        await rename(writtenPath, path.join(target, filename));
        writtenPath = path.join(target, filename);
        written = `avatars/${filename}`;
        await tx
          .update(users)
          .set({ avatarKey: written, updatedAt: new Date() })
          .where(eq(users.id, user.id));
        if (/^avatars\/(?:\d+|[a-f0-9-]{36})\.(png|jpg|webp)$/.test(account.avatarKey))
          await tx
            .insert(mediaDeletionJobs)
            .values({ path: account.avatarKey })
            .onConflictDoNothing();
      }
      await tx.insert(mediaAssets).values({
        file: namespace === "avatars" ? written : filename,
        ownerId: user.id,
        bytes: size,
      });
      return written;
    });
  } catch (error) {
    if (writtenPath) await unlink(writtenPath).catch(() => {});
    throw error;
  }
}
