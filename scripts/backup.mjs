import postgres from "postgres";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile, readdir, stat, link, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import {
  inventoryMedia,
  mediaReferences,
  verifyMediaReferences,
  verifyMedia,
} from "./backup-media.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export async function command(name, args, env, signal) {
  signal?.throwIfAborted();
  await new Promise((resolve, reject) => {
    const child = spawn(name, args, {
      env,
      signal,
      stdio: ["ignore", "inherit", "inherit"],
      windowsHide: true,
    });
    let failure;
    child.once("error", (error) => {
      failure = error;
    });
    child.once("close", (code) =>
      failure
        ? reject(failure)
        : code === 0
          ? resolve()
          : reject(new Error(`${name} failed (${code})`)),
    );
  });
}
function pgEnv(env, restore = false) {
  return {
    PATH: env.PATH,
    SYSTEMROOT: env.SYSTEMROOT,
    SystemRoot: env.SystemRoot,
    PGHOST: restore ? env.RESTORE_PGHOST : env.PGHOST,
    PGPORT: restore ? env.RESTORE_PGPORT || "5432" : env.PGPORT || "5432",
    PGUSER: restore ? env.RESTORE_PGUSER : env.PGUSER,
    PGPASSWORD: restore ? env.RESTORE_PGPASSWORD : env.PGPASSWORD,
    PGDATABASE: restore ? "postgres" : env.PGDATABASE,
    PGCONNECT_TIMEOUT: "10",
    PGAPPNAME: "amaterasu-backup",
  };
}
function client(env) {
  return postgres({
    host: env.PGHOST,
    port: Number(env.PGPORT),
    username: env.PGUSER,
    password: env.PGPASSWORD,
    database: env.PGDATABASE,
    max: 2,
    prepare: false,
    connect_timeout: 10,
    connection: { statement_timeout: "60s", idle_in_transaction_session_timeout: "35min" },
  });
}
export async function runBackup({
  env = process.env,
  createClient = client,
  run = command,
  directory = "/backups",
  uploads = "/uploads",
  signal,
} = {}) {
  for (const key of [
    "PGHOST",
    "PGUSER",
    "PGDATABASE",
    "PGPASSWORD",
    "RESTORE_PGHOST",
    "RESTORE_PGUSER",
    "RESTORE_PGPASSWORD",
    "BACKUP_ENCRYPTION_PASSWORD",
  ])
    if (!env[key]) throw new Error(`Missing ${key}`);
  if (env.PGHOST === env.RESTORE_PGHOST || env.PGPASSWORD === env.RESTORE_PGPASSWORD)
    throw new Error("Restore must use an independent host and credential");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const work = await mkdtemp(path.join(directory, ".work-"));
  const name = `${new Date().toISOString().replace(/[-:.]/g, "")}-${randomUUID()}.tar.enc`;
  const partial = path.join(work, "encrypted.partial");
  const liveEnv = pgEnv(env),
    restoreEnv = pgEnv(env, true);
  const db = createClient(liveEnv);
  const restoreDb = `amaterasu_restore_${randomUUID().replaceAll("-", "")}`;
  let restoreCreated = false,
    restored;
  const cryptoEnv = {
    PATH: env.PATH,
    SystemRoot: env.SystemRoot,
    BACKUP_ENCRYPTION_PASSWORD: env.BACKUP_ENCRYPTION_PASSWORD,
  };
  try {
    let manifest;
    // Existing uploads and GC both hold this same singleton row. Acquire it BEFORE
    // starting the exported snapshot, so a preceding GC cannot invalidate it.
    await db.begin(async (lock) => {
      await lock`set local lock_timeout = '30s'`;
      const rows = await lock`select id from media_storage_lock where id=1 for update`;
      if (rows.length !== 1) throw new Error("Media coordination row is missing; run provisioning");
      await db.begin("isolation level repeatable read read only", async (snapshot) => {
        const [{ snapshot_id }] = await snapshot`select pg_export_snapshot() as snapshot_id`;
        const references = await mediaReferences(snapshot);
        await run(
          "pg_dump",
          [
            "-w",
            "-Fc",
            "--no-owner",
            "--no-acl",
            `--snapshot=${snapshot_id}`,
            "-f",
            path.join(work, "database.dump"),
          ],
          liveEnv,
          signal,
        );
        await run(
          "tar",
          ["-czf", path.join(work, "uploads.tar.gz"), "-C", uploads, "."],
          liveEnv,
          signal,
        );
        manifest = { version: 1, references, files: await inventoryMedia(uploads) };
        verifyMediaReferences(references, manifest.files);
        // A lost locking connection must invalidate the entire backup, even when
        // external commands happened to finish successfully.
        await lock`select 1`;
        await snapshot`select 1`;
      });
    });
    await writeFile(path.join(work, "manifest.json"), JSON.stringify(manifest), {
      flag: "wx",
      mode: 0o600,
    });
    // Administrative SQL exists only on the isolated, disposable verifier host.
    await run("createdb", ["-w", restoreDb], restoreEnv, signal);
    restoreCreated = true;
    await run(
      "pg_restore",
      [
        "-w",
        "--exit-on-error",
        "--no-owner",
        "--no-acl",
        "-d",
        restoreDb,
        path.join(work, "database.dump"),
      ],
      restoreEnv,
      signal,
    );
    restored = createClient({ ...restoreEnv, PGDATABASE: restoreDb });
    const restoredReferences = await mediaReferences(restored);
    if (JSON.stringify(restoredReferences) !== JSON.stringify(manifest.references))
      throw new Error("Restored database references differ from the exported snapshot");
    const extracted = path.join(work, "restored-uploads");
    await mkdir(extracted);
    await run("tar", ["-xzf", path.join(work, "uploads.tar.gz"), "-C", extracted], liveEnv, signal);
    await verifyMedia(extracted, manifest);
    await run(
      "tar",
      [
        "-cf",
        path.join(work, "archive.tar"),
        "-C",
        work,
        "database.dump",
        "uploads.tar.gz",
        "manifest.json",
      ],
      liveEnv,
      signal,
    );
    await run(
      process.execPath,
      [path.join(here, "encrypt-backup.mjs"), "encrypt", path.join(work, "archive.tar"), partial],
      cryptoEnv,
      signal,
    );
    await run(
      process.execPath,
      [path.join(here, "encrypt-backup.mjs"), "decrypt", partial, path.join(work, "verified.tar")],
      cryptoEnv,
      signal,
    );
    async function digest(file) {
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(file)) hash.update(chunk);
      return hash.digest("hex");
    }
    if (
      (await digest(path.join(work, "archive.tar"))) !==
      (await digest(path.join(work, "verified.tar")))
    )
      throw new Error("Backup encryption round-trip mismatch");
    // Finish verifier cleanup before publication. Failure means no completed backup.
    await restored.end();
    restored = undefined;
    await run("dropdb", ["-w", "--if-exists", restoreDb], restoreEnv, signal);
    restoreCreated = false;
    signal?.throwIfAborted();
    await link(partial, path.join(directory, name));
    console.info(`Backup SQL, media manifest and encryption verified: ${name}`);
    return name;
  } finally {
    try {
      if (restored) await restored.end();
      if (restoreCreated) await run("dropdb", ["-w", "--if-exists", restoreDb], restoreEnv);
    } finally {
      try {
        await db.end();
      } finally {
        await rm(work, { recursive: true, force: true });
      }
    }
  }
}

