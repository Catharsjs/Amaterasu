import NewsArticleClient from "./news-article-client";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { readPublicNews } from "../../lib/cms/public-data";
import { ContentUnavailable } from "../../content-unavailable";
import { noIndex } from "../../lib/seo";
import { seoLanguage } from "../../lib/seo-metadata";
import { newsSeo } from "../../lib/news-seo";
import { StructuredData } from "../../structured-data";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const post = (await readPublicNews()).find((post) => post.slug === slug);
    return post ? newsSeo(post, await seoLanguage()).metadata : noIndex;
  } catch {
    return noIndex;
  }
}

export default async function NewsArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true")
    return <NewsArticleClient slug={slug} />;
  let posts;
  try {
    posts = await readPublicNews();
  } catch {
    return (
      <main className="article-page article-not-found">
        <ContentUnavailable en={(await cookies()).get("amaterasu-language")?.value === "en"} />
      </main>
    );
  }
  const post = posts.find((post) => post.slug === slug);
  if (!post) notFound();
  return (
    <>
      <StructuredData data={newsSeo(post, await seoLanguage()).structuredData} />
      <NewsArticleClient slug={slug} />
    </>
  );
}
