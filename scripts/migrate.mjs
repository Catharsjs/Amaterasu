import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { backfillSecurity } from "./backfill-security.mjs";

const databaseUrl = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");

const client = postgres(databaseUrl, { max: 1, prepare: false });
try {
  await migrate(drizzle(client), { migrationsFolder: "drizzle-pg" });
  await client.begin(async (tx) => {
    await tx`lock table security_backfills in exclusive mode`;
    const done = await tx`select 1 from security_backfills where name='0021'`;
    if (!done.length) {
      await backfillSecurity(tx, process.env.EVENT_COMMITMENT_KEY);
      await tx`insert into security_backfills(name) values ('0021')`;
    }
  });
  console.info("Database migrations and security backfills completed.");
} finally {
  await client.end();
}
