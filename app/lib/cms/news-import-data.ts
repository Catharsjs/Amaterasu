export type NewsImportData = {
  title: string;
  description: string;
  body: string;
  images: string[];
  videos: string[];
  sourceUrl: string;
  sourceName: string;
  publishedAt: string;
  language: string;
  originalLanguage?: string;
  translation?: "source" | "automatic" | "unavailable";
  translationError?: string;
};

export function canonicalNewsUrl(value: string) {
  try {
    const parsed = new URL(value);
    if (
      parsed.href.length > 4096 ||
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.port
    )
      return "";
    parsed.hash = "";
    for (const key of [...parsed.searchParams.keys()])
      if (/^utm_/i.test(key) || ["fbclid", "gclid"].includes(key.toLowerCase()))
        parsed.searchParams.delete(key);
    parsed.searchParams.sort();
    return parsed.href;
  } catch {
    return "";
  }
}
