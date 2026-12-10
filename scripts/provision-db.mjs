import postgres from "postgres";
import { rolePasswordCommand } from "./db-role-command.mjs";
const url = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
const role = process.env.APP_DB_USER || "amaterasu_app";
const password = process.env.APP_DB_PASSWORD;
if (!url || !/^[a-z][a-z0-9_]{2,40}$/.test(role) || !password || password.length < 32)
  throw new Error(
    "Configure migration URL and a separate APP_DB_USER/APP_DB_PASSWORD (32+ characters).",
  );
if (decodeURIComponent(new URL(url).username) === role)
  throw new Error("Runtime and migration users must differ.");
const workerRoles = [
  [process.env.AUDIT_DB_USER || "amaterasu_audit", process.env.AUDIT_DB_PASSWORD, "retention"],
  [process.env.MONITOR_DB_USER || "amaterasu_monitor", process.env.MONITOR_DB_PASSWORD, "reader"],
  [process.env.BACKUP_DB_USER || "amaterasu_backup", process.env.BACKUP_DB_PASSWORD, "backup"],
];
const migrationUser = decodeURIComponent(new URL(url).username);
const migrationPassword = decodeURIComponent(new URL(url).password);
const roleNames = [role, ...workerRoles.map(([name]) => name)];
if (new Set(roleNames).size !== roleNames.length || roleNames.includes(migrationUser))
  throw new Error("Runtime, retention, monitor, backup and migration roles must all differ.");
for (const [name, secret] of workerRoles) {
  if (
    !/^[a-z][a-z0-9_]{2,40}$/.test(name) ||
    !secret ||
    secret.length < 32 ||
    secret === password ||
    secret === migrationPassword
  )
    throw new Error(
      "Configure independent AUDIT_DB_PASSWORD, MONITOR_DB_PASSWORD and BACKUP_DB_PASSWORD (32+ chars)",
    );
}
if (new Set([password, ...workerRoles.map(([, secret]) => secret)]).size !== workerRoles.length + 1)
  throw new Error("All runtime and worker passwords must differ.");
const sql = postgres(url, { max: 1, prepare: false });
try {
  await sql.begin(async (tx) => {
    const exists = await tx`select 1 from pg_roles where rolname = ${role}`;
    const command = await rolePasswordCommand(tx, role, password, exists.length > 0);
    await tx.unsafe(command);
    await tx`alter role ${tx(role)} nosuperuser nocreatedb nocreaterole noreplication nobypassrls`;
    await tx`revoke create on schema public from public`;
    await tx`grant usage on schema public to ${tx(role)}`;
    await tx`grant select, insert, update, delete on all tables in schema public to ${tx(role)}`;
    await tx`revoke update, delete, truncate on public.security_events, public.admin_audit_logs from ${tx(role)}`;
    // Only the allocation trigger may write this permanent registry.
    await tx`revoke all on public.security_backfills, public.user_public_ids from ${tx(role)}`;
    await tx`grant usage, select on all sequences in schema public to ${tx(role)}`;
    // Migration tracking is in the drizzle schema; runtime gets no access to it.
    await tx`alter role ${tx(role)} set statement_timeout = '15s'`;
    await tx`alter role ${tx(role)} set idle_in_transaction_session_timeout = '30s'`;
  });
  for (const [name, secret, scope] of workerRoles) {
    if (!/^[a-z][a-z0-9_]{2,40}$/.test(name) || !secret || secret.length < 32 || name === role)
      throw new Error("Configure separate AUDIT_DB_PASSWORD and MONITOR_DB_PASSWORD (32+ chars)");
    await sql.begin(async (tx) => {
      const exists = await tx`select 1 from pg_roles where rolname = ${name}`;
      await tx.unsafe(await rolePasswordCommand(tx, name, secret, exists.length > 0));
      await tx`alter role ${tx(name)} nosuperuser nocreatedb nocreaterole noreplication nobypassrls`;
      await tx`grant usage on schema public to ${tx(name)}`;
      await tx`revoke all on all tables in schema public from ${tx(name)}`;
      await tx`revoke all on all sequences in schema public from ${tx(name)}`;
      if (scope === "backup") {
        await tx`alter role ${tx(name)} noinherit`;
        await tx`grant usage on schema drizzle to ${tx(name)}`;
        await tx`grant select on all tables in schema public, drizzle to ${tx(name)}`;
        await tx`grant select on all sequences in schema public, drizzle to ${tx(name)}`;
        // Only the singleton coordination row permits SELECT FOR UPDATE.
        await tx`insert into media_storage_lock(id) values(1) on conflict do nothing`;
        await tx`grant update(id) on media_storage_lock to ${tx(name)}`;
        await tx`alter role ${tx(name)} set idle_in_transaction_session_timeout = '35min'`;
      } else if (scope === "reader") await tx`grant select on security_events to ${tx(name)}`;
      else {
        await tx`grant select on admin_audit_logs, security_events, event_identity_commitments, site_content, news_posts, player_teams, team_members, event_teams, event_invitations, event_registrations, media_assets, media_deletion_jobs, media_storage_lock to ${tx(name)}`;
        await tx`grant select(id, avatar_key, photo_url) on users to ${tx(name)}`;
        await tx`grant delete on admin_audit_logs, security_events, event_identity_commitments, event_invitations, media_assets, media_deletion_jobs to ${tx(name)}`;
        await tx`grant update(expires_at) on event_identity_commitments to ${tx(name)}`;
        await tx`grant update(status) on event_teams to ${tx(name)}`;
        await tx`grant update(id) on site_content, media_storage_lock to ${tx(name)}`;
        await tx`grant insert on media_assets, media_deletion_jobs, media_storage_lock to ${tx(name)}`;
        await tx`grant update(checked_at) on media_assets to ${tx(name)}`;
      }
    });
  }
  console.info("Runtime database role provisioned without DDL or administrative privileges.");
} finally {
  await sql.end();
}
