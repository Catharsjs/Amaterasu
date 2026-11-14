"use client";

import { useSiteData } from "../../site-data";
import { SiteFooter, SiteHeader } from "../../site-chrome";
import { useLanguage } from "../../use-language";
import { NewsBody } from "../news-body";
import { newsText } from "../../lib/cms/news-localization";
import Link from "next/link";
import Image from "next/image";

const articleCopy = {
  uk: {
    back: "Усі новини",
    published: "Опубліковано",
    source: "Джерело",
    notFound: "Новину не знайдено",
    notFoundText: "Матеріал міг бути видалений або ще не опублікований.",
    return: "Повернутися до новин",
  },
  en: {
    back: "All news",
    published: "Published",
    source: "Source",
    notFound: "Story not found",
    notFoundText: "This story may have been removed or is not published yet.",
    return: "Return to news",
  },
};

export default function NewsArticleClient({ slug }: { slug: string }) {
  const { lang } = useLanguage();
  const t = articleCopy[lang];
  const { news } = useSiteData();
  const post = news.find((item) => item.slug === slug) || null;

  if (!post) {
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

  const localized = newsText(post, lang);
  const { title, excerpt } = localized;
  const body = localized.body || excerpt;
  const date = post.publishedAt
    ? new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-GB", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone: "Europe/Kyiv",
      }).format(new Date(post.publishedAt))
    : "";

  return (
    <>
      <SiteHeader />
      <main className="article-page">
        <section className="article-layout">
          <aside className="article-facts">
            <Link
              className="article-back"
              href="/news"
              scroll={false}
              onNavigate={() => window.scrollTo({ top: 0, left: 0, behavior: "instant" })}
            >
              <span>←</span>
              {t.back}
            </Link>
            <span>
              {t.published}
              <b>{date}</b>
            </span>
          </aside>
          <article className="article-content">
            <h1 className="article-title">{title}</h1>
            <p className="article-lead">{excerpt}</p>
            <figure className="article-cover">
              <Image
                src={post.imageUrl || "/assets/japanese-landscape.png"}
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
            <Link className="article-return" href="/news">
              <span>←</span>
              {t.back}
            </Link>
          </article>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
