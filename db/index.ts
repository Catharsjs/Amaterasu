import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  postgresClient?: ReturnType<typeof postgres>;
};

function databaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is not configured.");
  return value;
}

export function getDb() {
  // Share one pool per process across SSR and API reads, including hot reloads.
  const client =
    globalForDb.postgresClient ??
    postgres(databaseUrl(), {
      max: process.env.NODE_ENV === "production" ? 10 : 3,
      prepare: false,
    });
  globalForDb.postgresClient = client;
  return drizzle(client, { schema });
}
