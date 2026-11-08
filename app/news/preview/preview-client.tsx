"use client";
import Link from "next/link";
import { readNewsPreview } from "../../admin/draft-session";
import { useEffect, useState } from "react";
import { SiteHeader, SiteFooter } from "../../site-chrome";
import { draftToNewsPost } from "../../lib/cms/news-preview";
import NewsArticleClient from "../[slug]/news-article-client";
import type { NewsPost } from "../news-data";
export default function NewsPreviewPageClient({ token }: { token: string }) {
  const [post, setPost] = useState<NewsPost | null>(null),
    [language, setLanguage] = useState<"uk" | "en">("uk"),
    [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    readNewsPreview(token)
      .then((snapshot) => {
        if (active && snapshot) {
          setPost(draftToNewsPost(snapshot.record));
          setLanguage(snapshot.language);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [token]);
  if (!ready)
    return (
      <>
        <SiteHeader />
        <main className="article-page article-loading" aria-busy="true" />
        <SiteFooter />
      </>
    );
  if (!post)
    return (
      <>
        <SiteHeader />
        <main className="article-page article-not-found">
          <h1>Чернетку не знайдено</h1>
          <Link className="primary-btn" href="/admin">
            До редактора ↗
          </Link>
        </main>
        <SiteFooter />
      </>
    );
  return <NewsArticleClient slug="preview" previewPost={post} previewLanguage={language} />;
}
