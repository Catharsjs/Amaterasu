export const adminSections = {
  news: "news",
  partners: "sponsors",
  team: "team",
  events: "events",
  pantheon: "pantheon",
  advertising: "advertising",
  socials: "settings",
} as const;
export type AdminRoute = { section: string; mode: "list" | "new" | "edit"; id?: number };
export function adminPath(section: string, id?: number | "new") {
  const slug = Object.entries(adminSections).find(([, kind]) => kind === section)?.[0];
  if (!slug) throw new Error("Unknown admin section");
  return `/admin/${slug}${id === "new" ? "/new" : id !== undefined ? `/${id}/edit` : ""}`;
}
export function parseAdminRoute(segments: string[]): AdminRoute | null {
  if (!Object.hasOwn(adminSections, segments[0])) return null;
  const section = adminSections[segments[0] as keyof typeof adminSections];
  if (!section) return null;
  if (segments.length === 1) return { section, mode: "list" };
  if (segments.length === 2 && segments[1] === "new") return { section, mode: "new" };
  if (segments.length === 3 && segments[2] === "edit" && /^-?[1-9]\d*$/.test(segments[1])) {
    const id = Number(segments[1]);
    if (Number.isSafeInteger(id)) return { section, mode: "edit", id };
  }
  return null;
}
