"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSiteData } from "../site-data";
import { useLanguage } from "../use-language";
import { SiteFooter } from "../site-chrome";
import { categoryName, newsLabels } from "./news-data";
import { newsText, newsId } from "../lib/cms/news-localization";
import { memberPages } from "../admin/members/member-list";
import { PageMasthead } from "../page-masthead";
import { FormattedText } from "../lib/cms/content-views";

export default function NewsClient() {
  const { lang } = useLanguage();
  const t = newsLabels[lang];
  const { news: posts } = useSiteData();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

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
  const pages = Math.max(1, Math.ceil(filtered.length / 20));
  const currentPage = Math.min(page, pages);
  const visiblePosts = filtered.slice((currentPage - 1) * 20, currentPage * 20);
  const changePage = (next: number) => {
    setPage(Math.max(1, Math.min(next, pages)));
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  };

  return (
    <>
      <main className="news-page">
        <PageMasthead theme="news" eyebrow={t.eyebrow} title={t.title} intro={t.intro} />

        <section className="news-feed-shell">
          <div className="news-toolbar">
            <div className="news-filters">
              {["all", "dota2", "cs2"].map((item) => (
                <button
                  key={item}
                  className={filter === item ? "active" : ""}
                  onClick={() => {
                    setFilter(item);
                    setPage(1);
                  }}
                >
                  {(t as Record<string, string>)[item]}
                </button>
              ))}
            </div>
            <label className="news-search">
              <span aria-hidden="true">⌕</span>
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder={t.search}
                aria-label={t.search}
              />
            </label>
          </div>

          <div className="forum-feed">
            {filtered.length ? (
              visiblePosts.map((post) => {
                const { title, excerpt } = newsText(post, lang);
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
                  <Link
                    className="forum-news-card"
                    href={`/news/${post.slug}`}
                    scroll={false}
                    key={post.id}
                    aria-label={`${t.read}: ${title}`}
                  >
                    <div
                      className="forum-news-image"
                      style={{
                        backgroundImage: `url(${post.imageUrl || "/assets/japanese-landscape.png"})`,
                      }}
                    >
                      {post.category !== "amaterasu" && (
                        <b className="news-game-tag">{categoryName(post.category, lang)}</b>
                      )}
                    </div>
                    <div className="forum-news-body">
                      <div className="forum-news-meta">{post.sample && <i>{t.sample}</i>}</div>
                      <h2>{title}</h2>
                      {excerpt.trim() && (
                        <div className="forum-news-excerpt news-excerpt">
                          <FormattedText text={excerpt} links={false} />
                        </div>
                      )}
                      <footer>
                        <span className="forum-news-date">{date}</span>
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
          {pages > 1 && (
            <div className="news-pagination-footer">
              <span>
                {(currentPage - 1) * 20 + 1}–{Math.min(currentPage * 20, filtered.length)} /{" "}
                {filtered.length}
              </span>
              <nav
                className="news-pagination"
                aria-label={lang === "uk" ? "Сторінки новин" : "News pages"}
              >
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => changePage(currentPage - 1)}
                  aria-label={lang === "uk" ? "Попередня сторінка" : "Previous page"}
                >
                  ‹
                </button>
                {memberPages(currentPage, pages).map((value, index) =>
                  value === "…" ? (
                    <span key={`gap-${index}`}>…</span>
                  ) : (
                    <button
                      type="button"
                      key={value}
                      aria-current={currentPage === value ? "page" : undefined}
                      className={currentPage === value ? "active" : ""}
                      onClick={() => changePage(value)}
                    >
                      {value}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  disabled={currentPage === pages}
                  onClick={() => changePage(currentPage + 1)}
                  aria-label={lang === "uk" ? "Наступна сторінка" : "Next page"}
                >
                  ›
                </button>
              </nav>
            </div>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
