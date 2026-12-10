/* eslint-disable @typescript-eslint/no-require-imports -- Isolated audit of existing modules and local tooling. */
// Regression checks: no application source, previous report, production service or dependency is modified.
// Run: node --test scripts/check-infrastructure-security.cjs
// AUD-017--020 tests now assert remediation acceptance; deployment remains a separate check.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const vm = require("node:vm");
const net = require("node:net");
const http = require("node:http");
const https = require("node:https");
const { spawn, spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
const { drizzle } = require("drizzle-orm/pglite");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "output", "security-tests");
fs.mkdirSync(output, { recursive: true });
const runRoot = fs.mkdtempSync(path.join(output, "synthetic-"));
const evidence = {
  date: new Date().toISOString().slice(0, 10),
  at: new Date().toISOString(),
  controls: {},
  findings: {},
  limitations: [],
};
const fixtureEnv = {
  NODE_ENV: "production",
  AUTH_SECRET: "phase2-synthetic-auth-".repeat(4),
  EVENT_COMMITMENT_KEY: "phase2-synthetic-event-".repeat(4),
  MFA_ENCRYPTION_KEY: "ab".repeat(32),
  OWNER_EMAIL: "owner@phase2.invalid",
  PUBLIC_SITE_URL: "https://phase2.invalid",
};
const childSystemEnv = Object.fromEntries(
  [
    "PATH",
    "Path",
    "SystemRoot",
    "SYSTEMROOT",
    "WINDIR",
    "COMSPEC",
    "PATHEXT",
    "ProgramFiles",
    "ProgramFiles(x86)",
  ]
    .filter((k) => process.env[k])
    .map((k) => [k, process.env[k]]),
);
function writeEvidence() {
  fs.writeFileSync(path.join(output, "test-evidence.json"), JSON.stringify(evidence, null, 2));
}
process.on("exit", writeEvidence);
function record(name, value) {
  evidence.controls[name] = value;
  writeEvidence();
}
function finding(id, value) {
  evidence.findings[id] = { status: "Confirmed", ...value };
  writeEvidence();
}
function safePath(relative) {
  const value = path.resolve(runRoot, relative);
  assert.ok(
    value.startsWith(runRoot + path.sep),
    "Fixture path must stay inside the isolated workspace",
  );
  return value;
}
function fixtureFile(name, data) {
  const file = safePath(name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return file;
}
function runNode(script, args, env = {}) {
  return spawnSync(process.execPath, [path.join(root, script), ...args], {
    cwd: runRoot,
    env: { ...childSystemEnv, ...env },
    encoding: "utf8",
    timeout: 20000,
    windowsHide: true,
  });
}
async function migratedDb() {
  const c = new PGlite();
  for (const file of fs
    .readdirSync(path.join(root, "drizzle-pg"))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await c.exec(fs.readFileSync(path.join(root, "drizzle-pg", file), "utf8"));
  return c;
}
function loader(database, additions = {}) {
  const cache = new Map(),
    events = [],
    jar = new Map();
  function load(name) {
    const filename = path.resolve(root, name);
    if (cache.has(filename)) return cache.get(filename).exports;
    if (filename.endsWith(".json")) return JSON.parse(fs.readFileSync(filename, "utf8"));
    const mod = { exports: {} };
    cache.set(filename, mod);
    const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText;
    function localRequire(key) {
      if (key === "server-only") return {};
      if (key === "next/headers")
        return {
          cookies: async () => ({
            get: (name) => (jar.has(name) ? { value: jar.get(name) } : undefined),
            set: (name, value) => jar.set(name, value),
          }),
        };
      if (key === "next/navigation")
        return {
          redirect: (url) => {
            throw new Error(`Synthetic redirect: ${url}`);
          },
        };
      if (!key.startsWith(".")) return require(key);
      let target = path.resolve(path.dirname(filename), key);
      if (target === path.join(root, "db")) return { getDb: () => database };
      if (!path.extname(target)) target += ".ts";
      return load(target);
    }
    vm.runInNewContext(
      source,
      {
        module: mod,
        exports: mod.exports,
        require: localRequire,
        process: { env: { ...fixtureEnv }, cwd: () => runRoot },
        Buffer,
        Date,
        URL,
        Request,
        Response,
        Headers,
        Uint8Array,
        TextDecoder,
        TextEncoder,
        AbortSignal,
        setTimeout,
        clearTimeout,
        console: {
          info: (...args) => events.push(args.join(" ")),
          error: (...args) => events.push(args.join(" ")),
        },
        fetch: async () => {
          throw new Error("External network forbidden in phase 2 fixtures");
        },
        ...additions,
      },
      { filename },
    );
    return mod.exports;
  }
  return { load, events, jar };
}

test("backup encryption publishes only authenticated output (AUD-018 acceptance)", async () => {
  const env = { BACKUP_ENCRYPTION_PASSWORD: "phase2-synthetic-backup-".repeat(4) };
  const plain = Buffer.from("SYNTHETIC RESTORE FIXTURE\n".repeat(16384));
  const input = fixtureFile("crypto/input.bin", plain),
    encrypted = safePath("crypto/archive.enc"),
    restored = safePath("crypto/restored.bin");
  assert.equal(runNode("scripts/encrypt-backup.mjs", ["encrypt", input, encrypted], env).status, 0);
  assert.equal(
    runNode("scripts/encrypt-backup.mjs", ["decrypt", encrypted, restored], env).status,
    0,
  );
  assert.deepEqual(fs.readFileSync(restored), plain);
  assert.notEqual(
    fs.readFileSync(encrypted).subarray(36, 100).toString(),
    plain.subarray(0, 64).toString(),
  );
  const tampered = fs.readFileSync(encrypted);
  tampered[tampered.length - 1] ^= 1;
  const bad = fixtureFile("crypto/bad-tag.enc", tampered),
    failedOutput = safePath("crypto/failed-output.bin");
  const failure = runNode("scripts/encrypt-backup.mjs", ["decrypt", bad, failedOutput], env);
  assert.notEqual(failure.status, 0);
  assert.ok(!fs.existsSync(failedOutput));
  assert.ok(
    !fs.readdirSync(path.dirname(failedOutput)).some((name) => name.startsWith(".backup-crypto-")),
  );
  // Failed and successful operations must both preserve an existing target.
  for (const source of [bad, encrypted]) {
    const existing = fixtureFile(`crypto/existing-${path.basename(source)}.out`, "PRESERVE");
    assert.notEqual(
      runNode("scripts/encrypt-backup.mjs", ["decrypt", source, existing], env).status,
      0,
    );
    assert.equal(fs.readFileSync(existing, "utf8"), "PRESERVE");
  }
  finding("AUD-018", {
    status: "Passed",
    kind: "backup failure handling",
    authenticatedOutputOnly: true,
  });
  for (const [name, data] of [
    ["truncated", Buffer.alloc(12)],
    ["wrong-version", Buffer.alloc(64)],
  ]) {
    const file = fixtureFile(`crypto/${name}.enc`, data);
    assert.notEqual(
      runNode("scripts/encrypt-backup.mjs", ["decrypt", file, safePath(`crypto/${name}.out`)], env)
        .status,
      0,
    );
  }
  const streamTruncated = fixtureFile(
    "crypto/stream-truncated.enc",
    fs.readFileSync(encrypted).subarray(0, -10),
  );
  const streamTruncatedOut = safePath("crypto/stream-truncated.out");
  assert.notEqual(
    runNode("scripts/encrypt-backup.mjs", ["decrypt", streamTruncated, streamTruncatedOut], env)
      .status,
    0,
  );
  assert.ok(!fs.existsSync(streamTruncatedOut));
  const missingInputOut = safePath("crypto/missing-input.out");
  assert.notEqual(
    runNode(
      "scripts/encrypt-backup.mjs",
      ["encrypt", safePath("crypto/nonexistent"), missingInputOut],
      env,
    ).status,
    0,
  );
  assert.ok(!fs.existsSync(missingInputOut));
  const wrong = runNode(
    "scripts/encrypt-backup.mjs",
    ["decrypt", encrypted, safePath("crypto/wrong-key.out")],
    { BACKUP_ENCRYPTION_PASSWORD: "phase2-wrong-backup-".repeat(4) },
  );
  assert.notEqual(wrong.status, 0);
  assert.ok(!fs.existsSync(safePath("crypto/wrong-key.out")));
  for (const name of ["truncated", "wrong-version"])
    assert.ok(!fs.existsSync(safePath(`crypto/${name}.out`)));
  const empty = fixtureFile("crypto/empty", ""),
    emptyEncrypted = safePath("crypto/empty.enc"),
    emptyOut = safePath("crypto/empty.out");
  assert.equal(
    runNode("scripts/encrypt-backup.mjs", ["encrypt", empty, emptyEncrypted], env).status,
    0,
  );
  assert.equal(
    runNode("scripts/encrypt-backup.mjs", ["decrypt", emptyEncrypted, emptyOut], env).status,
    0,
  );
  assert.equal(fs.statSync(emptyOut).size, 0);
  record("backup-crypto", {
    roundTrip: true,
    tagTamperingRejected: true,
    truncationRejected: true,
    wrongKeyRejected: true,
    invalidOutputCleanup: true,
    productionRestore: "To Verify",
  });
});

test("actual provisioning SQL and fresh backup DB role (AUD-017 acceptance)", async () => {
  const c = await migratedDb();
  try {
    await c.exec(
      "create schema drizzle; create table drizzle.__drizzle_migrations(id serial primary key, hash text);",
    );
    function sqlFor(db) {
      function sql(strings, ...values) {
        if (typeof strings === "string") return { identifier: strings };
        const params = [];
        const query = strings.reduce((out, part, index) => {
          if (!index) return part;
          const value = values[index - 1];
          return (
            out +
            (value && value.identifier
              ? `"${value.identifier.replaceAll('"', '""')}"`
              : `$${params.push(value)}`) +
            part
          );
        }, "");
        return db.query(query, params).then((result) => result.rows);
      }
      sql.unsafe = (command) => db.exec(command);
      sql.begin = (callback) => db.transaction((tx) => callback(sqlFor(tx)));
      sql.end = async () => {};
      return sql;
    }
    const { rolePasswordCommand } = await import(
      pathToFileURL(path.join(root, "scripts/db-role-command.mjs")).href
    );
    const source = fs
      .readFileSync(path.join(root, "scripts/provision-db.mjs"), "utf8")
      .replace(/^import .*;\r?\n/gm, "");
    const env = {
      DATABASE_MIGRATION_URL: "postgres://postgres:synthetic@127.0.0.1/fixture",
      APP_DB_USER: "phase2_app",
      APP_DB_PASSWORD: "a".repeat(48),
      AUDIT_DB_USER: "phase2_audit",
      AUDIT_DB_PASSWORD: "b".repeat(48),
      MONITOR_DB_USER: "phase2_monitor",
      MONITOR_DB_PASSWORD: "c".repeat(48),
      BACKUP_DB_USER: "phase2_backup",
      BACKUP_DB_PASSWORD: "d".repeat(48),
    };
    await vm.runInNewContext(`(async () => {${source}\n})()`, {
      postgres: () => sqlFor(c),
      rolePasswordCommand,
      process: { env },
      URL,
      console: { info() {} },
    });
    const { mediaReferences } = await import(
      pathToFileURL(path.join(root, "scripts/backup-media.mjs")).href
    );
    await c.exec(
      "insert into users(email,display_name,password_hash,avatar_key,photo_url) values ('backup-fixture@phase2.invalid','Synthetic','not-a-password','avatars/123.png','/api/media/11111111-1111-4111-8111-111111111111.png')",
    );
    assert.deepEqual(await mediaReferences(sqlFor(c)), [
      "avatars/123.png",
      "content/11111111-1111-4111-8111-111111111111.png",
    ]);
    await c.exec("insert into security_events(event,subject) values ('synthetic','fixture');");
    const checks = [];
    async function role(name, callback) {
      await c.exec(`SET ROLE ${name}`);
      try {
        await callback();
      } finally {
        await c.exec("RESET ROLE");
      }
    }
    async function denied(sql) {
      await assert.rejects(c.exec(sql));
      checks.push({ sql, allowed: false });
    }
    await role("phase2_app", async () => {
      await c.exec("insert into security_events(event,subject) values ('synthetic','app');");
      for (const table of ["security_events", "admin_audit_logs"])
        for (const query of [
          `delete from ${table}`,
          `update ${table} set id=id`,
          `truncate ${table}`,
        ])
          await denied(query);
      await denied("select * from security_backfills");
      await denied("select * from user_public_ids");
      await denied("create table public.phase2_ddl(id int)");
    });
    await role("phase2_monitor", async () => {
      await c.exec("select count(*) from security_events");
      await denied("delete from security_events");
      await denied("select password_hash from users");
      await denied("insert into security_events(event,subject) values ('forged','fixture')");
    });
    await role("phase2_audit", async () => {
      await c.exec("select id,avatar_key,photo_url from users");
      await c.exec("delete from security_events where event='expired-synthetic'");
      await denied("select password_hash from users");
      await denied("update users set role='admin'");
      await denied("update security_events set subject='forged'");
      await denied("delete from users");
      await denied("insert into admin_audit_logs(actor_name) values ('forged')");
    });
    record("database-roles", {
      backend: "PGlite PostgreSQL engine, actual provision-db.mjs SQL",
      deniedChecks: checks,
      limitation:
        "Not a networked PostgreSQL 17 deployment; login/pg_hba/SSL/OS ACLs remain To Verify",
    });
    await role("phase2_backup", async () => {
      await c.exec(
        "select * from users; select * from security_events; select id from media_storage_lock where id=1 for update",
      );
      for (const sql of [
        "delete from users",
        "update users set role='admin'",
        "delete from security_events",
        "truncate media_storage_lock",
        "create table public.backup_ddl(id int)",
        "create database forbidden_backup_db",
        "create role forbidden_backup_role",
      ])
        await denied(sql);
    });
    const flags = (
      await c.query(
        "select rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls from pg_roles where rolname='phase2_backup'",
      )
    ).rows[0];
    assert.ok(Object.values(flags).every((value) => value === false));
    const backup = fs
      .readFileSync(path.join(root, "docker-compose.yml"), "utf8")
      .split("\n  backup:")[1]
      .split("\n  backup-verify:")[0];
    assert.match(backup, /PGUSER: \$\{BACKUP_DB_USER/);
    assert.doesNotMatch(backup, /POSTGRES_USER|POSTGRES_PASSWORD/);
    finding("AUD-017", {
      status: "Passed",
      leastPrivilegeDumpRole: true,
      restoreOnIndependentHost: true,
      actualProductionRoleFlags: "To Verify",
    });
    await c.exec(
      "create table phase2_snapshot(id integer primary key, file_name text not null); insert into phase2_snapshot values (1,'fixture.png');",
    );
    const snapshot = await c.dumpDataDir("none");
    const restored = new PGlite({ loadDataDir: snapshot });
    try {
      assert.equal(
        (await restored.query("select file_name from phase2_snapshot where id=1")).rows[0]
          .file_name,
        "fixture.png",
      );
      await assert.rejects(restored.exec("insert into phase2_snapshot values (1,'duplicate')"));
      record("synthetic-sql-restore", {
        backend: "PGlite data-directory snapshot",
        bytes: snapshot.size,
        schemaAndRowRestored: true,
        constraintRetained: true,
        pgDumpPgRestore: "To Verify",
      });
    } finally {
      await restored.close();
    }
  } finally {
    await c.close();
  }
});

test("actual route DTOs, rollback, boundaries and structured logging with synthetic data", async () => {
  const c = await migratedDb();
  try {
    const db = drizzle(c),
      execute = db.execute.bind(db);
    db.execute = async (...args) => (await execute(...args)).rows;
    const context = loader(db),
      { load, events } = context;
    const schema = load("db/schema.ts");
    const [user] = await db
      .insert(schema.users)
      .values({
        email: "member@phase2.invalid",
        displayName: "Synthetic",
        passwordHash: "synthetic-not-a-credential",
        emailVerified: true,
      })
      .returning();
    const bodies = load("app/lib/request-body.ts");
    await assert.rejects(
      bodies.readJsonBody(
        new Request("http://127.0.0.1/fixture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "[]",
        }),
        1024,
      ),
    );
    await assert.rejects(
      bodies.readJsonBody(
        new Request("http://127.0.0.1/fixture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{bad",
        }),
        1024,
      ),
    );
    const raw = new Uint8Array([0xc3, 0x28]);
    await assert.rejects(
      bodies.readJsonBody(
        new Request("http://127.0.0.1/fixture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: raw,
        }),
        1024,
      ),
    );
    const models = load("app/lib/events/registration-model.ts");
    const fixed = Date.UTC(2026, 11, 10, 10, 0);
    const data = {
      type: "tournament",
      status: "registration",
      startDate: "2026-12-10",
      startTime: "12:00",
    };
    const deadline = models.eventRegistrationDeadline(data);
    assert.ok(Number.isFinite(deadline));
    assert.equal(models.registrationOpen(data, deadline), false);
    assert.equal(models.registrationOpen(data, deadline - 1), true);
    assert.equal(models.registrationOpen({ ...data, status: "finished" }, fixed), false);
    const contentCount = (await db.select().from(schema.siteContent)).length;
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx
          .insert(schema.siteContent)
          .values({ kind: "events", data: { name: "rollback fixture" }, visible: false });
        throw new Error("Synthetic transaction failure");
      }),
    );
    assert.equal((await db.select().from(schema.siteContent)).length, contentCount);
    await db.insert(schema.newsPosts).values([
      {
        slug: "phase2-draft",
        status: "draft",
        titleUk: "PRIVATE DRAFT MARKER",
        excerptUk: "draft",
        bodyUk: "private",
        publishedAt: new Date(),
      },
      {
        slug: "phase2-published",
        status: "published",
        titleUk: "Synthetic public",
        excerptUk: "public",
        bodyUk: "public",
        publishedAt: new Date(),
      },
    ]);
    const publicRows = await load("app/lib/cms/public-data.ts").readPublicNews();
    assert.equal(publicRows.filter((row) => row.slug.startsWith("phase2-")).length, 1);
    assert.ok(publicRows.some((row) => row.slug === "phase2-published"));
    assert.ok(!JSON.stringify(publicRows).includes("PRIVATE DRAFT MARKER"));
    assert.ok(!JSON.stringify(publicRows).includes("passwordHash"));
    await load("app/lib/security-log.ts").logSecurityEvent("login_failed", user.email, {
      route: "/api/auth/login\r\nFORGED",
      status: 401,
    });
    const event = JSON.parse(events.find((value) => value.includes('"type":"security"')));
    assert.match(event.at, /Z$/);
    assert.match(event.correlationId, /^[a-f0-9-]{36}$/);
    assert.ok(!JSON.stringify(event).includes(user.email));
    assert.ok(!event.route.includes("\r") && !event.route.includes("\n"));
    record("module-integration", {
      malformedJsonUtf8ArraysRejected: true,
      deadlineEqualityRejected: true,
      rollbackAtomic: true,
      draftNewsExcluded: true,
      dtoCredentialExcluded: true,
      utcAndCorrelation: true,
      syntheticOnly: true,
    });
    const dbFailure = loader({
      insert: () => {
        throw new Error("Synthetic database unavailable");
      },
    });
    await dbFailure.load("app/lib/security-log.ts").logSecurityEvent("login_failed", user.email);
    assert.ok(dbFailure.events.some((value) => value.includes('"event":"login_failed"')));
    assert.ok(dbFailure.events.some((value) => value.includes("persistence unavailable")));
    record("log-database-failure", {
      structuredConsoleEventSurvives: true,
      persistenceFailureReported: true,
      realCollectorDelivery: "To Verify",
    });
  } finally {
    await c.close();
  }
});

