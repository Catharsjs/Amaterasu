import postgres from "postgres";
import { auditRetentionDays, auditCutoff } from "./audit-retention-policy.mjs";
import { cleanupEventInvitations } from "./cleanup-event-invitations.mjs";
import { maintainMedia } from "./media-maintenance.mjs";
const days = auditRetentionDays();
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const client = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
async function cleanup() {
  try {
    const result =
      await client`delete from admin_audit_logs where created_at < ${auditCutoff(days)}`;
    await client`delete from security_events where created_at < ${auditCutoff(days)}`;
    console.info(`Audit cleanup: ${result.count} expired entries removed (${days} days).`);
  } catch (error) {
    console.error("Audit cleanup failed:", error.message);
    if (!process.argv.includes("--watch")) process.exitCode = 1;
  }
}
await cleanup();
async function cleanupInvitations() {
  try {
    await cleanupEventInvitations(client);
    await maintainMedia(client);
  } catch (error) {
    console.error("Invitation cleanup failed:", error.message);
    if (!process.argv.includes("--watch")) process.exitCode = 1;
  }
}
await cleanupInvitations();
if (process.argv.includes("--watch")) {
  // Runs independently of website traffic, including quiet periods.
  const timer = setInterval(cleanup, 60 * 60 * 1000);
  const invitationTimer = setInterval(cleanupInvitations, 60 * 1000);
  async function stop() {
    clearInterval(timer);
    clearInterval(invitationTimer);
    await client.end();
    process.exit();
  }
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
} else await client.end();
