import Link from "next/link";
import Image from "next/image";
import { FormattedText } from "../lib/cms/content-views";
import { newsText } from "../lib/cms/news-localization";
import { categoryName, newsLabels, type NewsPost } from "./news-data";
import "./news-card.css";

export function NewsCard({
  post,
  lang,
  compact = false,
  teaser = false,
}: {
  post: NewsPost;
  lang: "uk" | "en";
  compact?: boolean;
  teaser?: boolean;
}) {
  const { title, excerpt } = newsText(post, lang);
  const t = newsLabels[lang];
  const Heading = compact ? "h3" : "h2";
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
      className={`forum-news-card${compact ? " compact-news-card" : ""}${teaser ? " news-card-teaser" : ""}`}
      href={compact ? "/news" : `/news/${post.slug}`}
      scroll={false}
      aria-label={`${t.read}: ${title}`}
    >
      <div
        className="forum-news-image"
        style={{ backgroundImage: `url(${post.imageUrl || "/assets/japanese-landscape.webp"})` }}
      >
        <Image
          className="forum-news-mobile-image"
          src={post.imageUrl || "/assets/japanese-landscape.webp"}
          alt=""
          width={1200}
          height={630}
          unoptimized
        />
        {!compact && post.category !== "amaterasu" && (
          <b className="news-game-tag">{categoryName(post.category, lang)}</b>
        )}
      </div>
      <div className="forum-news-body">
        <div className="forum-news-meta">{post.sample && <i>{t.sample}</i>}</div>
        <Heading className="news-card-title">{title}</Heading>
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
}
