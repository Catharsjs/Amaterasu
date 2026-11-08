"use client";

import { useEffect, useMemo, useState } from "react";
import { SiteFooter, SiteHeader } from "../../site-chrome";
import { useLanguage } from "../../use-language";
import { categoryName, newsLabels, sampleNews, type NewsPost } from "../news-data";
import { FormattedText } from "../../lib/cms/content-views";
import { newsText } from "../../lib/cms/news-localization";
import Link from "next/link";
import Image from "next/image";

const articleCopy = {
  uk: {
    back: "Усі новини",
    author: "Автор",
    published: "Опубліковано",
    source: "Джерело",
    notFound: "Новину не знайдено",
    notFoundText: "Матеріал міг бути видалений або ще не опублікований.",
    return: "Повернутися до новин",
  },
  en: {
    back: "All news",
    author: "Author",
    published: "Published",
    source: "Source",
    notFound: "Story not found",
    notFoundText: "This story may have been removed or is not published yet.",
    return: "Return to news",
  },
};

export default function NewsArticleClient({
  slug,
  previewPost,
  previewLanguage,
}: {
  slug: string;
  previewPost?: NewsPost;
  previewLanguage?: "uk" | "en";
}) {
  const { lang: interfaceLanguage } = useLanguage();
  const lang = previewLanguage || interfaceLanguage;
  const t = articleCopy[lang];
  const feedLabels = newsLabels[lang];
  const localPost = useMemo(() => sampleNews.find((post) => post.slug === slug) || null, [slug]);
  const [post, setPost] = useState<NewsPost | null>(previewPost || localPost);
  const [loaded, setLoaded] = useState(Boolean(previewPost || localPost));

  useEffect(() => {
    if (previewPost) return;
    fetch("/api/news", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => {
        const remote = Array.isArray(data.posts)
          ? data.posts.find((item: NewsPost) => item.slug === slug)
          : null;
        setPost(remote || null);
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, [slug, previewPost]);

  if (!post && loaded) {
    return (
      <>
        <SiteHeader />
        <main className="article-page article-not-found">
          <Image src="/assets/amaterasu-logo-vector.svg" alt="" width={90} height={90} />
          <h1>{t.notFound}</h1>
          <p>{t.notFoundText}</p>
          <Link className="primary-btn" href="/news">
            {t.return}
            <span>↗</span>
          </Link>
        </main>
        <SiteFooter />
      </>
    );
  }

  if (!post)
    return (
      <>
        <SiteHeader />
        <main className="article-page article-loading" aria-busy="true" />
      </>
    );

  const localized = newsText(post, lang);
  const { title, excerpt } = localized;
  const body = localized.body || excerpt;
  const date = post.publishedAt
    ? new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-GB", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      }).format(new Date(post.publishedAt))
    : "";

  return (
    <>
      <SiteHeader />
      <main className="article-page">
        <header className="article-hero">
          {previewPost ? (
            <button className="article-back" type="button" onClick={() => window.close()}>
              <span>←</span>
              {lang === "uk" ? "До редактора" : "Back to editor"}
            </button>
          ) : (
            <Link className="article-back" href="/news">
              <span>←</span>
              {t.back}
            </Link>
          )}
          <div className="article-meta">
            <b>{categoryName(post.category, lang)}</b>
            <span>{date}</span>
            {previewPost && <i>{lang === "uk" ? "Попередній перегляд" : "Preview"}</i>}
            {post.sample && <i>{feedLabels.sample}</i>}
          </div>
          <h1>{title}</h1>
          <p>{excerpt}</p>
        </header>

        <figure className="article-cover">
          <Image
            src={post.imageUrl || "/assets/japanese-landscape.png"}
            alt=""
            width={1200}
            height={630}
            unoptimized
          />
        </figure>

        <section className="article-layout">
          <aside className="article-facts">
            <span>
              {t.author}
              <b>AMATERASU TEAM</b>
            </span>
            {!previewPost && (
              <span>
                {t.published}
                <b>{date}</b>
              </span>
            )}
            <span className="article-counts">
              ♥ {post.reactions} · ◌ {post.comments}
            </span>
          </aside>
          <article className="article-content">
            <FormattedText text={body} />
            {post.sourceUrl && (
              <div className="article-source">
                <span>{t.source}</span>
                <a href={post.sourceUrl} target="_blank" rel="noreferrer">
                  {post.sourceName || post.sourceUrl}
                  <b>↗</b>
                </a>
              </div>
            )}
            {previewPost ? (
              <button className="article-return" type="button" onClick={() => window.close()}>
                <span>←</span>
                {lang === "uk" ? "До редактора" : "Back to editor"}
              </button>
            ) : (
              <Link className="article-return" href="/news">
                <span>←</span>
                {t.back}
              </Link>
            )}
          </article>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
