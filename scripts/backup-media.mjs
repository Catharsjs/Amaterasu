import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, lstat } from "node:fs/promises";
import path from "node:path";

export async function mediaReferences(sql) {
  const rows = await sql`select json_build_array(avatar_key, photo_url)::text as data from users
    union all select data::text from site_content
    union all select concat_ws(' ',image_url,body_uk,body_en) from news_posts
    union all select concat_ws(' ',logo_url,roster::text) from player_teams
    union all select player::text from team_members
    union all select concat_ws(' ',logo_url,event_snapshot::text) from event_teams
    union all select player::text from event_invitations
    union all select concat_ws(' ',player_snapshot::text,event_snapshot::text) from event_registrations`;
  const references = new Set();
  for (const { data } of rows) {
    for (const match of (data || "").matchAll(
      /\/api\/media\/([a-f0-9-]{36}\.(?:png|jpg|webp|svg|mp4|webm))(?=[^a-z0-9.]|$)/gi,
    ))
      references.add(`content/${match[1]}`);
    for (const match of (data || "").matchAll(
      /avatars\/(?:\d+|[a-f0-9-]{36})\.(?:png|jpg|webp)(?=[^a-z0-9.]|$)/gi,
    ))
      references.add(match[0]);
  }
  return [...references].sort();
}

export async function inventoryMedia(root) {
  const files = [];
  async function walk(relative = "") {
    for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      const filename = path.join(root, name);
      const info = await lstat(filename);
      if (info.isSymbolicLink()) throw new Error("Symlinks are not permitted in backup media");
      if (info.isDirectory()) await walk(name);
      else if (info.isFile()) {
        const hash = createHash("sha256");
        for await (const bytes of createReadStream(filename)) hash.update(bytes);
        files.push({ path: name, bytes: info.size, sha256: hash.digest("hex") });
      } else throw new Error("Unsupported media file type");
    }
  }
  await walk();
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export function verifyMediaReferences(references, files) {
  const available = new Set(files.map((file) => file.path));
  if (references.some((name) => !available.has(name)))
    throw new Error("Backup contains missing referenced media; refusing publication");
}

export async function verifyMedia(root, manifest) {
  const actual = await inventoryMedia(root);
  if (JSON.stringify(actual) !== JSON.stringify(manifest.files))
    throw new Error("Restored media does not match the SHA-256 manifest");
  verifyMediaReferences(manifest.references, actual);
}
