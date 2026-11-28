/* eslint-disable @typescript-eslint/no-require-imports -- Test import parsing and private routes without external requests. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  ts = require("typescript");
const { gzipSync } = require("node:zlib");
const environment = { NODE_ENV: "test" };
let previewClock = Date.now();
class PreviewDate extends Date {
  static now() {
    return previewClock;
  }
}
let identity = { email: "editor@example.com", role: "editor" },
  pendingMfa = false,
  limited = false,
  fetches = 0;
let html =
    '<meta property="og:title" content="Imported title"><meta name="description" content="Imported description">',
  encoding = "";
let steamFixture = null;
let steamEventFixture = null;
let localizedFixtures = null;
let translationRequested = 0;
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const m = { exports: {} };
  cache.set(file, m);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    module: m,
    exports: m.exports,
    Buffer,
    URL,
    TextDecoder,
    Uint8Array,
    Request,
    Response,
    Headers,
    AbortController,
    AbortSignal,
    setTimeout,
    clearTimeout,
    crypto: require("node:crypto").webcrypto,
    process: { env: environment },
    Date: file.endsWith("local-content-preview.ts") ? PreviewDate : Date,
    require: (name) => {
      if (name.endsWith("/lib/auth"))
        return {
          requireAdminSecurity: async () =>
            !identity || identity.role === "user"
              ? new Response(null, { status: 403 })
              : pendingMfa
                ? new Response(null, { status: 428 })
                : null,
          getCurrentUser: async () => identity,
        };
      if (name.endsWith("/lib/auth-request"))
        return {
          limitApiRequest: async (_request, action) => {
            assert.equal(action, "news-import");
            return limited ? new Response(null, { status: 429 }) : null;
          },
        };
      if (name.endsWith("/cms/remote-image") || name === "./remote-image")
        return {
          fetchRemoteImage: async () => ({
            bytes: fs.readFileSync("public/assets/amaterasu-logo.png"),
            type: "image/png",
          }),
          fetchRemoteResource: async (_url, _signal, options) => {
            fetches++;
            if (_url.startsWith("https://store.steampowered.com/events/ajaxgetpartnerevent?"))
              return {
                bytes: Buffer.from(JSON.stringify(steamEventFixture)),
                url: _url,
                contentType: "application/json",
                encoding: "",
              };
            if (localizedFixtures?.[_url])
              return {
                bytes: Buffer.from(localizedFixtures[_url]),
                url: _url,
                contentType: "text/html",
                encoding: "",
              };
            if (_url.startsWith("https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/")) {
              assert.ok(options.contentTypes.includes("application/json"));
              assert.equal(
                new URL(_url).searchParams.get("feeds"),
                "steam_community_announcements",
              );
              return {
                bytes: Buffer.from(JSON.stringify(steamFixture)),
                url: _url,
                contentType: "application/json",
                encoding: "",
              };
            }
            assert.equal(options.maxBytes, 4 * 1024 * 1024);
            assert.ok(options.contentTypes.includes("text/html"));
            return {
              bytes: encoding === "gzip" ? gzipSync(html) : Buffer.from(html),
              url: "https://news.example/story",
              contentType: "text/html; charset=utf-8",
              encoding,
            };
          },
        };
      if (name.endsWith("news-translation.mjs")) {
        const actual = require(path.resolve(path.dirname(file), name));
        return {
          ...actual,
          translateTexts: async (texts) => {
            translationRequested++;
            return texts.map((value) => (value ? "Переклад: " + value : ""));
          },
        };
      }
      if (name.endsWith(".mjs")) return require(path.resolve(path.dirname(file), name));
      if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name + ".ts"));
      return require(name);
    },
  });
  return m.exports;
}
(async () => {
  const parser = load("app/lib/cms/news-import.ts"),
    helpers = load("app/lib/cms/news-import-data.ts");
  const fixture = String.raw`<!doctype html><html lang="uk"><head><base href="https://cdn.example/assets/"><title>Fallback</title>
 <meta CONTENT="OG &amp; title" PROPERTY="og:title"><meta property="og:description" content="A &quot;summary&quot;">
 <meta property="og:image" content="cover.jpg"><meta property="og:image" content="cover.jpg"><meta property="og:image" content="javascript:alert(1)">
 <meta property="og:video" content="https://youtu.be/M7lc1UVf-VE"><meta property="og:video" content="https://evil.example/embed/player">
 <meta property="og:site_name" content="News source"><link rel="canonical" href="https://news.example/story?id=42&amp;utm_source=test#part">
 <script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","headline":"JSON headline","articleBody":"<p>First paragraph.</p><p>Second paragraph.</p><script>alert(1)<\/script>","image":{"@id":"#cover"},"publisher":{"@id":"#publisher"},"datePublished":"2026-01-02T10:30:00Z"},{"@id":"#cover","@type":"ImageObject","url":"https://cdn.example/second.png"},{"@id":"#publisher","name":"Publisher"}]}</script></head></html>`;
  const meta = parser.extractNewsMetadata(fixture, "https://news.example/original");
  assert.equal(meta.title, "OG & title");
  assert.equal(meta.description, 'A "summary"');
  assert.equal(meta.language, "uk");
  assert.equal(meta.sourceUrl, "https://news.example/story?id=42");
  assert.equal(meta.body, "First paragraph.\nSecond paragraph.");
  assert.ok(!meta.body.includes("alert"));
  assert.deepEqual(Array.from(meta.images), [
    "https://cdn.example/assets/cover.jpg",
    "https://cdn.example/second.png",
  ]);
  assert.deepEqual(Array.from(meta.videos), ["https://www.youtube.com/watch?v=M7lc1UVf-VE"]);
  assert.equal(meta.publishedAt, "2026-01-02T10:30:00.000Z");
  const fallback = parser.extractNewsMetadata(
    '<title>HTML title</title><meta name="description" content="Fallback desc"><script type="application/ld+json">broken</script><link rel="canonical" href="https://evil.example/stolen">',
    "https://news.example/story",
  );
  assert.equal(fallback.title, "HTML title");
  assert.equal(fallback.description, "Fallback desc");
  assert.equal(fallback.sourceUrl, "https://news.example/story");
  const graph = parser.extractNewsMetadata(
    '<script type="application/ld+json">[{"@type":["Thing","NewsArticle"],"headline":"Graph title","description":"Graph desc","image":"//cdn.example/a.png","publisher":{"name":"Publisher"}}]</script>',
    "https://news.example/story",
  );
  assert.equal(graph.title, "Graph title");
  assert.equal(graph.sourceName, "Publisher");
  assert.equal(graph.images[0], "https://cdn.example/a.png");
  assert.equal(
    helpers.canonicalNewsUrl("https://news.example/story?b=2&utm_campaign=x&a=1#x"),
    "https://news.example/story?a=1&b=2",
  );
  assert.equal(helpers.canonicalNewsUrl("javascript:alert(1)"), "");
  const article = parser.extractNewsMetadata(
    '<main><nav>Menu</nav><article><p>Complete article.</p><p>Second paragraph.</p><img src="/article.png"><iframe src="https://www.youtube.com/embed/M7lc1UVf-VE"></iframe></article><footer>Footer</footer></main>',
    "https://news.example/story",
  );
  assert.equal(article.body, "Complete article.\nSecond paragraph.");
  assert.deepEqual(Array.from(article.images), ["https://news.example/article.png"]);
  assert.deepEqual(Array.from(article.videos), ["https://www.youtube.com/watch?v=M7lc1UVf-VE"]);
  const steam = load("app/lib/cms/steam-news-import.ts");
  const bbcode =
    '[img]{STEAM_CLAN_LOC_IMAGE}/3703047/cover.png[/img][p]Full update.[/p][list][*]First improvement[*]Second improvement[/list][previewyoutube=M7lc1UVf-VE;full][/previewyoutube][url="https://www.dota2.com/patches/7.42"]Patch notes[/url]';
  const decoded = steam.steamArticleContent(bbcode);
  assert.ok(decoded.body.includes("Full update."));
  assert.ok(decoded.body.includes("• First improvement"));
  assert.ok(!decoded.body.includes("[p]"));
  assert.ok(decoded.body.includes("Patch notes (https://www.dota2.com/patches/7.42)"));
  assert.equal(decoded.images[0], "https://clan.fastly.steamstatic.com/images/3703047/cover.png");
  assert.equal(decoded.videos[0], "https://www.youtube.com/watch?v=M7lc1UVf-VE");
  const dota = {
    ...meta,
    title: "7.42 Gameplay Update",
    body: "",
    publishedAt: "",
    language: "en",
    sourceUrl: "https://www.dota2.com/newsentry/123",
  };
  steamFixture = {
    appnews: {
      appid: 570,
      newsitems: [
        {
          title: dota.title,
          contents: bbcode,
          date: 1795032046,
          feedname: "steam_community_announcements",
        },
      ],
    },
  };
  const full = await steam.officialSteamContent(dota, dota.sourceUrl, new AbortController().signal);
  assert.ok(full.body.includes("Full update."));
  assert.equal(full.sourceUrl, dota.sourceUrl);
  assert.ok(full.publishedAt);
  steamEventFixture = {
    success: 1,
    event: {
      gid: "123",
      clan_steamid: "103582791433224455",
      announcement_body: {
        headline: "Українська новина",
        body: "[p]Повний український текст.[/p]",
        language: 26,
        posttime: 1795032046,
      },
    },
  };
  const steamUkrainian = await steam.ukrainianSteamEvent(
    dota,
    dota.sourceUrl,
    new AbortController().signal,
  );
  assert.equal(steamUkrainian.body, "Повний український текст.");
  assert.equal(steamUkrainian.translation, "source");
  assert.equal(steamUkrainian.language, "uk");
  steamEventFixture.event.announcement_body.language = 0;
  assert.equal(
    await steam.ukrainianSteamEvent(dota, dota.sourceUrl, new AbortController().signal),
    null,
    "Steam's silent English fallback is never labeled Ukrainian",
  );
  const beforeUnknown = fetches;
  await steam.officialSteamContent(
    dota,
    "https://www.dota2.com.evil.example/newsentry/123",
    new AbortController().signal,
  );
  assert.equal(fetches, beforeUnknown, "Only official hosts use the Steam connector");
  steamFixture.appnews.newsitems.push({ ...steamFixture.appnews.newsitems[0] });
  assert.equal(
    (await steam.officialSteamContent(dota, dota.sourceUrl, new AbortController().signal)).body,
    "",
    "Ambiguous Steam articles are not guessed",
  );
  fetches = 0;
  const ukrainian = load("app/lib/cms/ukrainian-news-import.ts");
  assert.deepEqual(
    Array.from(
      ukrainian.ukrainianSourceLinks(
        '<link rel="alternate" hreflang="uk-UA" href="/uk/story"><link rel="alternate" hreflang="uk" href="http://127.0.0.1"><link rel="alternate" hreflang="en" href="/en/story">',
        "https://news.example/story",
      ),
    ),
    ["https://news.example/uk/story"],
  );
  localizedFixtures = {
    "https://news.example/story":
      '<html lang="en"><head><title>Original</title><link rel="alternate" hreflang="uk" href="/uk/story"></head><body><article>Full original.</article></body></html>',
    "https://news.example/uk/story":
      '<html lang="uk"><head><title>Український заголовок</title></head><body><article>Повний український текст.</article></body></html>',
  };
  const localized = await ukrainian.ukrainianNewsImport(
    "https://news.example/story",
    new AbortController().signal,
  );
  assert.equal(localized.title, "Український заголовок");
  assert.equal(localized.body, "Повний український текст.");
  assert.equal(localized.translation, "source");
  assert.equal(translationRequested, 0, "An existing Ukrainian article never calls the translator");
  localizedFixtures["https://news.example/uk/story"] =
    localizedFixtures["https://news.example/story"];
  const automatic = await ukrainian.ukrainianNewsImport(
    "https://news.example/story",
    new AbortController().signal,
  );
  assert.equal(automatic.translation, "automatic");
  assert.equal(automatic.language, "uk");
  assert.equal(automatic.originalLanguage, "en");
  assert.equal(automatic.body, "Переклад: Full original.");
  assert.equal(
    translationRequested,
    1,
    "A falsely advertised Ukrainian page falls back to translation",
  );
  localizedFixtures = null;
  fetches = 0;
  const api = load("app/api/admin/news/import/route.ts");
  const request = (
    data = { url: "https://news.example/story" },
    origin = "https://amaterasu-esports.pp.ua",
  ) =>
    new Request("https://amaterasu-esports.pp.ua/api/admin/news/import", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  identity = null;
  assert.equal((await api.POST(request())).status, 403);
  identity = { email: "user@example.com", role: "user" };
  assert.equal((await api.POST(request())).status, 403);
  identity = { email: "editor@example.com", role: "editor" };
  pendingMfa = true;
  assert.equal((await api.POST(request())).status, 428);
  pendingMfa = false;
  assert.equal((await api.POST(request({}, "https://foreign.example"))).status, 403);
  limited = true;
  assert.equal((await api.POST(request())).status, 429);
  limited = false;
  assert.equal(fetches, 0);
  assert.equal((await api.POST(request({ url: 42 }))).status, 400);
  let response = await api.POST(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal((await response.json()).metadata.title, "Переклад: Imported title");
  encoding = "gzip";
  response = await api.POST(request());
  assert.equal(response.status, 200);
  html = "x".repeat(5 * 1024 * 1024);
  assert.equal((await api.POST(request())).status, 400);
  encoding = "";
  html = "<html><body>No news metadata</body></html>";
  assert.equal((await api.POST(request())).status, 422);
  const localRequest = () =>
    new Request("http://localhost:3000/api/admin/news/import", {
      method: "POST",
      headers: { Origin: "http://localhost:3000", "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://news.example/story" }),
    });
  environment.NODE_ENV = "development";
  environment.ADMIN_PREVIEW = "true";
  identity = null;
  limited = true;
  html = '<meta property="og:title" content="Local preview import">';
  const proxy = load("proxy.ts");
  const previewRequest = localRequest();
  assert.equal(
    (await proxy.proxy(Object.assign(previewRequest, { nextUrl: new URL(previewRequest.url) })))
      .status,
    200,
    "Local preview import reaches its route without the DB-backed generic limiter",
  );
  assert.equal(
    (await api.POST(localRequest())).status,
    200,
    "Explicit local preview imports without a database or session",
  );
  const source = load("app/api/admin/media/source/route.ts");
  const localImage = () =>
    new Request("http://localhost:3000/api/admin/media/source", {
      method: "POST",
      headers: { Origin: "http://localhost:3000", "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://images.example/cover.png" }),
    });
  assert.equal(
    (await source.POST(localImage())).status,
    200,
    "Preview image cropping uses the same local-only read access",
  );
  for (let i = 1; i < 30; i++) assert.equal((await api.POST(localRequest())).status, 200);
  const beforeBlocked = fetches;
  assert.equal(
    (await api.POST(localRequest())).status,
    429,
    "Preview import remains rate limited without storage",
  );
  assert.equal(fetches, beforeBlocked, "Preview budget is enforced before fetching the source");
  previewClock += 15 * 60 * 1000 + 1;
  assert.equal((await api.POST(localRequest())).status, 200, "Preview budget expires");
  const foreignPreview = new Request("http://localhost:3000/api/admin/news/import", {
    method: "POST",
    headers: { Origin: "https://foreign.example", "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://news.example/story" }),
  });
  assert.equal((await api.POST(foreignPreview)).status, 403);
  assert.equal(
    (await api.POST(request())).status,
    403,
    "A public hostname cannot use local preview access",
  );
  environment.NODE_ENV = "production";
  assert.equal((await api.POST(localRequest())).status, 403, "Production ignores the preview flag");
  assert.equal((await source.POST(localImage())).status, 403);
  identity = { email: "editor@example.com", role: "editor" };
  pendingMfa = true;
  assert.equal(
    (await api.POST(localRequest())).status,
    428,
    "Production still requires MFA even if ADMIN_PREVIEW is set",
  );
  environment.NODE_ENV = "development";
  environment.ADMIN_PREVIEW = "false";
  identity = null;
  pendingMfa = false;
  assert.equal(
    (await api.POST(localRequest())).status,
    403,
    "Disabling preview restores authentication in development",
  );
  console.log(
    "PASS: Open Graph/JSON-LD/article text, full Steam content/media, safe URLs, source attribution, preview/MFA/origin/rate guards and bounded gzip decoding.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
