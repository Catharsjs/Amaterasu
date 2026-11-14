import { newsDocumentText } from "./news-blocks";

export function newsExcerpt(text: string) {
  const plain = newsDocumentText(text)
    .replace(/\[([^\]]+)\]\([^\s()]+\)/g, "$1")
    .replace(/^(#{1,3}\s+|>\s+|[-*]\s+|\d+\.\s+)/gm, "")
    .replace(/\*{1,3}/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 220 ? `${plain.slice(0, 220).trimEnd()}...` : plain;
}
