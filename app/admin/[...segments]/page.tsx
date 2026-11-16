import { notFound, redirect } from "next/navigation";
import { requireUser } from "../../lib/auth";
import { isOwner, effectiveRole, canManageSection } from "../../lib/access";
import { canManageContent } from "../../lib/cms/config";
import AdminClient from "../admin-client";
import AdvertisingClient from "../advertising-client";
import { parseAdminRoute } from "../routes";

export const dynamic = "force-dynamic";
export default async function AdminContentPage({
  params,
  searchParams,
}: {
  params: Promise<{ segments: string[] }>;
  searchParams?: Promise<{ from?: string | string[] }>;
}) {
  const { segments } = await params;
  const route = parseAdminRoute(segments);
  if (!route) notFound();
  if (route.section === "pantheon") redirect("/admin/events");
  const query = await searchParams;
  const returnToEvent =
    route.section === "events" && route.mode === "edit" && query?.from === "event";
  if (route.section === "settings" && route.mode === "list") redirect("/admin/advertising/new");
  const preview = process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true";
  if (preview)
    return route.section === "advertising" ? (
      <AdvertisingClient key={segments.join("/")} role="owner" preview route={route} />
    ) : (
      <AdminClient
        key={segments.join("/")}
        owner={false}
        role="owner"
        preview
        route={route}
        returnToEvent={returnToEvent}
      />
    );
  const user = await requireUser(
    `/admin/${segments.join("/")}${returnToEvent ? "?from=event" : ""}`,
  );
  if (
    !canManageContent(user, isOwner(user.email)) ||
    !canManageSection(effectiveRole(user.email, user.role), route.section)
  )
    redirect("/profile");
  if (route.section === "advertising")
    return (
      <AdvertisingClient
        key={segments.join("/")}
        role={effectiveRole(user.email, user.role)}
        route={route}
      />
    );
  return (
    <AdminClient
      key={segments.join("/")}
      owner={isOwner(user.email)}
      role={effectiveRole(user.email, user.role)}
      route={route}
      returnToEvent={returnToEvent}
    />
  );
}
