import { parse, parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import { newsVideoLink } from "./news-video-link";
import { canonicalNewsUrl, type NewsImportData } from "./news-import-data";
export type { NewsImportData } from "./news-import-data";
type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

function nodes(root: Node) {
  const result: Element[] = [],
    pending: Node[] = [root];
  while (pending.length) {
    const node = pending.pop()!;
    if ("tagName" in node) result.push(node);
    if ("childNodes" in node) pending.push(...node.childNodes.slice().reverse());
    if (result.length > 50000) throw new Error("HTML size");
  }
  return result;
}
const attr = (node: Element | undefined, name: string) =>
  node?.attrs.find((a) => a.name === name)?.value || "";
function text(root: Node): string {
  if (root.nodeName === "#text") return (root as DefaultTreeAdapterTypes.TextNode).value;
  if (
    [
      "script",
      "style",
      "template",
      "noscript",
      "nav",
      "footer",
      "aside",
      "form",
      "button",
    ].includes(root.nodeName)
  )
    return "";
  const content = "childNodes" in root ? root.childNodes.map(text).join("") : "";
  return ["p", "div", "br", "li", "h1", "h2", "h3", "section"].includes(root.nodeName)
    ? `${content}\n`
    : content;
}
export function plainNewsText(value: unknown, limit: number) {
  if (typeof value !== "string") return "";
  return text(parseFragment(value.slice(0, Math.max(60000, limit))))
    .replace(/[\t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, limit);
}
function url(value: unknown, base: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 4096) return "";
  try {
    const parsed = new URL(value.trim(), base);
    return parsed.href.length <= 4096 &&
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port
      ? parsed.href
      : "";
  } catch {
    return "";
  }
}
export function extractNewsMetadata(html: string, pageUrl: string): NewsImportData {
  const elements = nodes(parse(html));
  const meta = new Map<string, string[]>();
  for (const element of elements)
    if (element.tagName === "meta") {
      const key = (attr(element, "property") || attr(element, "name")).toLowerCase();
      const content = attr(element, "content");
      if (key && content) meta.set(key, [...(meta.get(key) || []), content]);
    }
  const first = (...keys: string[]) => keys.map((k) => meta.get(k)?.[0]).find(Boolean) || "";
  const objects: Record<string, unknown>[] = [];
  function collect(value: unknown, depth = 0) {
    if (depth > 20 || objects.length >= 5000 || !value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const child of value) collect(child, depth + 1);
      return;
    }
    objects.push(value as Record<string, unknown>);
    for (const child of Object.values(value)) collect(child, depth + 1);
  }
  for (const script of elements
    .filter(
      (e) =>
        e.tagName === "script" &&
        attr(e, "type").split(";")[0].trim().toLowerCase() === "application/ld+json",
    )
    .slice(0, 20)) {
    const value = script.childNodes
      .filter((n) => n.nodeName === "#text")
      .map((n) => (n as DefaultTreeAdapterTypes.TextNode).value)
      .join("");
    if (value.length > 512000) continue;
    try {
      collect(JSON.parse(value));
    } catch {
      /* Other metadata remains usable. */
    }
  }
  const hasType = (object: Record<string, unknown>, type: string) =>
    (Array.isArray(object["@type"]) ? object["@type"] : [object["@type"]]).some(
      (value) => typeof value === "string" && value.split(/[\/#]/).at(-1) === type,
    );
  const article = ["NewsArticle", "Article", "BlogPosting"]
    .map((type) => objects.find((o) => hasType(o, type)))
    .find(Boolean);
  function resolve(value: unknown): Record<string, unknown> | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const object = value as Record<string, unknown>;
    return typeof object["@id"] === "string"
      ? objects.find((o) => o["@id"] === object["@id"] && Object.keys(o).length > 1) || object
      : object;
  }
  function media(value: unknown, keys: string[]): string[] {
    if (Array.isArray(value)) return value.slice(0, 20).flatMap((v) => media(v, keys));
    if (typeof value === "string") return [value];
    const object = resolve(value);
    return object
      ? keys.map((key) => object[key]).filter((v): v is string => typeof v === "string")
      : [];
  }
  const base =
    url(
      attr(
        elements.find((e) => e.tagName === "base"),
        "href",
      ),
      pageUrl,
    ) || pageUrl;
  const articleRoot =
    elements.find((e) => e.tagName === "article") ||
    elements.find((e) => attr(e, "itemprop").split(/\s+/).includes("articleBody")) ||
    elements.find((e) => e.tagName === "main");
  const contentElements = articleRoot ? nodes(articleRoot) : [];
  const imageValues = [
    ...(meta.get("og:image:secure_url") || []),
    ...(meta.get("og:image") || []),
    ...(meta.get("og:image:url") || []),
    ...media(article?.image, ["contentUrl", "url"]),
    first("twitter:image", "twitter:image:src"),
    ...contentElements
      .filter((e) => e.tagName === "img")
      .map((e) => attr(e, "src") || attr(e, "data-src")),
  ];
  const videoValues = [
    ...(meta.get("og:video:secure_url") || []),
    ...(meta.get("og:video") || []),
    ...(meta.get("og:video:url") || []),
    ...media(article?.video, ["contentUrl", "embedUrl", "url"]),
    ...objects
      .filter((o) => hasType(o, "VideoObject"))
      .flatMap((o) => media(o, ["contentUrl", "embedUrl"])),
    ...contentElements
      .filter((e) => ["video", "source", "iframe"].includes(e.tagName))
      .map((e) => attr(e, "src")),
  ];
  const canonicalElement = elements.find(
    (e) => e.tagName === "link" && attr(e, "rel").toLowerCase().split(/\s+/).includes("canonical"),
  );
  const canonical = url(canonicalElement ? attr(canonicalElement, "href") : first("og:url"), base);
  const sourceUrl =
    canonical &&
    new URL(canonical).hostname.replace(/^www\./, "") ===
      new URL(pageUrl).hostname.replace(/^www\./, "")
      ? canonicalNewsUrl(canonical)
      : canonicalNewsUrl(pageUrl);
  const publisher = resolve(article?.publisher);
  const body =
    plainNewsText(article?.articleBody, 120000) ||
    (articleRoot ? plainNewsText(text(articleRoot), 120000) : "");
  const titleElement =
    elements.find((e) => e.tagName === "title") || elements.find((e) => e.tagName === "h1");
  const title =
    [
      first("og:title"),
      article?.headline,
      first("twitter:title"),
      titleElement ? text(titleElement) : "",
    ]
      .map((value) => plainNewsText(value, 500))
      .find(Boolean)
      ?.replace(/\s+/g, " ") || "";
  const description =
    [first("og:description"), article?.description, first("twitter:description", "description")]
      .map((value) => plainNewsText(value, 4000))
      .find(Boolean) || "";
  const date =
    first("article:published_time") ||
    (typeof article?.datePublished === "string" ? article.datePublished : "");
  const language =
    first("og:locale") ||
    (typeof article?.inLanguage === "string" ? article.inLanguage : "") ||
    attr(
      elements.find((e) => e.tagName === "html")!,
      "lang",
    );
  return {
    title,
    description,
    body,
    images: [...new Set(imageValues.map((v) => url(v, base)).filter(Boolean))].slice(0, 12),
    videos: [
      ...new Set(
        videoValues
          .map((v) => url(v, base))
          .map((v) => newsVideoLink(v)?.url)
          .filter((v): v is string => !!v),
      ),
    ].slice(0, 8),
    sourceUrl,
    sourceName:
      [first("og:site_name"), publisher?.name, new URL(pageUrl).hostname]
        .map((value) => plainNewsText(value, 200))
        .find(Boolean) || "",
    publishedAt: date && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString() : "",
    language: language.slice(0, 40),
  };
}