test("monitor threshold, TLS options, deduplication and SMTP failure", async () => {
  const source = fs
    .readFileSync(path.join(root, "scripts/security-monitor.mjs"), "utf8")
    .replace(/^import .*;\r?\n/gm, "");
  async function monitor(failures, smtpFails = false) {
    const sent = [],
      errors = [],
      options = [],
      handlers = [];
    let tick,
      clock = Date.UTC(2026, 11, 10);
    class FixtureDate extends Date {
      static now() {
        return clock;
      }
    }
    await vm.runInNewContext(`(async()=>{${source}\n})()`, {
      postgres: () => Object.assign(async () => [{ failures }], { end: async () => {} }),
      nodemailer: {
        createTransport: (config) => {
          options.push(config);
          return {
            sendMail: async (message) => {
              if (smtpFails) throw new Error("Synthetic SMTP unavailable");
              sent.push(message);
            },
          };
        },
      },
      process: {
        env: {
          DATABASE_URL: "synthetic-only",
          SECURITY_ALERT_EMAIL: "alerts@phase2.invalid",
          SMTP_HOST: "phase2.invalid",
          SMTP_PORT: "587",
          SMTP_FROM: "fixture@phase2.invalid",
          SMTP_USER: "synthetic",
          SMTP_PASSWORD: "synthetic",
        },
        on: (...args) => handlers.push(args),
      },
      Date: FixtureDate,
      setInterval: (fn) => {
        tick = fn;
      },
      console: { error: (...args) => errors.push(args.join(" ")) },
    });
    return {
      sent,
      errors,
      options,
      handlers,
      advance: async (milliseconds) => {
        clock += milliseconds;
        await tick();
      },
    };
  }
  const quiet = await monitor(29);
  assert.equal(quiet.sent.length, 0);
  const noisy = await monitor(30);
  assert.equal(noisy.sent.length, 1);
  assert.equal(noisy.options[0].requireTLS, true);
  assert.equal(noisy.options[0].secure, false);
  await noisy.advance(60000);
  assert.equal(noisy.sent.length, 1);
  await noisy.advance(15 * 60000);
  assert.equal(noisy.sent.length, 2);
  assert.ok(
    noisy.sent.every(
      (message) => !message.text.includes("synthetic") && !message.text.includes("@"),
    ),
  );
  const down = await monitor(30, true);
  assert.equal(down.sent.length, 0);
  assert.ok(down.errors.some((value) => value.includes("Security monitor check failed")));
  record("monitor-fixture", {
    threshold: 30,
    belowThresholdQuiet: true,
    repeatedAlertDeduplicated: true,
    startTlsRequired: true,
    smtpFailureCaught: true,
    actualDeliveryAndRestartState: "To Verify; DB and SMTP boundaries mocked",
  });
});

