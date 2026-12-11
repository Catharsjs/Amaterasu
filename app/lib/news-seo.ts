import type { Metadata } from "next";
import type { NewsPost } from "../news/news-data";
import { newsDocumentText } from "./cms/news-blocks";
import { newsText } from "./cms/news-localization";
import { pageMetadata, publicImageUrl, siteName, siteUrl, type SeoLanguage } from "./seo";

export function newsSeo(post: NewsPost, lang: SeoLanguage) {
  const { title, excerpt, body, language } = newsText(post, lang);
  const description = (excerpt || newsDocumentText(body || "") || title || siteName)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*#_`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  const url = siteUrl(`/news/${encodeURIComponent(post.slug)}`);
  const image = publicImageUrl(post.imageUrl);
  const published =
    post.publishedAt && !Number.isNaN(Date.parse(post.publishedAt)) ? post.publishedAt : undefined;
  const metadata: Metadata = pageMetadata(
    `/news/${encodeURIComponent(post.slug)}`,
    {
      uk: { title: `${title || siteName} — ${siteName}`, description },
      en: { title: `${title || siteName} — ${siteName}`, description },
    },
    language === "en" ? "en" : "uk",
  );
  metadata.openGraph = {
    ...metadata.openGraph,
    type: "article",
    ...(published ? { publishedTime: published } : {}),
    ...(image ? { images: [image] } : {}),
  };
  if (image) metadata.twitter = { ...metadata.twitter, images: [image] };
  return {
    metadata,
    structuredData: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "NewsArticle",
          "@id": `${url}#article`,
          headline: title,
          description,
          mainEntityOfPage: url,
          url,
          inLanguage: language,
          ...(image ? { image: [image] } : {}),
          ...(published ? { datePublished: published } : {}),
          publisher: { "@id": siteUrl("/#organization") },
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: siteName, item: siteUrl() },
            {
              "@type": "ListItem",
              position: 2,
              name: lang === "uk" ? "Новини" : "News",
              item: siteUrl("/news"),
            },
            { "@type": "ListItem", position: 3, name: title, item: url },
          ],
        },
      ],
    },
  };
}
