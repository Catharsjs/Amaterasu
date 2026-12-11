import type { MetadataRoute } from "next";
import { readPublicContent, readPublicNews } from "./lib/cms/public-data";
import { pantheonRecords } from "./lib/cms/event-winners";
import { readRoster } from "./lib/cms/content-model";
import { publicPageSeo, siteUrl } from "./lib/seo";

// Read published content at request time; never require a production database during builds.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ records }, posts] = await Promise.all([readPublicContent(), readPublicNews()]);
  const entries: MetadataRoute.Sitemap = ["/", ...Object.keys(publicPageSeo)].map((path) => ({
    url: siteUrl(path),
  }));
  for (const post of posts) {
    entries.push({
      url: siteUrl(`/news/${encodeURIComponent(post.slug)}`),
      ...(post.publishedAt ? { lastModified: post.publishedAt } : {}),
    });
  }
  for (const record of records.filter((row) => row.visible && row.id > 0)) {
    if (record.kind !== "events" && record.kind !== "team") continue;
    const entry = {
      url: siteUrl(`/${record.kind}/${record.id}`),
      ...(record.updatedAt ? { lastModified: record.updatedAt } : {}),
    };
    entries.push(entry);
    if (record.kind === "events")
      entries.push({ ...entry, url: siteUrl(`/events/${record.id}/regulations`) });
  }
  for (const record of pantheonRecords(records.filter((row) => row.visible && row.id > 0))) {
    const id = record.data.eventId ? `event-${record.data.eventId}` : String(record.id);
    for (const member of readRoster(record.data.rosterJson)) {
      entries.push({
        url: siteUrl(`/pantheon/${id}/${encodeURIComponent(member.id)}`),
        ...(record.updatedAt ? { lastModified: record.updatedAt } : {}),
      });
    }
  }
  return entries;
}
