import { redirect } from "next/navigation";
import { requireUser } from "../../lib/auth";
import { canManageSection, effectiveRole } from "../../lib/access";
import AnalyticsClient from "./analytics-client";
import { readAnalytics } from "./stats-server";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const preview = process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true";
  if (preview) return <AnalyticsClient role="owner" stats={null} preview />;
  const user = await requireUser("/admin/analytics");
  const role = effectiveRole(user.email, user.role);
  if (!canManageSection(role, "analytics")) redirect("/profile");
  let stats = null;
  try {
    stats = await readAnalytics();
  } catch (error) {
    console.error("Failed to load admin analytics", error);
  }
  return <AnalyticsClient role={role} stats={stats} />;
}
