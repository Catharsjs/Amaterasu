import { redirect } from "next/navigation";
import { requireUser } from "../../lib/auth";
import { canManageSection, effectiveRole } from "../../lib/access";
import EventHistoryClient from "./event-history-client";
export const dynamic = "force-dynamic";
export default async function EventHistoryPage() {
  if (process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true")
    return <EventHistoryClient role="owner" preview />;
  const user = await requireUser("/admin/event-history");
  const role = effectiveRole(user.email, user.role);
  if (!canManageSection(role, "events")) redirect("/profile");
  return <EventHistoryClient role={role} />;
}
