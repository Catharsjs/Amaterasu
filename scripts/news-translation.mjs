import { createHash } from "node:crypto";
import { parseFragment } from "parse5";

export class TranslationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
export const translationConfigured = () => Boolean(process.env.DEEPL_API_KEY?.trim());
const escape = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const nodeText = (node) =>
  node.nodeName === "#text" ? node.value : (node.childNodes || []).map(nodeText).join("");

// Keep links and Markdown delimiters intact; the provider only translates human text.
function encoded(value) {
  const tokens = [];
  const html = value
    .split(
      /(https?:\/\/[^\s<>\[\])]+|\]\([^\n]*?\)|\*{1,3}|__|~~|`[^`]*`|^[ \t]*(?:#{1,6} |[-*+] |> |\d+\. ))/gm,
    )
    .map((part, index) => {
      if (index % 2 === 0) return escape(part);
      tokens.push(part);
      return '<span translate="no" class="notranslate">' + escape(part) + "</span>";
    })
    .join("");
  return { html, tokens };
}
function decoded(value, expected) {
  const tree = parseFragment(value);
  const tokens = [];
  function visit(node) {
    if (
      node.tagName === "span" &&
      node.attrs?.some((a) => a.name === "translate" && a.value === "no")
    )
      tokens.push(nodeText(node));
    for (const child of node.childNodes || []) visit(child);
  }
  visit(tree);
  if (JSON.stringify(tokens) !== JSON.stringify(expected))
    throw new TranslationError("invalid-response");
  return nodeText(tree);
}

/** @param {string[]} values
 * @param {string} target
 * @param {{source?: string, signal?: AbortSignal, fetcher?: typeof fetch}} options
 */
export async function translateTexts(values, target, { source, signal, fetcher = fetch } = {}) {
  if (!translationConfigured()) throw new TranslationError("not-configured");
  if (!["UK", "EN-GB"].includes(target)) throw new TranslationError("invalid-language");
  const result = values.map(() => "");
  const pieces = [];
  for (const [index, value] of values.entries()) {
    if (typeof value !== "string" || value.length > 150000) throw new TranslationError("too-large");
    // Split at line boundaries without cutting Markdown links or URLs.
    const parts = value.match(/[^\n]*(?:\n|$)/g)?.filter(Boolean) || [];
    for (const part of parts) {
      if (Buffer.byteLength(part) > 90000) throw new TranslationError("too-large");
      const whitespace = part.trim() ? /^\s*/.exec(part)[0] : part;
      const suffix = part.trim() ? /\s*$/.exec(part)[0] : "";
      const content = encoded(part.trim());
      if (Buffer.byteLength(content.html) > 110000) throw new TranslationError("too-large");
      pieces.push({ index, ...content, whitespace, suffix, translated: "" });
    }
  }
  const key = process.env.DEEPL_API_KEY.trim();
  const endpoint = key.endsWith(":fx")
    ? "https://api-free.deepl.com/v2/translate"
    : "https://api.deepl.com/v2/translate";
  const boundedSignal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(90000)]);
  const translatable = pieces.filter((piece) => piece.html);
  let cursor = 0;
  while (cursor < translatable.length) {
    const batch = [];
    while (cursor < translatable.length && batch.length < 50) {
      const next = translatable[cursor];
      if (
        batch.length &&
        Buffer.byteLength(JSON.stringify([...batch.map((p) => p.html), next.html])) > 110000
      )
        break;
      batch.push(next);
      cursor++;
    }
    let response;
    try {
      response = await fetcher(endpoint, {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: boundedSignal,
        headers: { Authorization: "DeepL-Auth-Key " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          text: batch.map((p) => p.html),
          target_lang: target,
          ...(source ? { source_lang: source } : {}),
          tag_handling: "html",
          preserve_formatting: true,
        }),
      });
    } catch {
      throw new TranslationError("unavailable");
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new TranslationError(
        response.status === 456 ? "quota" : response.status === 403 ? "credentials" : "unavailable",
      );
    }
    const reader = response.body?.getReader();
    if (!reader) throw new TranslationError("invalid-response");
    let length = 0;
    const chunks = [];
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 4 * 1024 * 1024) {
          await reader.cancel();
          throw new TranslationError("invalid-response");
        }
        chunks.push(Buffer.from(value));
      }
      const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!Array.isArray(data.translations) || data.translations.length !== batch.length)
        throw new TranslationError("invalid-response");
      for (const [index, piece] of batch.entries()) {
        const translated = data.translations[index]?.text;
        if (typeof translated !== "string" || (!translated.trim() && piece.html.trim()))
          throw new TranslationError("invalid-response");
        piece.translated = decoded(translated, piece.tokens);
      }
    } catch (error) {
      if (error instanceof TranslationError) throw error;
      throw new TranslationError("invalid-response");
    } finally {
      reader.releaseLock();
    }
  }
  for (const piece of pieces)
    result[piece.index] += piece.whitespace + piece.translated + piece.suffix;
  return result;
}

const prefix = "<!-- amaterasu-news:v1 -->\n";
export const sourceHash = (row) =>
  createHash("sha256")
    .update(JSON.stringify([row.title_uk, row.excerpt_uk, row.body_uk]))
    .digest("hex");
export const resultHash = (row) =>
  createHash("sha256")
    .update(JSON.stringify([row.title_en, row.excerpt_en, row.body_en]))
    .digest("hex");
export function needsNewsTranslation(row) {
  if (!row.title_uk?.trim() || !row.body_uk?.trim()) return false;
  if (row.translation_result_hash) {
    // A human-edited translation takes precedence over automatic updates.
    return (
      row.translation_result_hash === resultHash(row) &&
      row.translation_source_hash !== sourceHash(row)
    );
  }
  return !row.title_en?.trim() || !row.body_en?.trim();
}
export async function translateNewsRow(row, options = {}) {
  let document;
  if (row.body_uk.startsWith(prefix)) {
    try {
      document = JSON.parse(row.body_uk.slice(prefix.length));
    } catch {
      throw new TranslationError("invalid-document");
    }
    if (
      typeof document.intro !== "string" ||
      !Array.isArray(document.blocks) ||
      document.blocks.length > 20
    )
      throw new TranslationError("invalid-document");
  }
  const texts = [row.title_uk, row.excerpt_uk || "", document ? document.intro : row.body_uk];
  for (const block of document?.blocks || [])
    for (const field of ["text", "alt", "mediaTitle", "mediaCaption"])
      texts.push(block[field] || "");
  const translated = await translateTexts(texts, "EN-GB", { ...options, source: "UK" });
  let body = translated[2];
  if (document) {
    let index = 3;
    body =
      prefix +
      JSON.stringify({
        ...document,
        intro: translated[2],
        blocks: document.blocks.map((block) => {
          const copy = { ...block };
          for (const field of ["text", "alt", "mediaTitle", "mediaCaption"]) {
            const value = translated[index++];
            if (field in copy) copy[field] = value;
          }
          return copy;
        }),
      });
  }
  return { title_en: translated[0], excerpt_en: translated[1], body_en: body };
}
