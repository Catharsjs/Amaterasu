import { redirect } from "next/navigation";
import { requireUser } from "../../lib/auth";
import { effectiveRole, canViewMembers } from "../../lib/access";
import MembersClient from "./members-client";
export const dynamic = "force-dynamic";
export default async function MembersPage() {
  const preview = process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true";
  if (preview) return <MembersClient role="owner" preview />;
  const user = await requireUser("/admin/members"),
    role = effectiveRole(user.email, user.role);
  if (!canViewMembers(role)) redirect("/profile");
  return <MembersClient role={role} />;
}
