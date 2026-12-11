import type { ReactNode } from "react";
import { DraftSessionProvider } from "./draft-session";
import { SiteFooter } from "../site-chrome";
import "./admin.css";
import "./responsive.css";
import { requireUser, hasAdminMfa } from "../lib/auth";
import { redirect } from "next/navigation";
import { canAccessAdmin, effectiveRole } from "../lib/access";
import { noIndex } from "../lib/seo";

export const metadata = noIndex;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  if (!(process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true")) {
    const user = await requireUser("/admin");
    if (!canAccessAdmin(effectiveRole(user.email, user.role))) redirect("/profile");
    if (!hasAdminMfa(user)) redirect("/security");
  }
  return (
    <DraftSessionProvider
      preview={process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true"}
    >
      {children}
      <SiteFooter />
    </DraftSessionProvider>
  );
}