test("bounded collector logging and supply-chain evidence (AUD-020 acceptance)", () => {
  const compose = fs.readFileSync(path.join(root, "docker-compose.yml"), "utf8"),
    collector = fs.readFileSync(path.join(root, "fluent-bit.conf"), "utf8");
  assert.match(collector, /Name stdout/);
  assert.match(collector, /Mem_Buf_Limit 5MB/);
  assert.doesNotMatch(collector, /storage.path|Name file|security.log/);
  const logging = compose.split("\n  log-collector:")[1].split("\n  db:")[0];
  assert.match(logging, /driver: local/);
  assert.match(logging, /max-size: "10m"/);
  assert.match(logging, /max-file: "5"/);
  assert.match(logging, /compress: "true"/);
  finding("AUD-020", {
    status: "Passed",
    kind: "bounded Docker local collector logs",
    rotation: "10m x 5 files",
    buffer: "5MB memory; no unbounded file output",
    actualDockerRotation: "To Verify",
  });
  const ci = fs.readFileSync(path.join(root, ".github/workflows/security.yml"), "utf8");
  assert.match(ci, /contents: read/);
  assert.doesNotMatch(ci, /pull_request_target|secrets: inherit|permissions:\s*write-all/);
  const actions = [...ci.matchAll(/uses:\s+([^\s]+)/g)].map((value) => value[1]);
  const images = [...compose.matchAll(/image:\s+([^\s]+)/g)].map((value) => value[1]);
  record("ci-and-images", {
    permissions: "contents: read",
    actions,
    actionsPinnedByFullCommit: actions.every((value) => /@[a-f0-9]{40}$/.test(value)),
    images,
    imageDigestsPinned: images.every((value) => value.includes("@sha256:")),
    untrustedTargetWorkflow: false,
  });
  const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  for (const key of ["dependencies", "devDependencies", "engines"])
    assert.deepEqual(lock.packages[""][key], manifest[key]);
  const modules = Object.entries(lock.packages).filter(([key]) => key);
  assert.ok(
    modules
      .filter(([, value]) => value.resolved)
      .every(
        ([, value]) =>
          /^https:\/\/registry\.npmjs\.org\//.test(value.resolved) &&
          /^sha(?:256|384|512)-[A-Za-z0-9+/]+=*$/.test(value.integrity),
      ),
  );
  record("lockfile", {
    rootMatches: true,
    packages: modules.length,
    resolvedRegistryAndSriSyntax: true,
    downloadedTarballIntegrity: "To Verify",
  });
});

