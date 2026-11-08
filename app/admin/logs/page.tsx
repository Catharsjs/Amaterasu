import { redirect } from "next/navigation";
import { requireUser } from "../../lib/auth";
import { canViewLogs, effectiveRole } from "../../lib/access";
import LogsClient from "./logs-client";
export const dynamic = "force-dynamic";
export default async function LogsPage() {
  const preview = process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true";
  if (preview) return <LogsClient role="owner" preview />;
  const user = await requireUser("/admin/logs"),
    role = effectiveRole(user.email, user.role);
  if (!canViewLogs(role)) redirect("/profile");
  return <LogsClient role={role} />;
}
