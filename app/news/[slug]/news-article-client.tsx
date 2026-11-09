"use client";

import { useSiteData } from "../../site-data";
import { SiteFooter, SiteHeader } from "../../site-chrome";
import { useLanguage } from "../../use-language";
import { categoryName, newsLabels } from "../news-data";
import { FormattedText } from "../../lib/cms/content-views";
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
  const feedLabels = newsLabels[lang];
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
        <header className="article-hero">
          <Link className="article-back" href="/news">
            <span>←</span>
            {t.back}
          </Link>
          <div className="article-meta">
            {post.category !== "amaterasu" && <b>{categoryName(post.category, lang)}</b>}
            <span>{date}</span>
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
              {t.published}
              <b>{date}</b>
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