test("coordinated snapshot, restore isolation and fail-closed backup publication (AUD-019/018 acceptance)", async () => {
  const { runBackup, command, pruneBackups } = await import(
    pathToFileURL(path.join(root, "scripts/backup.mjs")).href
  );
  const { inventoryMedia, verifyMedia } = await import(
    pathToFileURL(path.join(root, "scripts/backup-media.mjs")).href
  );
  const mediaKey = "content/11111111-1111-4111-8111-111111111111.png";
  for (const scenario of [
    "normal",
    "dump-failure",
    "archive-failure",
    "missing-media",
    "tampered-archive",
    "restore-failure",
    "encrypt-failure",
    "lock-lost",
  ]) {
    const dir = safePath(`worker-${scenario}`),
      backups = path.join(dir, "backups"),
      uploads = path.join(dir, "uploads");
    fs.mkdirSync(path.join(uploads, "content"), { recursive: true });
    fs.writeFileSync(path.join(uploads, mediaKey), "SYNTHETIC IMMUTABLE MEDIA");
    let locked = false,
      exported = false;
    const trace = [];
    const env = {
      ...childSystemEnv,
      PGHOST: "live-fixture",
      PGUSER: "dump-only",
      PGDATABASE: "fixture",
      PGPASSWORD: "synthetic-dump",
      RESTORE_PGHOST: "restore-fixture",
      RESTORE_PGUSER: "restore-admin",
      RESTORE_PGPASSWORD: "synthetic-restore",
      BACKUP_ENCRYPTION_PASSWORD: "phase2-synthetic-backup-".repeat(4),
    };
    function createClient(pg) {
      const restored = pg.PGHOST === "restore-fixture";
      const sql = async (strings) => {
        const query = strings.join("?");
        trace.push(query);
        if (query.includes("for update")) {
          locked = true;
          return [{ id: 1 }];
        }
        if (query.includes("pg_export_snapshot")) {
          assert.ok(locked);
          exported = true;
          return [{ snapshot_id: "00000003-0000001B-1" }];
        }
        if (query.startsWith("select json_build_array")) {
          if (!restored) assert.ok(exported && locked);
          return [{ data: `/api/media/${mediaKey.split("/")[1]}` }];
        }
        if (scenario === "lock-lost" && query === "select 1")
          throw new Error("Synthetic locking connection lost");
        return [];
      };
      sql.begin = async (options, callback) => {
        const nested = typeof options === "string";
        try {
          return await (nested ? callback : options)(sql);
        } finally {
          if (!nested) locked = false;
        }
      };
      sql.end = async () => {};
      return sql;
    }
    async function run(name, args, pg, signal) {
      trace.push(name);
      if (["createdb", "pg_restore", "dropdb"].includes(name)) {
        assert.equal(pg.PGHOST, "restore-fixture");
        assert.equal(pg.PGPASSWORD, "synthetic-restore");
        if (scenario === "restore-failure" && name === "pg_restore")
          throw new Error("Synthetic restore failure");
        return;
      }
      if (name === "pg_dump") {
        if (scenario === "dump-failure") throw new Error("Synthetic dump failure");
        assert.ok(locked && exported);
        assert.equal(pg.PGUSER, "dump-only");
        assert.ok(args.some((arg) => arg.startsWith("--snapshot=")));
        fs.writeFileSync(args[args.indexOf("-f") + 1], "SYNTHETIC SQL SNAPSHOT");
        if (scenario === "missing-media") fs.unlinkSync(path.join(uploads, mediaKey));
        return;
      }
      if (name === "tar" && args[0] === "-czf") {
        assert.ok(locked);
        if (scenario === "archive-failure") throw new Error("Synthetic tar failure");
      }
      if (name === process.execPath && args[1] === "encrypt" && scenario === "encrypt-failure") {
        fs.writeFileSync(args[3], "SYNTHETIC PARTIAL");
        throw new Error("Synthetic encryption failure");
      }
      await command(name, args, pg, signal);
      if (name === "tar" && args[0] === "-xzf" && scenario === "tampered-archive")
        fs.writeFileSync(path.join(args[args.indexOf("-C") + 1], mediaKey), "ALTERED");
    }
    if (scenario === "normal") {
      const name = await runBackup({ env, createClient, run, directory: backups, uploads });
      assert.ok(fs.existsSync(path.join(backups, name)));
      assert.ok(trace.indexOf("pg_dump") < trace.indexOf("createdb"));
    } else await assert.rejects(runBackup({ env, createClient, run, directory: backups, uploads }));
    assert.ok(!locked);
    const files = fs.readdirSync(backups);
    assert.equal(
      files.filter((file) => file.endsWith(".tar.enc")).length,
      scenario === "normal" ? 1 : 0,
    );
    assert.ok(!files.some((file) => file.startsWith(".work-") || file.endsWith(".partial")));
    await assert.rejects(
      runBackup({
        env: { ...env, RESTORE_PGHOST: env.PGHOST },
        createClient,
        run,
        directory: backups,
        uploads,
      }),
    );
    await assert.rejects(
      runBackup({
        env: { ...env, RESTORE_PGPASSWORD: env.PGPASSWORD },
        createClient,
        run,
        directory: backups,
        uploads,
      }),
    );
  }
  const cleanup = safePath("crash-cleanup");
  fs.mkdirSync(cleanup);
  const oldWork = path.join(cleanup, ".work-OLD123"),
    currentWork = path.join(cleanup, ".work-NEW123");
  fs.mkdirSync(oldWork);
  fs.mkdirSync(currentWork);
  fs.writeFileSync(path.join(oldWork, "plaintext"), "SYNTHETIC");
  const old = new Date(Date.now() - 32 * 86400000);
  fs.utimesSync(oldWork, old, old);
  const stale = path.join(cleanup, "old.tar.enc.partial");
  fs.writeFileSync(stale, "partial");
  fs.utimesSync(stale, old, old);
  await pruneBackups(cleanup);
  assert.ok(!fs.existsSync(oldWork) && !fs.existsSync(stale) && fs.existsSync(currentWork));
  const mediaDir = safePath("manifest-test");
  fs.mkdirSync(mediaDir);
  fs.writeFileSync(path.join(mediaDir, "x"), "original");
  const manifest = { references: ["x"], files: await inventoryMedia(mediaDir) };
  await verifyMedia(mediaDir, manifest);
  fs.writeFileSync(path.join(mediaDir, "x"), "tampered");
  await assert.rejects(verifyMedia(mediaDir, manifest));
  finding("AUD-019", {
    status: "Passed",
    lockingBeforeExport: true,
    missingAndTamperedMediaRejected: true,
    restoredReferencesChecked: true,
    pgTools: "Mocked; real tar and encryption",
  });
  record("backup-worker-harness", {
    scenarios: [
      "normal",
      "dump-failure",
      "archive-failure",
      "missing-media",
      "tampered-archive",
      "restore-failure",
      "encrypt-failure",
      "lock-lost",
    ],
    publicationFailClosed: true,
    allPrivateStagingCleaned: true,
    realPostgreSql: "To Verify",
  });
});

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(callback, milliseconds = 20000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < milliseconds) {
    try {
      return await callback();
    } catch (error) {
      last = error;
      await delay(150);
    }
  }
  throw last || new Error("Fixture startup timed out");
}
function localRequest(url, { method = "GET", headers = {}, body = "" } = {}) {
  const address = new URL(url);
  assert.equal(address.hostname, "127.0.0.1");
  return new Promise((resolve, reject) => {
    const transport = address.protocol === "https:" ? https : http;
    const request = transport.request(
      address,
      { method, headers, rejectUnauthorized: false },
      (response) => {
        const chunks = [];
        let length = 0;
        response.on("data", (chunk) => {
          length += chunk.length;
          if (length > 3 * 1024 * 1024) request.destroy(new Error("Fixture response cap"));
          else chunks.push(chunk);
        });
        response.on("end", () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    request.setTimeout(12000, () => request.destroy(new Error("Fixture request timeout")));
    request.on("error", reject);
    request.end(body);
  });
}
async function cdp(url) {
  const socket = new WebSocket(url),
    waiting = new Map();
  let id = 0;
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    const pending = waiting.get(message.id);
    if (pending) {
      waiting.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    }
  });
  return {
    close: () => socket.close(),
    call(method, params = {}) {
      return new Promise((resolve, reject) => {
        const key = ++id,
          timer = setTimeout(() => {
            waiting.delete(key);
            reject(new Error(`CDP timeout: ${method}`));
          }, 10000);
        waiting.set(key, { resolve, reject, timer });
        socket.send(JSON.stringify({ id: key, method, params }));
      });
    },
  };
}

test("real production Next HTTP headers and isolated Chrome browser", async (t) => {
  const next = path.join(root, "node_modules/next/dist/bin/next"),
    openssl = "C:/Program Files/Git/usr/bin/openssl.exe",
    chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  if (!fs.existsSync(path.join(root, ".next/BUILD_ID")) || !fs.existsSync(openssl)) {
    evidence.limitations.push(
      "Actual Next HTTP fixture unavailable: build or local certificate tool absent",
    );
    t.skip("Existing build/local certificate tool required; no installation attempted");
    return;
  }
  const dir = safePath("http-runtime");
  fs.mkdirSync(dir, { recursive: true });
  for (const name of [".next", "node_modules"])
    await fsp.symlink(
      path.join(root, name),
      path.join(dir, name),
      process.platform === "win32" ? "junction" : "dir",
    );
  fs.mkdirSync(path.join(dir, "public"));
  for (const entry of fs.readdirSync(path.join(root, "public"), { withFileTypes: true })) {
    if (entry.isDirectory())
      await fsp.symlink(
        path.join(root, "public", entry.name),
        path.join(dir, "public", entry.name),
        process.platform === "win32" ? "junction" : "dir",
      );
    else
      fs.copyFileSync(path.join(root, "public", entry.name), path.join(dir, "public", entry.name));
  }
  fs.writeFileSync(
    path.join(dir, "public", "phase2-csp.html"),
    '<!doctype html><html><head><base href="https://blocked.phase2.invalid/"><script>window.__phase2InlineExecuted=true;</script></head><body><p id="phase2">Synthetic CSP fixture</p></body></html>',
  );
  fs.copyFileSync(path.join(root, "next.config.ts"), path.join(dir, "next.config.ts"));
  fs.copyFileSync(path.join(root, "package.json"), path.join(dir, "package.json"));
  fs.mkdirSync(path.join(dir, "app"));
  fs.mkdirSync(path.join(dir, "tmp"));
  const keyFile = path.join(dir, "fixture.key"),
    certFile = path.join(dir, "fixture.crt");
  const generated = spawnSync(
    openssl,
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:3072",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=IP:127.0.0.1,DNS:localhost",
      "-keyout",
      keyFile,
      "-out",
      certFile,
    ],
    { encoding: "utf8", windowsHide: true, timeout: 15000 },
  );
  assert.equal(generated.status, 0);
  const port = await unusedPort();
  const proxy = https.createServer(
    { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) },
    (request, response) => {
      const upstream = http.request(
        {
          hostname: "127.0.0.1",
          port,
          path: request.url,
          method: request.method,
          headers: { ...request.headers, "x-amaterasu-client-ip": "127.0.0.1" },
        },
        (result) => {
          response.writeHead(result.statusCode, result.headers);
          result.pipe(response);
        },
      );
      upstream.on("error", () => {
        if (!response.headersSent) {
          response.writeHead(502);
          response.end("Synthetic proxy upstream unavailable");
        } else response.destroy();
      });
      request.pipe(upstream);
    },
  );
  await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const base = `https://127.0.0.1:${proxy.address().port}`;
  const env = {
    ...childSystemEnv,
    ...fixtureEnv,
    PUBLIC_SITE_URL: base,
    DATABASE_URL: "postgres://phase2_app:phase2-synthetic-database-secret@127.0.0.1:1/phase2",
    APP_DB_USER: "phase2_app",
    APP_DB_PASSWORD: "phase2-synthetic-database-secret-".repeat(2),
    AUTH_TRUST_PROXY: "true",
    ADMIN_PREVIEW: "false",
    EMAIL_DEV_MODE: "false",
    SMTP_HOST: "phase2.invalid",
    SMTP_PORT: "587",
    SMTP_FROM: "fixture@phase2.invalid",
    SMTP_USER: "synthetic",
    SMTP_PASSWORD: "synthetic",
    DEEPL_API_KEY: "",
    NEXT_TELEMETRY_DISABLED: "1",
    TEMP: path.join(dir, "tmp"),
    TMP: path.join(dir, "tmp"),
  };
  let serverLog = "",
    browserLog = "",
    browser,
    browserCdp,
    pageCdp;
  const server = spawn(
    process.execPath,
    [next, "start", "--hostname", "127.0.0.1", "--port", String(port)],
    { cwd: dir, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  server.stdout.on("data", (data) => {
    serverLog += data;
  });
  server.stderr.on("data", (data) => {
    serverLog += data;
  });
  try {
    await until(async () => {
      const response = await localRequest(`${base}/api/auth/session`);
      assert.equal(response.status, 200);
      return response;
    });
    const samples = [];
    for (const [route, options] of [
      ["/login", {}],
      ["/phase2-missing-page", {}],
      ["/pantheon", {}],
      ["/api/auth/session", {}],
      [
        "/api/auth/login",
        {
          method: "POST",
          headers: { Origin: "https://foreign.invalid", "Content-Type": "application/json" },
          body: "{}",
        },
      ],
      [
        "/api/auth/login",
        {
          method: "POST",
          headers: { Origin: base, "Content-Type": "application/json" },
          body: "{}",
        },
      ],
      ["/api/profile", {}],
      ["/api/admin/media", { method: "POST", headers: { Origin: base } }],
      ["/api/auth/session", { method: "OPTIONS", headers: { Origin: "https://foreign.invalid" } }],
      ["/api/auth/session", { method: "TRACE", headers: { "X-Phase2-Sentinel": "synthetic" } }],
    ]) {
      const response = await localRequest(base + route, options);
      assert.ok(
        !response.body.includes(fixtureEnv.AUTH_SECRET) &&
          !response.body.includes("phase2-synthetic-database-secret"),
      );
      assert.equal(response.headers["access-control-allow-origin"], undefined);
      if (route === "/pantheon") assert.equal(response.status, 404);
      if (route === "/api/auth/session" && !options.method) {
        assert.equal(response.status, 200);
        assert.match(response.headers["cache-control"], /no-store/);
      }
      if (route === "/api/auth/login" && options.headers?.Origin === "https://foreign.invalid")
        assert.equal(response.status, 403);
      if (route === "/api/profile") {
        assert.equal(response.status, 503);
        assert.match(response.headers["cache-control"], /no-store/);
      }
      if (route === "/api/admin/media") assert.equal(response.status, 403);
      if (options.method === "TRACE") assert.notEqual(response.status, 200);
      if (options.method !== "TRACE") {
        assert.equal(
          response.headers["x-content-type-options"],
          "nosniff",
          `${route} ${options.method || "GET"}`,
        );
        assert.equal(response.headers["x-frame-options"], "DENY");
        assert.match(response.headers["strict-transport-security"], /includeSubDomains/);
      }
      samples.push({
        route,
        method: options.method || "GET",
        status: response.status,
        headers: Object.fromEntries(
          Object.entries(response.headers).filter(([name]) =>
            [
              "content-security-policy",
              "cache-control",
              "strict-transport-security",
              "x-content-type-options",
              "x-frame-options",
              "referrer-policy",
              "permissions-policy",
              "access-control-allow-origin",
            ].includes(name),
          ),
        ),
        bodySha256: createHash("sha256").update(response.body).digest("hex"),
      });
    }
    const logoutWire = await localRequest(base + "/api/auth/logout", {
      method: "POST",
      headers: { Origin: base },
    });
    assert.equal(logoutWire.status, 200);
    const clearedCookie = logoutWire.headers["set-cookie"].find((cookie) =>
      cookie.startsWith("__Host-amaterasu_session="),
    );
    for (const flag of [/; Secure/i, /; HttpOnly/i, /; SameSite=Lax/i, /; Path=\//i])
      assert.match(clearedCookie, flag);
    assert.doesNotMatch(clearedCookie, /; Domain=/i);
    record("cookie-wire", {
      source: "Actual production logout Set-Cookie, no live token",
      cookie: clearedCookie.replace(/^([^=]+)=[^;]*/, "$1=[REDACTED]"),
      clearSiteData: logoutWire.headers["clear-site-data"],
    });
    record("http-wire", {
      mode: "Production Next server; loopback TLS fixture proxy, not Caddy; deliberately unavailable synthetic DB",
      requests: samples,
      noRealEnvironmentFiles: true,
      actualCaddyCloudflareTls: "To Verify",
    });
    if (fs.existsSync(chrome)) {
      const profile = path.join(dir, "chrome-profile");
      browser = spawn(
        chrome,
        [
          "--headless=new",
          "--no-sandbox",
          "--disable-gpu",
          "--remote-debugging-address=127.0.0.1",
          "--remote-debugging-port=0",
          `--user-data-dir=${profile}`,
          "--no-first-run",
          "--disable-background-networking",
          "--disable-component-update",
          "--disable-sync",
          "--disable-extensions",
          "--ignore-certificate-errors",
          "--proxy-server=http://127.0.0.1:9",
          "--proxy-bypass-list=127.0.0.1;localhost",
          "about:blank",
        ],
        {
          env: { ...childSystemEnv, TEMP: path.join(dir, "tmp"), TMP: path.join(dir, "tmp") },
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      browser.stdout.on("data", (data) => {
        browserLog += data;
      });
      browser.stderr.on("data", (data) => {
        browserLog += data;
      });
      const devtools = await until(async () =>
        (await fsp.readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n"),
      );
      browserCdp = await cdp(`ws://127.0.0.1:${devtools[0]}${devtools[1]}`);
      const { targetId } = await browserCdp.call("Target.createTarget", { url: base + "/login" });
      const target = await until(async () => {
        const list = JSON.parse(
          (await localRequest(`http://127.0.0.1:${devtools[0]}/json/list`)).body,
        );
        const value = list.find((row) => row.id === targetId);
        assert.ok(value?.webSocketDebuggerUrl);
        return value;
      });
      pageCdp = await cdp(target.webSocketDebuggerUrl);
      await pageCdp.call("Runtime.enable");
      await pageCdp.call("Page.enable");
      await pageCdp.call("Page.navigate", { url: base + "/login" });
      await until(async () => {
        const result = await pageCdp.call("Runtime.evaluate", {
          expression:
            "JSON.stringify({href:location.href,ready:document.readyState,input:!!document.querySelector('input[type=password]')})",
          returnByValue: true,
        });
        const state = JSON.parse(result.result.value);
        fs.writeFileSync(path.join(output, "browser-navigation.json"), JSON.stringify(state));
        assert.ok(state.href.startsWith(base));
        assert.equal(state.ready, "complete");
        assert.equal(state.input, true);
      });
      const before = await pageCdp.call("Runtime.evaluate", {
        expression: `JSON.stringify({ secureContext:window.isSecureContext, passwordInput:!!document.querySelector('input[type=password]'), storageKeys:Object.keys(localStorage), indexedDBAvailable:!!window.indexedDB })`,
        returnByValue: true,
      });
      fs.writeFileSync(
        path.join(output, "browser-evaluation.json"),
        JSON.stringify(before, null, 2),
      );
      assert.equal(before.exceptionDetails, undefined);
      const browserState = JSON.parse(before.result.value);
      assert.equal(browserState.secureContext, true);
      assert.equal(browserState.passwordInput, true);
      const screenshot = await pageCdp.call("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(
        path.join(output, "browser-login.png"),
        Buffer.from(screenshot.data, "base64"),
      );
      // Parser-loaded unsigned markup exercises browser CSP without DevTools'
      // privileged Runtime.evaluate execution bypassing the page's policy.
      await pageCdp.call("Page.navigate", { url: base + "/phase2-csp.html" });
      await until(async () => {
        const result = await pageCdp.call("Runtime.evaluate", {
          expression: "!!document.getElementById('phase2') && document.readyState==='complete'",
          returnByValue: true,
        });
        assert.equal(result.result.value, true);
      });
      const blockedScript = await pageCdp.call("Runtime.evaluate", {
        expression: "window.__phase2InlineExecuted===true",
        returnByValue: true,
      });
      assert.equal(
        blockedScript.result.value,
        false,
        "The browser must enforce the nonce CSP against parser-loaded unsigned inline script",
      );
      const blockedBase = await pageCdp.call("Runtime.evaluate", {
        expression: "document.baseURI===location.href",
        returnByValue: true,
      });
      assert.equal(
        blockedBase.result.value,
        true,
        "base-uri none must prevent parser-loaded base URL changes",
      );
      const logout = await pageCdp.call("Runtime.evaluate", {
        expression: `(async()=>{localStorage.setItem('phase2-synthetic-private-marker','synthetic');const response=await fetch('/api/auth/logout',{method:'POST'});return JSON.stringify({status:response.status,clearSiteData:response.headers.get('Clear-Site-Data'),marker:localStorage.getItem('phase2-synthetic-private-marker')});})()`,
        awaitPromise: true,
        returnByValue: true,
      });
      assert.equal(logout.exceptionDetails, undefined);
      const logoutState = JSON.parse(logout.result.value);
      assert.equal(logoutState.status, 200);
      await until(async () => {
        const state = await pageCdp.call("Runtime.evaluate", {
          expression: "localStorage.getItem('phase2-synthetic-private-marker')",
          returnByValue: true,
        });
        assert.equal(state.result.value, null);
      });
      const cookies = await pageCdp.call("Network.getCookies", { urls: [base] });
      assert.ok(
        !cookies.cookies.some(
          (cookie) => cookie.name === "__Host-amaterasu_session" && cookie.value,
        ),
      );
      record("real-browser", {
        browser: "Installed headless Chrome via built-in CDP (no installed Playwright)",
        testOnlyFlags: ["--no-sandbox", "--ignore-certificate-errors"],
        before: browserState,
        unsignedInlineScriptBlocked: true,
        baseUriChangeBlocked: true,
        screenshot: "output/security-tests/browser-login.png",
        logoutStatus: logoutState.status,
        clearSiteData: logoutState.clearSiteData,
        storageMarkerCleared: true,
        noLiveSessionCookie: true,
        authenticatedAccountChangeExpiry: "To Verify; covered separately only by VM/SQL fixtures",
      });
    } else evidence.limitations.push("Real browser unavailable");
  } finally {
    fs.writeFileSync(path.join(output, "local-next-server.log"), serverLog);
    fs.writeFileSync(path.join(output, "local-chrome.log"), browserLog);
    pageCdp?.close();
    if (browserCdp) {
      try {
        await browserCdp.call("Browser.close");
      } catch {
        /* Browser closes its CDP connection. */
      }
      browserCdp.close();
    }
    if (browser && browser.exitCode === null) browser.kill();
    server.kill();
    proxy.closeAllConnections();
    await new Promise((resolve) => proxy.close(resolve));
  }
});
