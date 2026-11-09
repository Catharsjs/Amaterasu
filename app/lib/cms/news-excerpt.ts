export function newsExcerpt(text: string) {
  return text
    .replace(/\[([^\]]+)\]\([^\s()]+\)/g, "$1")
    .replace(/^(#{1,3}\s+|>\s+|[-*]\s+|\d+\.\s+)/gm, "")
    .replace(/\*{1,3}/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
}
