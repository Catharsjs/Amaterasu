"use client";
import Image from "next/image";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useSiteData } from "../site-data";
import { useLanguage } from "../use-language";
import { SiteFooter } from "../site-chrome";
import { newsLabels } from "./news-data";
import { newsText, newsId } from "../lib/cms/news-localization";
import { memberPages } from "../admin/members/member-list";
import { PageMasthead } from "../page-masthead";
import { NewsCard } from "./news-card";
import { ContentUnavailable } from "../content-unavailable";

const pageSize = 10;

export default function NewsClient() {
  const { lang } = useLanguage();
  const t = newsLabels[lang];
  const { news: posts, newsUnavailable, retry } = useSiteData();
  const searchParams = useSearchParams();
  const category = searchParams.get("category");
  const filter = category === "dota2" || category === "cs2" ? category : "all";
  const query = searchParams.get("q") || "";
  const requestedPage = Number(searchParams.get("page") || 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const updateView = (changes: Record<string, string>) => {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(changes)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    // Keep the list's history entry so Back from an article restores this exact view.
    // Next.js copies its own markers; passing them would bypass useSearchParams updates.
    const state = { ...window.history.state };
    delete state.__NA;
    delete state._N;
    window.history.replaceState(state, "", url.pathname + url.search + url.hash);
  };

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
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visiblePosts = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const changePage = (next: number) => {
    const nextPage = Math.max(1, Math.min(next, pages));
    updateView({ page: nextPage === 1 ? "" : String(nextPage) });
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
                    updateView({ category: item === "all" ? "" : item, page: "" });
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
                  updateView({ q: event.target.value, page: "" });
                }}
                placeholder={t.search}
                aria-label={t.search}
              />
            </label>
          </div>

          <div className="forum-feed">
            {newsUnavailable && posts.length === 0 ? (
              <ContentUnavailable en={lang === "en"} onRetry={retry} />
            ) : filtered.length ? (
              visiblePosts.map((post) => <NewsCard key={post.id} post={post} lang={lang} />)
            ) : (
              <div className="news-no-results">
                <Image
                  src="/assets/amaterasu-logo-vector.svg"
                  alt=""
                  width={44}
                  height={44}
                  unoptimized
                />
                <h2>{t.empty}</h2>
              </div>
            )}
          </div>
          {pages > 1 && (
            <div className="news-pagination-footer">
              <span>
                {(currentPage - 1) * pageSize + 1}–
                {Math.min(currentPage * pageSize, filtered.length)} / {filtered.length}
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
