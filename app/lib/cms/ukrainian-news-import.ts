import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { parse } from "parse5";
import { fetchRemoteResource } from "./remote-image";
import { extractNewsMetadata } from "./news-import";
import { officialSteamContent, ukrainianSteamEvent } from "./steam-news-import";
import type { NewsImportData } from "./news-import-data";
import { translateTexts, TranslationError } from "../../../scripts/news-translation.mjs";

export const isUkrainian = (language: string) => /^(?:uk(?:[-_]|$)|ukrainian$)/i.test(language);

export function ukrainianSourceLinks(html: string, pageUrl: string) {
  const tree = parse(html);
  const links: string[] = [];
  const pending = [
    tree as unknown as {
      tagName?: string;
      attrs?: { name: string; value: string }[];
      childNodes?: unknown[];
    },
  ];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.tagName === "link") {
      const attr = (key: string) => node.attrs?.find((a) => a.name === key)?.value || "";
      if (attr("rel").split(/\s+/).includes("alternate") && isUkrainian(attr("hreflang"))) {
        try {
          const candidate = new URL(attr("href"), pageUrl),
            original = new URL(pageUrl);
          if (
            candidate.protocol === "https:" &&
            candidate.hostname === original.hostname &&
            !candidate.username &&
            !candidate.password &&
            !candidate.port &&
            candidate.href.length <= 4096
          )
            links.push(candidate.href);
        } catch {
          /* Ignore malformed alternates. */
        }
      }
    }
    if (node.childNodes) pending.push(...(node.childNodes as typeof pending));
  }
  return [...new Set(links)].slice(0, 2);
}

export async function fetchNewsPage(url: string, signal: AbortSignal, preferUkrainian = true) {
  const limit = 4 * 1024 * 1024;
  const page = await fetchRemoteResource(url, signal, {
    acceptLanguage: preferUkrainian ? "uk-UA,uk;q=0.9,en;q=0.5" : "en",
    maxBytes: limit,
    accept: "text/html,application/xhtml+xml",
    contentTypes: ["text/html", "application/xhtml+xml"],
  });
  let bytes = page.bytes;
  const options = { maxOutputLength: limit };
  if (page.encoding === "gzip") bytes = gunzipSync(bytes, options);
  else if (page.encoding === "br") bytes = brotliDecompressSync(bytes, options);
  else if (page.encoding === "deflate") bytes = inflateSync(bytes, options);
  else if (page.encoding && page.encoding !== "identity") throw new Error("Encoding");
  const charset =
    /charset\s*=\s*["']?([^\s;"'>]+)/i.exec(page.contentType)?.[1] ||
    /<meta[^>]+charset\s*=\s*["']?([^\s;"'>]+)/i.exec(bytes.toString("latin1", 0, 8192))?.[1] ||
    "utf-8";
  let html: string;
  try {
    html = new TextDecoder(charset).decode(bytes);
  } catch {
    html = new TextDecoder().decode(bytes);
  }
  return { html, url: page.url };
}

export async function ukrainianNewsImport(
  inputUrl: string,
  signal: AbortSignal,
): Promise<NewsImportData> {
  const pageSignal = AbortSignal.any([signal, AbortSignal.timeout(25000)]);
  const page = await fetchNewsPage(inputUrl, pageSignal);
  let metadata = extractNewsMetadata(page.html, page.url);
  const officialUkrainian = await ukrainianSteamEvent(metadata, page.url, pageSignal);
  if (officialUkrainian) return officialUkrainian;
  metadata = await officialSteamContent(metadata, page.url, pageSignal);
  if (
    !metadata.body &&
    [
      "dota2.com",
      "www.dota2.com",
      "counter-strike.net",
      "www.counter-strike.net",
      "store.steampowered.com",
    ].includes(new URL(page.url).hostname)
  ) {
    try {
      const englishUrl = new URL(page.url);
      englishUrl.searchParams.set("l", "english");
      const englishPage = await fetchNewsPage(englishUrl.href, pageSignal, false);
      const english = await officialSteamContent(
        extractNewsMetadata(englishPage.html, englishPage.url),
        englishPage.url,
        pageSignal,
      );
      if (english.body) metadata = { ...english, sourceUrl: metadata.sourceUrl };
    } catch {
      /* Translate the available metadata when the complete source cannot be retrieved. */
    }
  }
  if (isUkrainian(metadata.language)) return { ...metadata, translation: "source" };
  for (const url of ukrainianSourceLinks(page.html, page.url)) {
    try {
      const localized = await fetchNewsPage(url, pageSignal);
      const candidate = extractNewsMetadata(localized.html, localized.url);
      // Some sources advertise a translation but silently serve their default language.
      if (
        isUkrainian(candidate.language) &&
        candidate.title &&
        (!metadata.body || candidate.body)
      ) {
        metadata = {
          ...candidate,
          images: [...new Set([...candidate.images, ...metadata.images])],
          videos: [...new Set([...candidate.videos, ...metadata.videos])],
        };
        return { ...metadata, translation: "source" };
      }
    } catch {
      /* Keep the original if its advertised Ukrainian version is unavailable. */
    }
  }
  if (!metadata.title && !metadata.description && !metadata.body) return metadata;
  try {
    const [title, description, body] = await translateTexts(
      [metadata.title, metadata.description, metadata.body],
      "UK",
      { signal },
    );
    return {
      ...metadata,
      title,
      description,
      body,
      originalLanguage: metadata.language,
      language: "uk",
      translation: "automatic",
    };
  } catch (error) {
    return {
      ...metadata,
      translation: "unavailable",
      translationError: error instanceof TranslationError ? error.code : "unavailable",
    };
  }
}
