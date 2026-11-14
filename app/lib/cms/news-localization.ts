import { newsExcerpt } from "./news-excerpt";

type NewsText = {
  titleUk?: unknown;
  titleEn?: unknown;
  bodyUk?: unknown;
  bodyEn?: unknown;
  excerptUk?: unknown;
  excerptEn?: unknown;
};
const text = (value: unknown) => (typeof value === "string" ? value : "");
export function newsText(post: NewsText, language: string) {
  const english =
    language === "en" && Boolean(text(post.titleEn).trim() && text(post.bodyEn).trim());
  return {
    language: english ? "en" : "uk",
    title: text(english ? post.titleEn : post.titleUk),
    body: text(english ? post.bodyEn : post.bodyUk),
    excerpt: english
      ? text(post.excerptEn) || newsExcerpt(text(post.bodyEn))
      : text(post.excerptUk) || newsExcerpt(text(post.bodyUk)),
  };
}
export function newsId(id: number) {
  return `#${id < 0 ? "S" : ""}${String(Math.abs(id)).padStart(6, "0")}`;
}
export function newsMatchesQuery(post: NewsText & { id: number }, query: string) {
  const needle = query.trim().toLowerCase();
  return (
    !needle ||
    [String(post.id), newsId(post.id), text(post.titleUk), text(post.titleEn)].some((value) =>
      value.toLowerCase().includes(needle),
    )
  );
}
