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
}