export async function pruneBackups(directory, now = Date.now()) {
  // Recover crash leftovers older than a day (well beyond the 30-minute cycle
  // deadline), without deleting another recently started cycle's work.
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && /^\.work-[a-zA-Z0-9]+$/.test(entry.name)) {
      if ((await stat(file)).mtimeMs < now - 86400000)
        await rm(file, { recursive: true, force: true });
    } else if (entry.isFile() && /\.tar\.enc(?:\.sha256|\.partial)?$/.test(entry.name)) {
      const days = entry.name.endsWith(".partial") ? 1 : 30;
      if ((await stat(file)).mtimeMs < now - days * 86400000) await unlink(file);
    }
  }
}
async function main() {
  process.umask(0o077);
  await mkdir("/backups", { recursive: true, mode: 0o700 });
  const stop = new AbortController();
  for (const event of ["SIGTERM", "SIGINT"]) process.once(event, () => stop.abort());
  while (!stop.signal.aborted) {
    await pruneBackups("/backups");
    const cycle = AbortSignal.any([stop.signal, AbortSignal.timeout(30 * 60000)]);
    await runBackup({ signal: cycle });
    if (process.argv.includes("--once")) return;
    await delay(86400000, undefined, { signal: stop.signal });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  main().catch((error) => {
    console.error("Backup failed:", error.message);
    process.exitCode = 1;
  });
