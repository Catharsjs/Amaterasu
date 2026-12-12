"use client";

import { useSiteData } from "../../site-data";
import { SiteFooter } from "../../site-chrome";
import { useLanguage } from "../../use-language";
import { NewsBody } from "../news-body";
import { newsText } from "../../lib/cms/news-localization";
import { FormattedText } from "../../lib/cms/content-views";
import Link from "next/link";
import { BackLink } from "../../back-link";
import Image from "next/image";
import { ContentUnavailable } from "../../content-unavailable";

const articleCopy = {
  uk: {
    back: "Назад",
    published: "Опубліковано",
    source: "Джерело",
    notFound: "Новину не знайдено",
    notFoundText: "Матеріал міг бути видалений або ще не опублікований.",
  },
  en: {
    back: "Back",
    published: "Published",
    source: "Source",
    notFound: "Story not found",
    notFoundText: "This story may have been removed or is not published yet.",
  },
};

export function MissingNews() {
  const { lang } = useLanguage();
  const t = articleCopy[lang];
  return (
    <>
      <main className="article-page article-not-found">
        <Image src="/assets/amaterasu-logo-vector.svg" alt="" width={90} height={90} />
        <h1>{t.notFound}</h1>
        <p>{t.notFoundText}</p>
        <BackLink className="primary-btn" fallback="/news" label={t.back} />
      </main>
      <SiteFooter />
    </>
  );
}

export default function NewsArticleClient({ slug }: { slug: string }) {
  const { lang } = useLanguage();
  const t = articleCopy[lang];
  const { news, session, newsUnavailable, retry } = useSiteData();
  const post = news.find((item) => item.slug === slug) || null;
  if (!post)
    return newsUnavailable ? (
      <main className="article-page article-not-found">
        <ContentUnavailable en={lang === "en"} onRetry={retry} />
      </main>
    ) : (
      <MissingNews />
    );

  const localized = newsText(post, lang);
  const { title, excerpt } = localized;
  const body = localized.body || excerpt;
  const date = post.publishedAt
    ? new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-GB", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone: "Europe/Kyiv",
      })
        .format(new Date(post.publishedAt))
        .replace(/\s*р\.$/u, "")
    : "";

  return (
    <>
      <main className="article-page">
        <section className="article-layout">
          <aside className="article-facts">
            <BackLink className="article-back" fallback="/news" label={t.back} />
            <span>
              {t.published}
              <b>{date}</b>
              {session?.authenticated && session.canAccessAdmin && (
                <Link className="article-edit" href={`/admin/news/${post.id}/edit`}>
                  {lang === "uk" ? "Редагувати" : "Edit"}
                </Link>
              )}
            </span>
          </aside>
          <article className="article-content">
            <h1 className="article-title">{title}</h1>
            {excerpt.trim() && (
              <div className="article-lead news-excerpt">
                <FormattedText text={excerpt} />
              </div>
            )}
            <figure className="article-cover">
              <Image
                src={post.imageUrl || "/assets/japanese-landscape.webp"}
                alt=""
                width={1200}
                height={630}
                unoptimized
              />
            </figure>
            <NewsBody value={body} />
            {post.sourceUrl && (
              <div className="article-source">
                <span>{t.source}</span>
                <a href={post.sourceUrl} target="_blank" rel="noreferrer">
                  {post.sourceName || post.sourceUrl}
                  <b>↗</b>
                </a>
              </div>
            )}
          </article>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
