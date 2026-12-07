import { readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
const mediaName = /^[a-f0-9-]{36}\.(png|jpg|webp|svg|mp4|webm)$/;
async function referenced(tx, file) {
  if (file.startsWith("avatars/"))
    return (await tx`select id from users where avatar_key=${file} limit 1`).length > 0;
  const url = `/api/media/${file}`;
  const [result] = await tx`select (
    exists(select 1 from users where photo_url=${url}) or
    exists(select 1 from site_content where position(${url} in data::text)>0) or
    exists(select 1 from news_posts where position(${url} in concat_ws(' ',image_url,body_uk,body_en))>0) or
    exists(select 1 from player_teams where logo_url=${url} or position(${url} in roster::text)>0) or
    exists(select 1 from team_members where position(${url} in player::text)>0) or
    exists(select 1 from event_teams where logo_url=${url} or position(${url} in event_snapshot::text)>0) or
    exists(select 1 from event_invitations where position(${url} in player::text)>0) or
    exists(select 1 from event_registrations where position(${url} in player_snapshot::text)>0 or position(${url} in event_snapshot::text)>0)
  ) as used`;
  return result.used;
}
export async function maintainMedia(
  client,
  root = path.join(process.cwd(), "data", "uploads"),
  now = Date.now(),
) {
  const days = Number(process.env.MEDIA_ORPHAN_DAYS || 7);
  if (!Number.isInteger(days) || days < 1 || days > 365)
    throw new Error("Invalid MEDIA_ORPHAN_DAYS");
  const content = path.join(root, "content");
  const files = await readdir(content).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const avatars = await readdir(path.join(root, "avatars")).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  await client.begin(async (tx) => {
    await tx`insert into media_storage_lock(id) values(1) on conflict do nothing`;
    await tx`select id from media_storage_lock where id=1 for update`;
    // Reconcile legacy files and crash leftovers, so the global quota includes them.
    for (const file of files) {
      if (!mediaName.test(file) && !/^[a-f0-9-]{36}\.(png|jpg|webp|svg|mp4|webm)\.part$/.test(file))
        continue;
      const info = await stat(path.join(content, file)).catch((error) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (!info?.isFile()) continue;
      if (file.endsWith(".part")) {
        if (info.mtimeMs < now - 3600000)
          await unlink(path.join(content, file)).catch((error) => {
            if (error.code !== "ENOENT") throw error;
          });
        continue;
      }
      await tx`insert into media_assets(file,bytes,created_at) values(${file},${info.size},${info.mtime}) on conflict do nothing`;
    }
    for (const file of avatars) {
      if (!/^(?:\d+|[a-f0-9-]{36})\.(jpg|png|webp)$/.test(file)) continue;
      const info = await stat(path.join(root, "avatars", file)).catch((error) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (!info?.isFile()) continue;
      const key = `avatars/${file}`;
      await tx`insert into media_assets(file,owner_id,bytes,created_at) values(${key},(select id from users where avatar_key=${key} limit 1),${info.size},${info.mtime}) on conflict do nothing`;
    }
    const old =
      await tx`select file from media_assets where created_at<${new Date(now - days * 86400000)} order by checked_at, file limit 1000`;
    for (const { file } of old) {
      await tx`update media_assets set checked_at=${new Date(now)} where file=${file}`;
      if (
        (mediaName.test(file) || /^avatars\/(?:\d+|[a-f0-9-]{36})\.(jpg|png|webp)$/.test(file)) &&
        !(await referenced(tx, file))
      )
        await tx`insert into media_deletion_jobs(path) values(${file.startsWith("avatars/") ? file : `content/${file}`}) on conflict do nothing`;
    }
    const jobs = await tx`select path from media_deletion_jobs order by path limit 1000`;
    for (const job of jobs) {
      if (
        !/^(?:avatars\/(?:\d+|[a-f0-9-]{36})\.(png|jpg|webp)|content\/[a-f0-9-]{36}\.(png|jpg|webp|svg|mp4|webm))$/.test(
          job.path,
        )
      )
        throw new Error("Unsafe media deletion job");
      const file = job.path.split("/").at(-1);
      if (job.path.startsWith("content/") && (await referenced(tx, file))) {
        await tx`delete from media_deletion_jobs where path=${job.path}`;
        continue;
      }
      if (job.path.startsWith("avatars/")) {
        const active = await tx`select id from users where avatar_key=${job.path} limit 1`;
        if (active.length) {
          await tx`delete from media_deletion_jobs where path=${job.path}`;
          continue;
        }
      }
      // A committed deletion job makes a filesystem failure retryable on the next run.
      await unlink(path.join(root, job.path)).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
      const key = job.path.startsWith("content/") ? file : job.path;
      await tx`delete from media_assets where file=${key}`;
      await tx`delete from media_deletion_jobs where path=${job.path}`;
    }
  });
}
