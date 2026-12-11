import type { MetadataRoute } from "next";
import { siteUrl } from "./lib/seo";

// PUBLIC_SITE_URL is supplied by the deployment environment, not the image build.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin/", "/profile", "/security"] },
    sitemap: siteUrl("/sitemap.xml"),
  };
}
