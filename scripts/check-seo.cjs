/* eslint-disable @typescript-eslint/no-require-imports -- Exercise server SEO modules with isolated published content. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { renderToStaticMarkup } = require("react-dom/server");

const records = [
  {
    id: 7,
    kind: "events",
    visible: true,
    updatedAt: "2026-12-10T10:00:00Z",
    data: {
      name: "Кубок Dota 2",
      nameEn: "Dota 2 Cup",
      discipline: "dota2",
      winnersJson: JSON.stringify({
        visible: true,
        data: {
          name: "Winners",
          rosterJson: JSON.stringify([{ id: "player-1", firstName: "Олена", lastName: "Коваль" }]),
        },
      }),
    },
  },
  { id: 8, kind: "events", visible: false, updatedAt: "", data: { name: "Hidden event" } },
  { id: -1, kind: "events", visible: true, updatedAt: "", data: { name: "Local draft" } },
  {
    id: 9,
    kind: "team",
    visible: true,
    updatedAt: "",
    data: { firstName: "Олена", lastName: "Коваль", roleUk: "Організаторка" },
  },
];
const posts = [
  {
    id: 4,
    slug: "published-story",
    titleUk: "Новина про турнір",
    titleEn: "Incomplete translation",
    excerptUk: "Опис українською",
    bodyUk: "Текст",
    bodyEn: "",
    imageUrl: "/assets/cover.webp",
    publishedAt: "2026-12-11T12:00:00Z",
  },
];
let language = "uk";
let unavailable = false;
const cache = new Map();
function load(filename) {
  filename = path.resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const state = { exports: {} };
  cache.set(filename, state);
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  function localRequire(name) {
    if (name === "server-only") return {};
    if (name === "next/headers")
      return {
        cookies: async () => ({ get: () => ({ value: language }) }),
        headers: async () => ({ get: () => "test-nonce" }),
      };
    if (name.endsWith("/cms/public-data"))
      return {
        readPublicContent: async () => {
          if (unavailable) throw new Error("Database unavailable");
          return { records };
        },
        readPublicNews: async () => posts,
      };
    if (name.endsWith("/cms/published-record"))
      return {
        publishedRecord: async (kind, id) => {
          const record = records.find(
            (row) => row.kind === kind && String(row.id) === id && row.visible && row.id > 0,
          );
          return record
            ? { ...record, updatedAt: new Date(record.updatedAt || "2026-12-11T00:00:00Z") }
            : null;
        },
      };
    if (name.startsWith(".")) {
      const target = path.resolve(path.dirname(filename), name);
      return load(target + (fs.existsSync(`${target}.ts`) ? ".ts" : ".tsx"));
    }
    return require(name);
  }
  vm.runInNewContext(source, {
    module: state,
    exports: state.exports,
    require: localRequire,
    URL,
    process: { env: { PUBLIC_SITE_URL: "https://seo.example.test/" } },
  });
  return state.exports;
}

async function main() {
  const seo = load("app/lib/seo.ts");
  const { publicPageMetadata } = load("app/lib/seo-metadata.ts");
  const uk = await publicPageMetadata("/news");
  language = "en";
  const en = await publicPageMetadata("/news");
  assert.notEqual(uk.title.absolute, en.title.absolute);
  assert.equal(uk.alternates.canonical, "https://seo.example.test/news");
  assert.equal(en.openGraph.locale, "en_US");
  assert.equal(
    seo.pageMetadata("/team/9?from=home#bio", seo.homeSeo, "uk").alternates.canonical,
    "https://seo.example.test/team/9",
  );

  const { eventMetadata, teamMetadata, pantheonMetadata } = load("app/lib/content-seo.ts");
  assert.ok((await eventMetadata("7")).title.absolute.includes("Dota 2 Cup"));
  assert.equal(
    (await eventMetadata("8")).robots.index,
    false,
    "Hidden events must not receive indexable metadata",
  );
  assert.equal(
    (await eventMetadata("-1")).robots.index,
    false,
    "Local previews must not receive indexable metadata",
  );
  assert.equal(
    (await eventMetadata("7", true)).alternates.canonical,
    "https://seo.example.test/events/7/regulations",
  );
  assert.ok((await teamMetadata("9")).title.absolute.includes("Олена"));
  assert.equal(
    (await pantheonMetadata("event-7", "player-1")).alternates.canonical,
    "https://seo.example.test/pantheon/event-7/player-1",
  );
  assert.equal((await pantheonMetadata("event-7", "missing")).robots.index, false);

  const { newsSeo } = load("app/lib/news-seo.ts");
  const article = newsSeo(posts[0], "en");
  assert.ok(
    article.metadata.title.absolute.startsWith(posts[0].titleUk),
    "Metadata must use the same complete translation fallback as the visible article",
  );
  assert.equal(article.structuredData["@graph"][0].inLanguage, "uk");
  assert.equal(article.metadata.openGraph.images[0], "https://seo.example.test/assets/cover.webp");
  assert.equal(article.structuredData["@graph"][0].datePublished, posts[0].publishedAt);
  assert.ok(
    !(
      "datePublished" in
      newsSeo({ ...posts[0], publishedAt: "invalid" }, "uk").structuredData["@graph"][0]
    ),
  );
  assert.equal(seo.publicImageUrl("javascript:alert(1)"), undefined);

  const sitemap = load("app/sitemap.ts").default;
  const urls = (await sitemap()).map((entry) => entry.url);
  assert.ok(urls.includes("https://seo.example.test/news/published-story"));
  assert.ok(urls.includes("https://seo.example.test/events/7"));
  assert.ok(urls.includes("https://seo.example.test/pantheon/event-7/player-1"));
  assert.ok(
    !urls.some((url) => /events\/(?:8|-1)|\/admin|\/profile|\/login|\/register|\?/.test(url)),
  );
  assert.equal(new Set(urls).size, urls.length);
  unavailable = true;
  await assert.rejects(
    sitemap,
    /Database unavailable/,
    "An outage must not silently publish an incomplete sitemap",
  );
  const robots = load("app/robots.ts").default();
  assert.equal(robots.sitemap, "https://seo.example.test/sitemap.xml");

  const { StructuredData } = load("app/structured-data.tsx");
  const attack = "</script><script>alert(1)</script>";
  const markup = renderToStaticMarkup(await StructuredData({ data: { headline: attack } }));
  assert.ok(markup.includes('nonce="test-nonce"'));
  assert.ok(!markup.includes(attack));
  assert.equal(JSON.parse(seo.serializeJsonLd({ headline: attack })).headline, attack);
  console.log(
    "PASS: localized metadata, canonical URLs, published-only sitemap, translation fallback, missing records and CSP-safe JSON-LD.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
