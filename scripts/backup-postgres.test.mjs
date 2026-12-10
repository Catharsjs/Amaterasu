// Intentionally runs only in the isolated, synthetic Compose project.
import postgres from "postgres";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, readdir, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runBackup, command } from "./backup.mjs";

assert.equal(process.env.BACKUP_POSTGRES_FIXTURE, "isolated-synthetic-only");
assert.equal(process.env.PGHOST, "source");
assert.equal(process.env.PGDATABASE, "fixture");
assert.equal(process.env.RESTORE_PGHOST, "verifier");
const here = path.dirname(fileURLToPath(import.meta.url));
const adminPassword = "synthetic-admin-password-000000000000000000";
const admin = postgres({
  host: "source",
  username: "fixture_admin",
  password: adminPassword,
  database: "fixture",
  max: 3,
});
const dump = postgres({
  host: "source",
  username: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  database: "fixture",
  max: 2,
});
const dir = await mkdtemp("/tmp/amaterasu-backup-fixture-");
try {
  for (const file of (await readdir(path.join(here, "drizzle-pg")))
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    const { readFile } = await import("node:fs/promises");
    await admin.unsafe(await readFile(path.join(here, "drizzle-pg", file), "utf8"));
  }
  await admin`create schema drizzle`;
  await admin`create table drizzle.__drizzle_migrations(id serial primary key, hash text)`;
  const provision = spawn(process.execPath, [path.join(here, "provision-db.mjs")], {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_MIGRATION_URL: `postgres://fixture_admin:${adminPassword}@source/fixture`,
      APP_DB_USER: "fixture_app",
      APP_DB_PASSWORD: "synthetic-app-password-000000000000000000",
      AUDIT_DB_USER: "fixture_audit",
      AUDIT_DB_PASSWORD: "synthetic-audit-password-000000000000000000",
      MONITOR_DB_USER: "fixture_monitor",
      MONITOR_DB_PASSWORD: "synthetic-monitor-password-000000000000000000",
      BACKUP_DB_USER: process.env.PGUSER,
      BACKUP_DB_PASSWORD: process.env.PGPASSWORD,
    },
  });
  await new Promise((resolve, reject) => {
    provision.once("error", reject);
    provision.once("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`Provisioning failed (${code})`)),
    );
  });
  for (const statement of [
    "create database forbidden",
    "create role forbidden",
    "delete from users",
    "update security_events set subject='forged'",
    "create table public.forbidden(id int)",
  ])
    await assert.rejects(dump.unsafe(statement));
  await dump`select * from users`;
  const uploads = path.join(dir, "uploads"),
    directory = path.join(dir, "backups");
  await mkdir(path.join(uploads, "content"), { recursive: true });
  const filename = "11111111-1111-4111-8111-111111111111.png";
  const url = `/api/media/${filename}`;
  await writeFile(path.join(uploads, "content", filename), "SYNTHETIC MEDIA");
  await admin`insert into users(email, display_name, password_hash, photo_url) values('fixture@example.invalid','Synthetic','not-a-password',${url})`;
  let competing,
    writerStarted = false,
    writerFinished = false;
  const run = async (name, args, env, signal) => {
    if (name === "pg_dump") {
      // A real second session attempts the same lock as uploads/GC. It must wait
      // until the exported snapshot and archive have completed.
      competing = admin.begin(async (tx) => {
        writerStarted = true;
        await tx`select id from media_storage_lock where id=1 for update`;
        writerFinished = true;
      });
      while (!writerStarted) await delay(5);
      await delay(150);
      assert.equal(writerFinished, false);
    }
    if (name === "tar" && args[0] === "-czf") assert.equal(writerFinished, false);
    await command(name, args, env, signal);
  };
  const name = await runBackup({ directory, uploads, run });
  await competing;
  assert.equal(writerFinished, true);
  assert.ok((await readdir(directory)).includes(name));
  assert.ok(!(await readdir(directory)).some((file) => file.startsWith(".work-")));
  // A dangling DB reference must reject publication, even if pg_dump succeeds.
  await rm(path.join(uploads, "content", filename));
  await assert.rejects(runBackup({ directory, uploads }));
  assert.deepEqual(await readdir(directory), [name]);
  console.info(
    "PASS: PostgreSQL 17 dump grants, cross-session lock, exported snapshot, isolated restore, media hashes and missing-media rejection.",
  );
} finally {
  await dump.end();
  await admin.end();
  await rm(dir, { recursive: true, force: true });
}
