/* eslint-disable @typescript-eslint/no-require-imports -- Exercise real routes and PostgreSQL transactions in isolation. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");
const { eq } = require("drizzle-orm");
let database,
  identity = null;
const origin = "https://registration.test";
const sandboxParent = path.resolve(os.tmpdir());
const sandboxPrefix = "amaterasu-media-test-";
const sandboxRoot = fs.mkdtempSync(path.join(sandboxParent, sandboxPrefix));
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const testModule = { exports: {} };
  cache.set(file, testModule);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (name) => {
    if (name === "server-only") return {};
    if (!name.startsWith(".")) return require(name);
    let target = path.resolve(path.dirname(file), name);
    if (target === path.resolve("db")) return { getDb: () => database };
    if (target === path.resolve("app/lib/auth"))
      return { getCurrentUser: async () => identity, requireAdminSecurity: async () => null };
    if (target === path.resolve("app/lib/analytics/registration-server"))
      return { recordRegistrationAnalytics: async () => {} };
    if (!path.extname(target)) target += ".ts";
    if (target.endsWith(".json")) return JSON.parse(fs.readFileSync(target, "utf8"));
    return load(target);
  };
  vm.runInNewContext(
    code,
    {
      module: testModule,
      exports: testModule.exports,
      require: localRequire,
      process: {
        cwd: () => sandboxRoot,
        env: {
          NODE_ENV: "test",
          MEDIA_USER_QUOTA_MB: "10",
          MEDIA_ADMIN_QUOTA_MB: "10",
          MEDIA_TOTAL_QUOTA_MB: "20",
          AUTH_SECRET: "registration-test-only-secret-".repeat(3),
          PUBLIC_SITE_URL: origin,
        },
      },
      Date,
      Buffer,
      Request,
      Response,
      Headers,
      URL,
      TextDecoder,
      Uint8Array,
      setTimeout,
      clearTimeout,
      console: { info() {}, error: console.error },
    },
    { filename: file },
  );
  return testModule.exports;
}
async function main() {
  const client = new PGlite();
  try {
    for (const file of fs
      .readdirSync("drizzle-pg")
      .filter((file) => file.endsWith(".sql"))
      .sort())
      await client.exec(fs.readFileSync(path.join("drizzle-pg", file), "utf8"));
    database = drizzle(client);
    const execute = database.execute.bind(database);
    database.execute = async (...args) => (await execute(...args)).rows;
    const schema = load("db/schema.ts");
    const [user] = await database
      .insert(schema.users)
      .values({
        email: "media@example.test",
        displayName: "Media",
        nickname: "Media",
        emailVerified: true,
        passwordHash: "test",
      })
      .returning();
    identity = user;
    const sharp = require("sharp");
    const png = await sharp({ create: { width: 320, height: 320, channels: 3, background: "red" } })
      .png()
      .withMetadata({ exif: { IFD0: { Artist: "Private camera" } } })
      .toBuffer();
    const { safeImage } = load("app/lib/cms/safe-image.ts");
    const clean = await safeImage(png, "png");
    const meta = await sharp(clean.bytes).metadata();
    assert.equal(meta.width, 320);
    assert.equal(meta.exif, undefined);
    assert.equal(meta.icc, undefined);
    const fake = Buffer.alloc(24);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(fake);
    fake.writeUInt32BE(1, 16);
    fake.writeUInt32BE(1, 20);
    await assert.rejects(
      () => safeImage(fake, "png"),
      (error) => error.status === 400,
    );
    const jpg = await sharp(png).jpeg().toBuffer();
    await assert.rejects(
      () => safeImage(jpg.subarray(0, Math.floor(jpg.length / 2)), "jpg"),
      (error) => error.status === 400,
    );
    const api = load("app/api/profile/team-media/route.ts");
    const request = (bytes) =>
      new Request(origin + "/api/profile/team-media", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "image/png" },
        body: bytes,
      });
    assert.equal((await api.POST(request(fake))).status, 400);
    const uploaded = await api.POST(request(png));
    assert.equal(uploaded.status, 200);
    const url = (await uploaded.json()).url;
    const name = url.split("/").at(-1);
    const root = path.join(sandboxRoot, "data", "uploads");
    assert.ok(fs.existsSync(path.join(root, "content", name)));
    assert.equal((await database.select().from(schema.mediaAssets))[0].ownerId, user.id);
    await database.insert(schema.mediaAssets).values({
      file: "00000000-0000-4000-8000-000000000000.png",
      ownerId: user.id,
      bytes: 10 * 1024 * 1024,
    });
    assert.equal((await api.POST(request(png))).status, 507);
    await database
      .delete(schema.mediaAssets)
      .where(eq(schema.mediaAssets.file, "00000000-0000-4000-8000-000000000000.png"));
    const { storeOwnedMedia } = load("app/lib/cms/owned-media.ts");
    await database
      .insert(schema.mediaAssets)
      .values({ file: "00000000-0000-4000-8000-000000000001.png", bytes: 20 * 1024 * 1024 });
    await assert.rejects(
      () => storeOwnedMedia(clean.bytes, "png", user),
      (error) => error.status === 507,
    );
    await database
      .delete(schema.mediaAssets)
      .where(eq(schema.mediaAssets.file, "00000000-0000-4000-8000-000000000001.png"));
    const parallel = await Promise.allSettled([
      storeOwnedMedia(Buffer.alloc(6 * 1024 * 1024), "mp4", user),
      storeOwnedMedia(Buffer.alloc(6 * 1024 * 1024), "mp4", user),
    ]);
    assert.equal(
      parallel.filter((result) => result.status === "fulfilled").length,
      1,
      "Concurrent uploads cannot overrun the account quota",
    );
    assert.equal(parallel.find((result) => result.status === "rejected").reason.status, 507);
    const avatar = await storeOwnedMedia(clean.bytes, "png", user, "avatars");
    assert.ok(avatar.startsWith("avatars/"));
    assert.ok(fs.existsSync(path.join(root, avatar)));
    assert.ok(!fs.existsSync(path.join(root, "content", avatar.split("/").at(-1))));
    const [updated] = await database
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, user.id));
    assert.equal(updated.avatarKey, avatar);
    // Force failure after writing a new avatar and updating its DB key: both must roll back.
    await client.exec(
      "create function reject_media() returns trigger language plpgsql as $$ begin raise exception 'test insert failure'; end $$; create trigger reject_media before insert on media_assets for each row execute function reject_media();",
    );
    const before = fs.readdirSync(path.join(root, "avatars"));
    await assert.rejects(() => storeOwnedMedia(clean.bytes, "png", user, "avatars"));
    assert.deepEqual(fs.readdirSync(path.join(root, "avatars")), before);
    assert.equal(
      (await database.select().from(schema.users).where(eq(schema.users.id, user.id)))[0].avatarKey,
      avatar,
    );
    await client.exec("drop trigger reject_media on media_assets; drop function reject_media();");
    const profilePhoto = await storeOwnedMedia(clean.bytes, "png", user);
    const profilePhotoName = profilePhoto.split("/").at(-1);
    await database
      .update(schema.users)
      .set({ photoUrl: profilePhoto })
      .where(eq(schema.users.id, user.id));
    await database
      .update(schema.mediaAssets)
      .set({ createdAt: new Date(Date.now() - 8 * 86400000) })
      .where(eq(schema.mediaAssets.file, profilePhotoName));
    const orphan = await storeOwnedMedia(clean.bytes, "png", user);
    const orphanName = orphan.split("/").at(-1);
    await database
      .update(schema.mediaAssets)
      .set({ createdAt: new Date(Date.now() - 8 * 86400000) })
      .where(eq(schema.mediaAssets.file, orphanName));
    await database
      .update(schema.mediaAssets)
      .set({ createdAt: new Date(Date.now() - 8 * 86400000) })
      .where(eq(schema.mediaAssets.file, name));
    await database
      .insert(schema.siteContent)
      .values({ kind: "team", data: { imageUrl: url }, visible: true });
    const { maintainMedia } = await import("./media-maintenance.mjs");
    const tagged = async (strings, ...values) => {
      const query = strings.reduce(
        (q, part, index) => q + part + (index < values.length ? `$${index + 1}` : ""),
        "",
      );
      const result = await client.query(query, values);
      const rows = result.rows;
      rows.count = result.affectedRows ?? rows.length;
      return rows;
    };
    await maintainMedia({ begin: (callback) => callback(tagged) }, root);
    assert.ok(
      fs.existsSync(path.join(root, "content", name)),
      "Published files must survive cleanup",
    );
    assert.ok(
      fs.existsSync(path.join(root, "content", profilePhotoName)),
      "Profile-only photos must survive cleanup",
    );
    assert.ok(
      !fs.existsSync(path.join(root, "content", orphanName)),
      "Expired unreferenced files must be removed",
    );
    assert.ok(
      fs.existsSync(path.join(root, avatar)),
      "Current private avatars must survive cleanup",
    );
    await database.insert(schema.mediaDeletionJobs).values({ path: avatar });
    await database.update(schema.users).set({ avatarKey: "" }).where(eq(schema.users.id, user.id));
    await maintainMedia({ begin: (callback) => callback(tagged) }, root);
    assert.ok(!fs.existsSync(path.join(root, avatar)));
    await database.delete(schema.users).where(eq(schema.users.id, user.id));
    await assert.rejects(
      () => storeOwnedMedia(clean.bytes, "png", user),
      (error) => error.status === 401,
    );
    console.log(
      "PASS: real PNG/JPEG decoding, metadata stripping, forged/truncated image rejection, ownership quotas, private avatars, transactional rollback, reference-aware file cleanup and deleted-account upload rejection.",
    );
  } finally {
    await client.close();
    const resolved = path.resolve(sandboxRoot);
    assert.equal(path.dirname(resolved), sandboxParent);
    assert.ok(path.basename(resolved).startsWith(sandboxPrefix));
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
