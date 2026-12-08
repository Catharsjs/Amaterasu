import NewsArticleClient from "./news-article-client";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { readPublicNews } from "../../lib/cms/public-data";
import { ContentUnavailable } from "../../content-unavailable";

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
  if (!posts.some((post) => post.slug === slug)) notFound();
  return <NewsArticleClient slug={slug} />;
}
