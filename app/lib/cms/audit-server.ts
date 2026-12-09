import { createHmac } from "node:crypto";
import { getDb } from "../../../db";
import { adminAuditLogs } from "../../../db/schema";
import { effectiveRole } from "../access";
import type { AuthUser } from "../auth";
import type { AuditAction } from "./audit";
export async function writeAudit(
  db: Pick<ReturnType<typeof getDb>, "insert">,
  actor: AuthUser,
  entry: {
    action: AuditAction;
    targetKind: string;
    targetId: number;
    targetName: string;
    details?: Record<string, string>;
  },
) {
  await db.insert(adminAuditLogs).values({
    ...entry,
    targetName: entry.targetName.slice(0, 250),
    details: entry.details || {},
    actorId: actor.id,
    actorName:
      [actor.firstName, actor.nickname ? `"${actor.nickname}"` : "", actor.lastName]
        .filter(Boolean)
        .join(" ") ||
      actor.displayName ||
      actor.email,
    actorEmail: actor.email,
    actorRole: effectiveRole(actor.email, actor.role),
  });
  const subject = createHmac("sha256", process.env.AUTH_SECRET || "unconfigured")
    .update(String(actor.id))
    .digest("hex");
  console.info(
    JSON.stringify({
      type: "admin_audit",
      subject,
      action: entry.action,
      targetKind: entry.targetKind.slice(0, 80),
      targetId: entry.targetId,
      phase: "transaction_written",
      at: new Date().toISOString(),
    }),
  );
}
