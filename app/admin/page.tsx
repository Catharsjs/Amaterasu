import { redirect } from "next/navigation";
import { requireUser } from "../lib/auth";
import { canViewMembers, effectiveRole } from "../lib/access";

export default async function AdminPage() {
  const preview = process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true";
  if (preview) redirect("/admin/members");
  const user = await requireUser("/admin");
  const role = effectiveRole(user.email, user.role);
  redirect(canViewMembers(role) ? "/admin/members" : "/admin/news");
}
