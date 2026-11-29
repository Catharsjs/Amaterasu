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
    // Only the allocation trigger may write this permanent registry.
    await tx`revoke all on public.user_public_ids from ${tx(role)}`;
    await tx`grant usage, select on all sequences in schema public to ${tx(role)}`;
    // Migration tracking is in the drizzle schema; runtime gets no access to it.
    await tx`alter role ${tx(role)} set statement_timeout = '15s'`;
    await tx`alter role ${tx(role)} set idle_in_transaction_session_timeout = '30s'`;
  });
  console.info("Runtime database role provisioned without DDL or administrative privileges.");
} finally {
  await sql.end();
}
