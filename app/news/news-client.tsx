"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSiteData } from "../site-data";
import { useLanguage } from "../use-language";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { categoryName, newsLabels } from "./news-data";
import { newsText, newsId } from "../lib/cms/news-localization";

export default function NewsClient() {
  const { lang } = useLanguage();
  const t = newsLabels[lang];
  const { news: posts } = useSiteData();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(
    () =>
      posts.filter((post) => {
        if (filter !== "all" && post.category !== filter) return false;
        const localized = newsText(post, lang);
        const text = `${localized.title} ${localized.excerpt} ${newsId(post.id)}`.toLowerCase();
        return text.includes(query.trim().toLowerCase());
      }),
    [posts, filter, query, lang],
  );

  return (
    <>
      <SiteHeader />
      <main className="news-page">
        <section className="news-masthead">
          <p className="kicker">{t.eyebrow}</p>
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </section>

        <section className="news-feed-shell">
          <div className="news-toolbar">
            <div className="news-filters">
              {["all", "tournaments", "community"].map((item) => (
                <button
                  key={item}
                  className={filter === item ? "active" : ""}
                  onClick={() => setFilter(item)}
                >
                  {(t as Record<string, string>)[item]}
                </button>
              ))}
            </div>
            <label className="news-search">
              <span aria-hidden="true">⌕</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t.search}
                aria-label={t.search}
              />
            </label>
          </div>

          <div className="forum-feed">
            {filtered.length ? (
              filtered.map((post) => {
                const { title, excerpt } = newsText(post, lang);
                const date = post.publishedAt
                  ? new Intl.DateTimeFormat(lang === "uk" ? "uk-UA" : "en-GB", {
                      day: "2-digit",
                      month: "long",
                      year: "numeric",
                      timeZone: "Europe/Kyiv",
                    }).format(new Date(post.publishedAt))
                  : "";
                return (
                  <Link
                    className="forum-news-card"
                    href={`/news/${post.slug}`}
                    key={post.id}
                    aria-label={`${t.read}: ${title}`}
                  >
                    <div
                      className="forum-news-image"
                      style={{
                        backgroundImage: `url(${post.imageUrl || "/assets/japanese-landscape.png"})`,
                      }}
                    />
                    <div className="forum-news-body">
                      <div className="forum-news-meta">
                        {post.category !== "amaterasu" && (
                          <b>{categoryName(post.category, lang)}</b>
                        )}
                        <span>{date}</span>
                        {post.sample && <i>{t.sample}</i>}
                      </div>
                      <h2>{title}</h2>
                      <p>{excerpt}</p>
                      <footer>
                        <strong>
                          {t.read}
                          <span>↗</span>
                        </strong>
                      </footer>
                    </div>
                  </Link>
                );
              })
            ) : (
              <div className="news-no-results">
                <img src="/assets/amaterasu-logo-vector.svg" alt="" />
                <h2>{t.empty}</h2>
              </div>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
