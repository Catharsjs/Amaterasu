import type { ContentRecord } from "./config";
import type { NewsPost } from "../../news/news-data";
export function newsExcerpt(text: string) {
  return text
    .replace(/\[([^\]]+)\]\([^\s()]+\)/g, "$1")
    .replace(/^(#{1,3}\s+|>\s+|[-*]\s+|\d+\.\s+)/gm, "")
    .replace(/\*{1,3}/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
}
export function draftToNewsPost(record: ContentRecord): NewsPost {
  const data = record.data;
  const string = (key: string) => (typeof data[key] === "string" ? String(data[key]) : "");
  const publishedAt = string("publishedAt");
  return {
    id: record.id,
    slug: string("slug") || "preview",
    category: string("category") || "amaterasu",
    titleUk: string("titleUk"),
    titleEn: string("titleEn"),
    bodyUk: string("bodyUk"),
    bodyEn: string("bodyEn"),
    excerptUk: newsExcerpt(string("bodyUk")),
    excerptEn: newsExcerpt(string("bodyEn")),
    imageUrl: string("imageUrl"),
    sourceUrl: string("sourceUrl"),
    sourceName: string("sourceName"),
    reactions: Number(data.reactions) || 0,
    comments: Number(data.comments) || 0,
    publishedAt: publishedAt && Number.isFinite(Date.parse(publishedAt)) ? publishedAt : null,
  };
}
