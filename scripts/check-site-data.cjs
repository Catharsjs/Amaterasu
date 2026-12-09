// Run with: node scripts/check-site-data.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- Render real React contexts from isolated TS modules. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToString } = require("react-dom/server");

function loader(react = React, globals = {}, dependencies = {}) {
  const cache = new Map();
  function load(file) {
    file = path.resolve(file);
    if (file.endsWith(".json")) return JSON.parse(fs.readFileSync(file, "utf8"));
    if (cache.has(file)) return cache.get(file).exports;
    const testModule = { exports: {} };
    cache.set(file, testModule);
    const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText;
    const localRequire = (name) => {
      if (name in dependencies) return dependencies[name];
      if (name === "react") return react;
      if (name === "next/link") return "a";
      if (name === "next/image") return "img";
      if (name.endsWith("use-language"))
        return { useLanguage: () => ({ lang: "en", toggleLanguage: () => {} }) };
      if (name.endsWith(".css")) return {};
      if (name === "next/navigation")
        return { usePathname: () => "/about", useRouter: () => ({ back: () => {} }) };
      if (name.startsWith(".")) {
        let resolved = path.resolve(path.dirname(file), name);
        if (!path.extname(resolved)) resolved += fs.existsSync(resolved + ".ts") ? ".ts" : ".tsx";
        return load(resolved);
      }
      return require(name);
    };
    vm.runInNewContext(source, {
      module: testModule,
      exports: testModule.exports,
      require: localRequire,
      structuredClone,
      AbortController,
      URL,
      ...globals,
    });
    return testModule.exports;
  }
  return load;
}

async function main() {
  let articlePosts = [{ slug: "published-story" }],
    articleReadFailed = false;
  const missingStory = new Error("HTTP 404");
  const testArticlePage = loader(
    React,
    { process: { env: { NODE_ENV: "production" } } },
    {
      "next/navigation": {
        notFound: () => {
          throw missingStory;
        },
      },
      "next/headers": { cookies: async () => ({ get: () => ({ value: "en" }) }) },
      "../../lib/cms/public-data": {
        readPublicNews: async () => {
          if (articleReadFailed) throw new Error("Database unavailable");
          return articlePosts;
        },
      },
    },
  )("app/news/[slug]/page.tsx").default;
  assert.ok(await testArticlePage({ params: Promise.resolve({ slug: "published-story" }) }));
  articlePosts = [];
  await assert.rejects(
    testArticlePage({ params: Promise.resolve({ slug: "missing-story" }) }),
    (error) => error === missingStory,
  );
  articleReadFailed = true;
  const unavailableArticle = await testArticlePage({
    params: Promise.resolve({ slug: "published-story" }),
  });
  assert.equal(
    unavailableArticle.props.children.props.en,
    true,
    "A backend outage is not treated as a missing article",
  );
  const { ContentUnavailable } = loader()("app/content-unavailable.tsx");
  const outageHtml = renderToString(React.createElement(ContentUnavailable, { en: true }));
  assert.ok(outageHtml.includes("Could not load the content"));
  assert.ok(outageHtml.includes("Try again"));
  console.log(
    "PASS: published article lookup, missing article 404 and a distinct retryable backend failure.",
  );
  let pools = 0;
  const database = loader(
    React,
    {
      process: { env: { NODE_ENV: "production", DATABASE_URL: "postgresql://test.invalid/test" } },
    },
    {
      postgres: (_url, options) => {
        pools++;
        assert.equal(options.max, 10);
        return {};
      },
      "drizzle-orm/postgres-js": { drizzle: (client) => client },
      "./schema": {},
    },
  )("db/index.ts");
  assert.equal(database.getDb(), database.getDb());
  assert.equal(pools, 1, "SSR and API calls must reuse the production connection pool");
  const records = [
    {
      id: 1,
      kind: "page-home-en",
      visible: true,
      sortOrder: 0,
      updatedAt: "",
      data: { title: "Published heading" },
    },
  ];
  const initialData = {
    records,
    news: [
      {
        id: 1,
        slug: "published-story",
        category: "amaterasu",
        titleEn: "Published story",
        titleUk: "Published story",
        bodyEn: "Story body",
        bodyUk: "Story body",
        excerptEn: "Excerpt",
        excerptUk: "Excerpt",
        imageUrl: "",
        comments: 0,
        reactions: 0,
        publishedAt: null,
      },
    ],
    session: { authenticated: true, canAccessAdmin: true, adminHref: "/admin/members" },
  };
  const load = loader();
  const localEvent = {
    id: -101,
    kind: "events",
    data: { name: "Local Dota 2 Cup", status: "upcoming", bannerUrl: "data:image/png;base64,test" },
    visible: true,
    sortOrder: 0,
    updatedAt: "",
  };
  const localWorkspace = {
    savedRecords: [
      localEvent,
      { ...localEvent, id: -102, visible: false },
      {
        ...localEvent,
        id: -103,
        kind: "news",
        data: { titleUk: "Local news", bodyUk: "Local story", imageUrl: "/assets/test.png" },
      },
      { ...localEvent, id: -104, kind: "news", visible: false },
    ],
  };
  const localDrafts = loader(React, {
    process: { env: { NODE_ENV: "development" } },
    sessionStorage: {
      getItem: (key) =>
        key === "amaterasu-local-preview"
          ? "true"
          : key === "amaterasu-admin-session-v1"
            ? "local-session"
            : JSON.stringify(localWorkspace),
    },
  })("app/admin/draft-session.ts");
  const localRecords = await localDrafts.readPreviewPublishedRecords();
  assert.equal(
    localRecords.length,
    2,
    "Only visible local events and news reach the public preview",
  );
  assert.equal(localRecords[0].id, localEvent.id);
  assert.equal(localRecords[0].data.bannerUrl, localEvent.data.bannerUrl);
  localWorkspace.savedRecords.push({
    ...localEvent,
    id: -100,
    kind: "settings",
    visible: false,
    data: { name: "Discord", url: "https://discord.gg/test" },
  });
  assert.equal(
    (await localDrafts.readPreviewPublishedRecords()).find((row) => row.kind === "settings")
      .visible,
    false,
    "Hidden social links override default preview links",
  );
  localWorkspace.savedRecords.pop();
  const { previewNews } = load("app/lib/cms/preview-news.ts");
  const newsBlocks = load("app/lib/cms/news-blocks.ts");
  const articleDocument = {
    intro: "Original description",
    blocks: [
      {
        id: "a",
        type: "image",
        text: "",
        imageUrl: "/assets/test.png",
        alt: "Final match",
        width: 900,
        height: 600,
      },
      {
        id: "b",
        type: "image-text-right",
        text: "Text on right",
        imageUrl: "/assets/right.png",
        alt: "",
        width: 600,
        height: 900,
      },
      {
        id: "c",
        type: "image-text-left",
        text: "Text on left",
        imageUrl: "/assets/left.png",
        alt: "",
        width: 900,
        height: 600,
      },
      {
        id: "d",
        type: "text",
        text: "Last paragraph <script>unsafe()</script>",
        imageUrl: "",
        alt: "",
        width: 0,
        height: 0,
      },
    ],
  };
  const articleValue = newsBlocks.writeNewsDocument(articleDocument);
  assert.equal(newsBlocks.newsDocumentIssues(articleValue).length, 0);
  assert.equal(newsBlocks.readNewsDocument(articleValue).blocks.length, 4);
  assert.equal(newsBlocks.readNewsDocument("Old article").intro, "Old article");
  const articleHtml = renderToString(
    React.createElement(load("app/news/news-body.tsx").NewsBody, { value: articleValue }),
  );
  assert.ok(articleHtml.includes('src="/assets/test.png"'));
  assert.ok(articleHtml.includes("news-article-block-image-text-right"));
  assert.ok(articleHtml.includes("news-article-block-image-text-left"));
  assert.ok(articleHtml.includes("Last paragraph"));
  assert.ok(!articleHtml.includes("<script>"));
  assert.ok(!articleHtml.includes("amaterasu-news:v1"));
  assert.equal(newsBlocks.validNewsImageSize(100, 2000), false);
  assert.equal(newsBlocks.validNewsImageSize(2000, 100), false);
  assert.equal(newsBlocks.validNewsImageSize(1200, 800), true);
  for (const [width, height, valid] of [
    [320, 320, true],
    [3840, 3840, true],
    [319, 320, false],
    [320, 319, false],
    [3841, 2160, false],
    [1280, 320, false],
  ]) {
    assert.equal(newsBlocks.validNewsImageSize(width, height), valid, `photo ${width}x${height}`);
  }
  for (const [width, height, valid] of [
    [1280, 720, true],
    [720, 1280, true],
    [1279, 720, false],
    [720, 1279, false],
    [1280, 719, false],
    [719, 1280, false],
    [640, 360, false],
    [1920, 1080, true],
    [3840, 2160, true],
    [2160, 3840, true],
    [2160, 2160, true],
    [319, 180, false],
    [320, 179, false],
    [3841, 2160, false],
    [2160, 3841, false],
    [3840, 2161, false],
    [1000, 320, false],
  ]) {
    assert.equal(newsBlocks.validNewsVideoSize(width, height), valid, `video ${width}x${height}`);
  }
  const smallVideo = {
    intro: "Video",
    blocks: [
      {
        id: "small-video",
        type: "image",
        text: "",
        imageUrl: "/api/media/small.mp4",
        mediaType: "video",
        alt: "",
        width: 1280,
        height: 720,
      },
    ],
  };
  assert.equal(newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(smallVideo)).length, 0);
  assert.ok(
    renderToString(
      React.createElement(load("app/news/news-body.tsx").NewsBody, {
        value: newsBlocks.writeNewsDocument(smallVideo),
      }),
    ).includes("<video"),
  );
  for (const mediaType of ["image", "video"]) {
    const captioned = {
      intro: "Article description",
      blocks: [
        {
          ...articleDocument.blocks[0],
          mediaType,
          imageUrl: mediaType === "video" ? "/api/media/clip.mp4" : "/assets/test.png",
          ...(mediaType === "video" ? { width: 1280, height: 720 } : {}),
          mediaTitle: "Media title",
          mediaCaption: "Media caption",
        },
      ],
    };
    const value = newsBlocks.writeNewsDocument(captioned);
    assert.equal(newsBlocks.newsDocumentIssues(value).length, 0);
    const markup = renderToString(
      React.createElement(load("app/news/news-body.tsx").NewsBody, { value }),
    );
    const mediaIndex = markup.indexOf(mediaType === "video" ? "<video" : "<img");
    assert.ok(markup.indexOf("Media title") < mediaIndex);
    assert.ok(markup.indexOf("<figcaption>Media caption</figcaption>") > mediaIndex);
    captioned.blocks[0].mediaTitle = "";
    captioned.blocks[0].mediaCaption = "";
    const emptyValue = newsBlocks.writeNewsDocument(captioned);
    assert.equal(newsBlocks.newsDocumentIssues(emptyValue).length, 0);
    const emptyMarkup = renderToString(
      React.createElement(load("app/news/news-body.tsx").NewsBody, { value: emptyValue }),
    );
    assert.ok(!emptyMarkup.includes("news-media-title"));
    assert.ok(!emptyMarkup.includes("figcaption"));
    captioned.blocks[0].mediaTitle = "x".repeat(201);
    assert.ok(newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(captioned)).length);
  }
  const videoLink = load("app/lib/cms/news-video-link.ts").newsVideoLink;
  for (const url of [
    "https://youtu.be/M7lc1UVf-VE?si=shared",
    "https://www.youtube.com/watch?v=M7lc1UVf-VE&feature=shared",
    "https://m.youtube.com/shorts/M7lc1UVf-VE",
    "https://www.youtube.com/live/M7lc1UVf-VE",
    "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
  ]) {
    const link = videoLink(url);
    assert.equal(link.url, "https://www.youtube.com/watch?v=M7lc1UVf-VE");
    assert.equal(link.embed, "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE");
    const value = newsBlocks.writeNewsDocument({
      intro: "External video",
      blocks: [
        {
          id: "external",
          type: "image",
          text: "",
          imageUrl: link.url,
          mediaType: "video",
          width: 1280,
          height: 720,
          alt: "Highlights",
        },
      ],
    });
    assert.equal(newsBlocks.newsDocumentIssues(value).length, 0);
    const html = renderToString(
      React.createElement(load("app/news/news-body.tsx").NewsBody, { value }),
    );
    assert.ok(html.includes("<iframe"));
    assert.ok(html.includes('src="https://www.youtube-nocookie.com/embed/M7lc1UVf-VE"'));
    assert.ok(html.includes('referrerPolicy="strict-origin-when-cross-origin"'));
    assert.ok(!html.includes("<video"));
    assert.ok(!html.includes("/api/media/"));
  }
  const direct = "https://cdn.example.com/highlights.MP4?token=secret";
  const mediaLink = load("app/lib/cms/news-video-link.ts").newsExternalMediaLink;
  for (const extension of ["jpg", "JPEG", "png", "webp", "gif", "avif"]) {
    const photo = `https://cdn.example.com/photo.${extension}?token=test`;
    assert.equal(mediaLink(photo).url, photo);
    assert.equal(mediaLink(photo).mediaType, "image");
  }
  assert.equal(mediaLink("https://youtu.be/M7lc1UVf-VE").mediaType, "video");
  assert.equal(mediaLink("javascript:alert(1)"), null);
  assert.equal(mediaLink("https://cdn.example.com/image.svg"), null);
  assert.equal(mediaLink("https://cdn.example.com/page.html"), null);
  assert.equal(videoLink(direct).url, direct);
  assert.equal(videoLink(direct).embed, null);
  assert.ok(videoLink("https://cdn.example.com/highlights.webm"));
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,test",
    "http://cdn.example.com/test.mp4",
    "https://youtube.com.evil.test/watch?v=M7lc1UVf-VE",
    "https://youtube.com@evil.test/watch?v=M7lc1UVf-VE",
    "https://youtube.com/watch?v=invalid",
    "https://youtube.com/embed/M7lc1UVf-VE/extra",
    '<iframe src="https://youtube.com"></iframe>',
    "https://example.com/page",
    "https://user:password@cdn.example.com/test.mp4",
  ]) {
    assert.equal(videoLink(url), null, url);
    const html = renderToString(
      React.createElement(load("app/news/news-embedded-video.tsx").NewsEmbeddedVideo, {
        src: url,
        title: "Test",
        width: 1280,
        height: 720,
      }),
    );
    assert.equal(html, "");
  }
  console.log(
    "PASS: external video URL normalization, YouTube rendering/publication, direct signed MP4/WebM links and malicious embed rejection.",
  );
  const badDocument = structuredClone(articleDocument);
  badDocument.blocks[0].imageUrl = "javascript:alert(1)";
  assert.ok(newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(badDocument)).length);
  badDocument.blocks[0].imageUrl = "data:image/png;base64,iVBORw0KGgo=";
  assert.ok(newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(badDocument)).length);
  assert.equal(
    newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(badDocument), true).length,
    0,
  );
  for (const type of ["image", "image-text-right", "image-text-left"]) {
    const videoDocument = {
      intro: "Video article",
      blocks: [
        {
          id: "video",
          type,
          text: type === "image" ? "" : "Video details",
          imageUrl: "/api/media/test.mp4",
          mediaType: "video",
          alt: "Highlights",
          width: 1920,
          height: 1080,
        },
      ],
    };
    const value = newsBlocks.writeNewsDocument(videoDocument);
    assert.equal(newsBlocks.newsDocumentIssues(value).length, 0);
    assert.equal(newsBlocks.readNewsDocument(value).blocks[0].mediaType, "video");
    const videoHtml = renderToString(
      React.createElement(load("app/news/news-body.tsx").NewsBody, { value }),
    );
    assert.ok(videoHtml.includes("<video"));
    assert.ok(!videoHtml.includes('controls=""'));
    assert.ok(videoHtml.includes('muted=""'));
    assert.ok(videoHtml.includes('class="news-video-passive"'));
    assert.ok(videoHtml.includes('tabindex="-1"'));
    assert.ok(videoHtml.includes('preload="metadata"'));
    assert.ok(!videoHtml.includes("<img"));
    assert.equal(videoHtml.includes("Video details"), type !== "image");
    const block = videoDocument.blocks[0];
    block.allowSeeking = true;
    const controlledHtml = renderToString(
      React.createElement(load("app/news/news-body.tsx").NewsBody, {
        value: newsBlocks.writeNewsDocument(videoDocument),
      }),
    );
    assert.ok(controlledHtml.includes('controls=""'));
    assert.ok(!controlledHtml.includes("news-video-passive"));
    block.allowSeeking = "yes";
    assert.ok(newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(videoDocument)).length);
    block.allowSeeking = false;
    block.imageUrl = "javascript:alert(1)";
    assert.ok(newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(videoDocument)).length);
    block.imageUrl = "data:video/mp4;base64,AAAA";
    assert.ok(newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(videoDocument)).length);
    assert.equal(
      newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(videoDocument), true).length,
      0,
    );
    block.mediaType = "image";
    assert.ok(
      newsBlocks.newsDocumentIssues(newsBlocks.writeNewsDocument(videoDocument), true).length,
    );
  }
  let playback = 0,
    pauses = 0,
    setupVideoEffect;
  const captionTrack = { kind: "captions", mode: "showing" };
  const captionListeners = new Map();
  const mediaListeners = new Map();
  const tracks = [captionTrack];
  tracks.addEventListener = (name, callback) => captionListeners.set(name, callback);
  tracks.removeEventListener = (name) => captionListeners.delete(name);
  const observedVideo = {
    textTracks: tracks,
    addEventListener: (name, callback) => mediaListeners.set(name, callback),
    removeEventListener: (name) => mediaListeners.delete(name),
    play: () => {
      playback++;
      return Promise.resolve();
    },
    pause: () => {
      pauses++;
    },
  };
  const observers = [],
    visibilityListeners = new Map();
  const videoDocumentMock = {
    hidden: false,
    addEventListener: (name, listener) => visibilityListeners.set(name, listener),
    removeEventListener: (name) => visibilityListeners.delete(name),
  };
  const Video = loader(
    {
      ...React,
      useRef: () => ({ current: observedVideo }),
      useEffect: (effect) => {
        setupVideoEffect = effect;
      },
    },
    {
      document: videoDocumentMock,
      IntersectionObserver: class {
        constructor(callback) {
          this.notify = callback;
          observers.push(this);
        }
        observe(video) {
          assert.equal(video, observedVideo);
        }
        disconnect() {
          this.disconnected = true;
        }
      },
    },
  )("app/news/news-video.tsx").NewsVideo;
  const passive = Video({ src: "/clip.mp4", width: 1280, height: 720 });
  assert.equal(passive.props.controls, false);
  assert.equal(passive.props.muted, true);
  assert.equal(passive.props.tabIndex, -1);
  const releaseVideo = setupVideoEffect();
  assert.equal(captionTrack.mode, "disabled");
  captionTrack.mode = "showing";
  captionListeners.get("change")();
  assert.equal(captionTrack.mode, "disabled");
  const addedSubtitle = { kind: "subtitles", mode: "showing" };
  tracks.push(addedSubtitle);
  captionListeners.get("addtrack")();
  assert.equal(addedSubtitle.mode, "disabled");
  assert.equal(playback, 0, "Do not play before the user scrolls to the video");
  observers[0].notify([{ isIntersecting: true, intersectionRatio: 0.6 }]);
  assert.equal(playback, 1);
  observers[0].notify([{ isIntersecting: false, intersectionRatio: 0 }]);
  assert.equal(pauses, 1, "Pause outside the viewport");
  observers[0].notify([{ isIntersecting: true, intersectionRatio: 0.6 }]);
  videoDocumentMock.hidden = true;
  visibilityListeners.get("visibilitychange")();
  assert.equal(pauses, 2, "Pause when the tab is hidden");
  videoDocumentMock.hidden = false;
  visibilityListeners.get("visibilitychange")();
  assert.equal(playback, 3);
  observedVideo.play = () => Promise.reject(new Error("Autoplay blocked"));
  visibilityListeners.get("visibilitychange")();
  await Promise.resolve();
  releaseVideo();
  assert.equal(observers[0].disconnected, true);
  assert.equal(visibilityListeners.size, 0);
  assert.equal(pauses, 3);
  assert.equal(captionListeners.size, 0);
  assert.equal(mediaListeners.size, 0);
  captionTrack.mode = "showing";
  const controlled = Video({ src: "/clip.mp4", width: 1280, height: 720, allowSeeking: true });
  assert.equal(controlled.props.controls, true);
  assert.equal(controlled.props.muted, false);
  assert.equal(controlled.props.loop, false);
  assert.equal(setupVideoEffect(), undefined, "Normal videos wait for user playback");
  assert.equal(captionTrack.mode, "showing", "Normal mode preserves caption preferences");
  assert.equal(observers.length, 1, "Normal mode does not install autoplay observers");

  let youtubeEffect, youtubeEvents, youtubePlayer;
  const youtubeObservers = [];
  const youtubeFrame = {
    src: "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?enablejsapi=1",
    parentNode: null,
  };
  const youtubeCalls = [];
  const captionCalls = [];
  let youtubeCaptionsLoaded = true;
  const captionTimers = new Map();
  let captionTimerId = 0;
  const EmbeddedVideo = loader(
    {
      ...React,
      useRef: () => ({ current: youtubeFrame }),
      useEffect: (effect) => {
        youtubeEffect = effect;
      },
    },
    {
      document: videoDocumentMock,
      window: { location: { origin: "https://site.example" } },
      setTimeout(callback) {
        const id = ++captionTimerId;
        captionTimers.set(id, () => {
          captionTimers.delete(id);
          callback();
        });
        return id;
      },
      clearTimeout(id) {
        captionTimers.delete(id);
      },
      IntersectionObserver: class {
        constructor(callback) {
          this.notify = callback;
          youtubeObservers.push(this);
        }
        observe(element) {
          assert.equal(element, youtubeFrame);
        }
        disconnect() {
          this.disconnected = true;
        }
      },
    },
    {
      "./youtube-player": {
        loadYouTubePlayer: () =>
          Promise.resolve({
            Player: class {
              constructor(element, options) {
                assert.equal(element, youtubeFrame);
                // eslint-disable-next-line @typescript-eslint/no-this-alias -- Inspect the fake player created by the real effect.
                youtubePlayer = this;
                youtubeEvents = options.events;
              }
              mute() {
                youtubeCalls.push("mute");
              }
              playVideo() {
                youtubeCalls.push("play");
              }
              pauseVideo() {
                youtubeCalls.push("pause");
              }
              destroy() {
                youtubeCalls.push("destroy");
              }
              getOptions() {
                return youtubeCaptionsLoaded ? ["captions"] : [];
              }
              setOption(module, option, value) {
                captionCalls.push([module, option, value]);
              }
              unloadModule(module) {
                assert.equal(module, "captions");
                youtubeCaptionsLoaded = false;
              }
            },
          }),
      },
    },
  )("app/news/news-embedded-video.tsx").NewsEmbeddedVideo;
  const automaticEmbed = EmbeddedVideo({
    src: "https://youtu.be/M7lc1UVf-VE",
    title: "Loop",
    width: 1280,
    height: 720,
    allowSeeking: false,
  });
  const embedUrl = new URL(automaticEmbed.props.src);
  for (const [name, value] of Object.entries({
    enablejsapi: "1",
    controls: "0",
    mute: "1",
    loop: "1",
    playlist: "M7lc1UVf-VE",
    playsinline: "1",
    disablekb: "1",
    cc_load_policy: "0",
  }))
    assert.equal(embedUrl.searchParams.get(name), value);
  assert.equal(automaticEmbed.props.tabIndex, -1);
  assert.ok(automaticEmbed.props.allow.includes("autoplay"));
  const releaseYoutube = youtubeEffect();
  assert.equal(new URL(youtubeFrame.src).searchParams.get("origin"), "https://site.example");
  youtubeObservers[0].notify([{ isIntersecting: true, intersectionRatio: 0.6 }]);
  assert.equal(youtubeCalls.length, 0, "Wait for YouTube readiness before playback");
  await Promise.resolve();
  assert.ok(youtubePlayer);
  youtubeEvents.onReady();
  assert.equal(youtubeCaptionsLoaded, false);
  assert.equal(captionCalls[0][0], "captions");
  assert.equal(captionCalls[0][1], "track");
  youtubeCaptionsLoaded = true;
  youtubeEvents.onApiChange();
  assert.equal(youtubeCaptionsLoaded, false, "Late caption modules are disabled in autoplay mode");
  youtubeEvents.onApiChange();
  assert.equal(captionCalls.length, 2, "Unloading captions does not trigger an event loop");
  youtubeCaptionsLoaded = false;
  youtubeEvents.onApiChange();
  youtubeCaptionsLoaded = true;
  for (const callback of [...captionTimers.values()]) callback();
  assert.equal(
    youtubeCaptionsLoaded,
    false,
    "Disable captions when YouTube updates its cache after the API event",
  );
  assert.equal(captionCalls.length, 3);
  assert.equal(captionTimers.size, 0);
  assert.deepEqual(youtubeCalls.slice(-2), ["mute", "play"]);
  youtubeObservers[0].notify([{ isIntersecting: false, intersectionRatio: 0 }]);
  assert.equal(youtubeCalls.at(-1), "pause");
  youtubeEvents.onStateChange({ data: 1 });
  assert.equal(youtubeCalls.at(-1), "pause", "Late playback cannot run off screen");
  youtubeObservers[0].notify([{ isIntersecting: true, intersectionRatio: 0.6 }]);
  youtubeEvents.onStateChange({ data: 0 });
  assert.deepEqual(youtubeCalls.slice(-2), ["mute", "play"], "Loop after the end while visible");
  videoDocumentMock.hidden = true;
  visibilityListeners.get("visibilitychange")();
  assert.equal(youtubeCalls.at(-1), "pause");
  videoDocumentMock.hidden = false;
  visibilityListeners.get("visibilitychange")();
  assert.deepEqual(youtubeCalls.slice(-2), ["mute", "play"]);
  releaseYoutube();
  assert.equal(captionTimers.size, 0, "Cancel pending caption retries on mode change or unmount");
  assert.equal(youtubeCalls.at(-1), "destroy");
  assert.equal(youtubeObservers[0].disconnected, true);
  assert.equal(visibilityListeners.size, 0);
  const normalEmbed = EmbeddedVideo({
    src: "https://youtu.be/M7lc1UVf-VE",
    title: "Normal",
    width: 1280,
    height: 720,
    allowSeeking: true,
  });
  assert.equal(normalEmbed.props.src, "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE");
  assert.equal(youtubeEffect(), undefined);
  assert.equal(youtubeObservers.length, 1);
  EmbeddedVideo({
    src: "https://youtu.be/M7lc1UVf-VE",
    title: "Unmounted",
    width: 1280,
    height: 720,
    allowSeeking: false,
  });
  youtubePlayer = null;
  youtubeEffect()();
  await Promise.resolve();
  assert.equal(youtubePlayer, null, "Unmount before the API resolves does not create a player");
  console.log(
    "PASS: manual playback, muted viewport loops, hidden tabs, YouTube readiness, mode parameters and cleanup.",
  );
  const apiWindow = {};
  let addedScript,
    timerCallback,
    previousReady = 0;
  apiWindow.onYouTubeIframeAPIReady = () => {
    previousReady++;
  };
  const apiLoader = loader(React, {
    window: apiWindow,
    document: {
      createElement: () => ({
        remove() {
          this.removed = true;
        },
      }),
      querySelector: () => ({ nonce: "trusted-nonce" }),
      head: {
        append(script) {
          addedScript = script;
        },
      },
    },
    setTimeout(callback) {
      timerCallback = callback;
      return 1;
    },
    clearTimeout() {
      timerCallback = null;
    },
  })("app/news/youtube-player.ts").loadYouTubePlayer;
  const firstApi = apiLoader();
  assert.equal(firstApi, apiLoader(), "Multiple embeds share one API script");
  assert.equal(addedScript.src, "https://www.youtube.com/iframe_api");
  assert.equal(addedScript.nonce, "trusted-nonce");
  addedScript.onerror();
  await assert.rejects(firstApi, /YouTube player unavailable/);
  assert.equal(addedScript.removed, true);
  assert.equal(timerCallback, null);
  const retryApi = apiLoader();
  const timeout = timerCallback;
  timeout();
  await assert.rejects(retryApi, /YouTube player unavailable/);
  const readyApi = apiLoader();
  apiWindow.YT = { Player: class {} };
  apiWindow.onYouTubeIframeAPIReady();
  assert.equal(await readyApi, apiWindow.YT);
  assert.equal(await apiLoader(), apiWindow.YT);
  assert.equal(previousReady, 1);
  assert.equal(timerCallback, null);
  console.log(
    "PASS: shared YouTube API loader, CSP nonce, bounded failure, retry and existing readiness callbacks.",
  );
  const { chronologicalEvents } = load("app/events/timeline-model.ts");
  const calendarRecord = (id, data, visible = true) => ({
    ...localEvent,
    id,
    visible,
    data: { name: `Calendar ${id}`, startDate: "2027-01-02", startTime: "12:00", ...data },
  });
  const calendar = chronologicalEvents([
    calendarRecord(3, { startTime: "18:00" }),
    calendarRecord(4, { dateMode: "soon" }),
    calendarRecord(2, { startTime: "10:00", status: "finished" }),
    calendarRecord(1, { startDate: "2026-12-31" }),
    calendarRecord(5, {}, false),
    calendarRecord(6, { startDate: "invalid" }),
  ]);
  assert.deepEqual(
    Array.from(calendar.scheduled, (row) => row.id),
    [3, 2, 1],
  );
  assert.deepEqual(
    Array.from(calendar.undated, (row) => row.id),
    [6, 4],
  );
  assert.deepEqual(
    Array.from(calendar.entries, (entry) => Array.from(entry.records, (row) => row.id)),
    [[6], [4], [3, 2], [1]],
    "Only events with the same known start date share a timeline row",
  );
  const priorities = chronologicalEvents([
    calendarRecord(1, { status: "finished", startDate: "2026-01-01" }),
    calendarRecord(2, { status: "upcoming", dateMode: "soon" }),
    calendarRecord(3, { status: "registration" }),
    calendarRecord(4, { status: "live", startDate: "2027-02-01" }),
  ]);
  assert.deepEqual(
    Array.from(priorities.groups).flatMap((group) => Array.from(group.records, (row) => row.id)),
    [2, 4, 3, 1],
    "Calendar includes all statuses newest first, with coming-soon events above dated events",
  );
  assert.deepEqual(
    Array.from(priorities.groups, (group) => group.year),
    [null, "2027", "2026"],
    "Calendar groups events by year rather than status or month",
  );
  const localNews = previewNews(localWorkspace.savedRecords);
  assert.equal(localNews.length, 1, "Unpublished local stories stay hidden");
  assert.equal(localNews[0].titleUk, "Local news");
  assert.equal(localNews[0].excerptUk, "", "Preview does not derive a summary from the body");
  assert.equal(localNews[0].imageUrl, "/assets/test.png");
  assert.equal(localNews[0].slug, "local-news--103");
  const { SiteDataProvider, useSiteData } = load("app/site-data.tsx");
  const { usePageCopy, useContent } = load("app/lib/cms/use-content.ts");
  const malformedCopy = loader(
    React,
    {},
    {
      "../../site-data": {
        useSiteData: () => ({
          records: [
            {
              kind: "page-test-en",
              data: {
                "missing.nested.title": "Invalid",
                "title.child": "Invalid",
                "section.title": "Updated",
                "__proto__.polluted": "Invalid",
                "constructor.prototype.polluted": "Invalid",
              },
            },
          ],
        }),
      },
    },
  )("app/lib/cms/use-content.ts");
  const fallback = { title: "Heading", section: { title: "Original" } };
  const safeCopy = malformedCopy.usePageCopy("test", fallback, "en");
  assert.equal(safeCopy.title, "Heading");
  assert.equal(safeCopy.section.title, "Updated");
  assert.equal(fallback.section.title, "Original");
  assert.equal(Object.prototype.polluted, undefined);
  const { SiteHeader, SiteFooter } = load("app/site-chrome.tsx");
  const socialLinks = load("app/lib/cms/social-defaults.ts").socialDefaults;
  const hiddenSocialFooter = renderToString(
    React.createElement(
      SiteDataProvider,
      {
        initialData: {
          ...initialData,
          records: socialLinks.map((row) => ({ ...row, visible: false })),
        },
      },
      React.createElement(SiteFooter),
    ),
  );
  assert.ok(!hiddenSocialFooter.includes('aria-label="Discord"'));
  const NewsClient = load("app/news/news-client.tsx").default;
  for (const count of [0, 10, 11, 45]) {
    const forum = renderToString(
      React.createElement(
        SiteDataProvider,
        {
          initialData: {
            ...initialData,
            news: Array.from({ length: count }, (_, index) => ({
              ...initialData.news[0],
              id: index + 1,
              slug: `page-story-${index + 1}`,
            })),
          },
        },
        React.createElement(NewsClient),
      ),
    );
    assert.equal((forum.match(/class="forum-news-card"/g) || []).length, Math.min(10, count));
    assert.equal(forum.includes('class="news-pagination"'), count > 10);
    assert.ok(
      !forum.includes('href="/news/page-story-11"'),
      "Later stories belong on the next page",
    );
    if (count > 10) assert.ok(forum.replace(/<!--.*?-->/g, "").includes("1–10 / " + count));
  }
  function Probe() {
    const copy = usePageCopy("home", { title: "Fallback heading" }, "en");
    const data = useSiteData();
    assert.equal(useContent(), data.records, "Consumers share one content snapshot");
    return React.createElement(
      "div",
      null,
      copy.title,
      " / ",
      data.news[0].titleEn,
      " / ",
      data.session.authenticated ? "ACCOUNT" : "Sign in",
    );
  }
  const html = renderToString(
    React.createElement(
      SiteDataProvider,
      { initialData },
      React.createElement(
        React.Fragment,
        null,
        React.createElement(Probe),
        React.createElement(SiteHeader),
        React.createElement(NewsClient),
      ),
    ),
  );
  assert.ok(html.includes("Published heading"));
  assert.ok(html.includes("Published story"));
  assert.ok(html.includes("ACCOUNT"));
  assert.ok(!html.includes("Fallback heading"));
  assert.ok(!html.includes("Sign in"));
  assert.ok(
    html.includes('href="/admin/members"'),
    "Admin entry links directly to the authorised landing page",
  );
  assert.ok(!html.includes('href="/admin"'), "Admin entry avoids the extra redirect");

  const headerScrollCalls = [];
  const navigationHeader = loader(
    {
      ...React,
      useState: (initial) => [initial, () => {}],
      useRef: (initial) => ({ current: initial }),
      useId: () => "navigation-test",
      useEffect: () => {},
      useSyncExternalStore: (_subscribe, _snapshot, serverSnapshot) => serverSnapshot(),
    },
    {
      window: {
        scrollTo: (options) => headerScrollCalls.push(options),
        location: { pathname: "/about" },
      },
    },
    {
      "./site-data": { useSiteData: () => initialData },
      "./lib/cms/use-content": { useContent: () => initialData.records },
    },
  )("app/site-chrome.tsx");
  function findHeaderNode(node, predicate) {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node))
      return node.map((child) => findHeaderNode(child, predicate)).find(Boolean);
    if (predicate(node)) return node;
    return findHeaderNode(node.props?.children, predicate);
  }
  const navigationTree = navigationHeader.SiteHeader();
  const newsLink = findHeaderNode(navigationTree, (node) => node.props?.href === "/news");
  newsLink.props.onNavigate();
  assert.equal(
    headerScrollCalls.length,
    0,
    "Keep the outgoing page still until navigation commits",
  );
  const adminLink = findHeaderNode(navigationTree, (node) => node.props?.href === "/admin/members");
  assert.equal(adminLink.props.prefetch, true, "Prefetch admin code, styles and authorised route");
  assert.ok(!html.includes('href="/login"'));
  assert.ok(html.includes('href="/admin/members"'));
  assert.ok(html.includes('href="/news/published-story"'));
  const Home = load("app/page.tsx").default;
  const homeNavigation = loader(
    {
      ...React,
      useState: (value) => [value, () => {}],
      useRef: (value) => ({ current: value }),
      useEffect() {},
      useLayoutEffect() {},
    },
    {},
    {
      "./site-data": { useSiteData: () => initialData },
      "./lib/cms/use-content": {
        useContent: () => initialData.records,
        usePageCopy: (_page, fallback) => fallback,
      },
    },
  )("app/page.tsx").default();
  const homeCard = findHeaderNode(homeNavigation, (node) => node.type?.name === "NewsCard");
  const homeNewsLink = homeCard.type(homeCard.props);
  assert.equal(homeNewsLink.props.href, "/news");
  assert.equal(homeNewsLink.props.scroll, false);
  assert.equal(
    homeNewsLink.props.onNavigate,
    undefined,
    "Keep the outgoing homepage at its current scroll position",
  );
  const homeNewsHtml = renderToString(
    React.createElement(
      SiteDataProvider,
      {
        initialData: {
          ...initialData,
          news: Array.from({ length: 3 }, (_, index) => ({
            ...initialData.news[0],
            id: index + 1,
            slug: `home-story-${index + 1}`,
          })),
        },
      },
      React.createElement(Home),
    ),
  );
  const homeNewsLinks = [
    ...homeNewsHtml.matchAll(/<a class="forum-news-card compact-news-card[^\"]*"[^>]*>/g),
  ];
  assert.equal(homeNewsLinks.length, 3);
  for (const [link] of homeNewsLinks) {
    assert.ok(link.includes('href="/news"'));
    assert.ok(!link.includes("inert"));
    assert.ok(!link.includes("aria-hidden"));
  }
  assert.ok(!homeNewsHtml.includes("news-forum-action"));
  assert.equal((homeNewsHtml.match(/class="forum-news-image"/g) || []).length, 3);
  assert.equal((homeNewsHtml.match(/class="forum-news-body"/g) || []).length, 3);
  assert.ok(
    !homeNewsHtml.includes('class="news-game-tag"'),
    "Homepage cards keep their category tags hidden",
  );
  const NewsArticle = load("app/news/[slug]/news-article-client.tsx").default;
  for (const [authenticated, canAccessAdmin, visible] of [
    [false, false, false],
    [true, false, false],
    [false, true, false],
    [true, true, true],
  ]) {
    const post = initialData.news[0];
    const article = renderToString(
      React.createElement(
        SiteDataProvider,
        {
          initialData: {
            ...initialData,
            session: { ...initialData.session, authenticated, canAccessAdmin },
          },
        },
        React.createElement(NewsArticle, { slug: post.slug }),
      ),
    );
    assert.equal(
      article.includes(`href="/admin/news/${post.id}/edit"`),
      visible,
      "Article edit link follows authenticated admin access",
    );
    if (visible)
      assert.ok(article.indexOf('class="article-edit"') > article.indexOf("article-facts"));
  }
  const newsLocalization = load("app/lib/cms/news-localization.ts");
  for (const excerpt of [
    "",
    "**Formatted summary** and *italic*\n\n- First\n- [Second](/news/second)",
  ]) {
    const post = { ...initialData.news[0], excerptUk: excerpt, excerptEn: excerpt };
    assert.equal(newsLocalization.newsText(post, "uk").excerpt, excerpt);
    assert.equal(newsLocalization.newsText(post, "en").excerpt, excerpt);
    const preview = previewNews([
      { id: -1, kind: "news", visible: true, updatedAt: "", data: post },
    ]);
    assert.equal(preview[0].excerptUk, excerpt);
    assert.equal(preview[0].excerptEn, excerpt);
    for (const Component of [Home, NewsClient, NewsArticle]) {
      const rendered = renderToString(
        React.createElement(
          SiteDataProvider,
          { initialData: { ...initialData, news: [post] } },
          React.createElement(Component, { slug: post.slug }),
        ),
      );
      assert.equal(
        rendered.includes('news-excerpt"'),
        Boolean(excerpt),
        "Empty summaries leave no block",
      );
      if (excerpt) {
        assert.ok(rendered.includes("<strong>Formatted summary</strong>"));
        assert.ok(rendered.includes("<em>italic</em>"));
        assert.ok(rendered.includes("<ul>"));
        assert.equal(
          rendered.includes('href="/news/second"'),
          Component === NewsArticle,
          "Cards avoid nested links",
        );
      } else if (Component !== NewsArticle) {
        assert.ok(!rendered.includes(post.bodyUk), "Cards do not use article text as the summary");
      }
    }
  }
  const renderEvents = (count, statuses = []) =>
    renderToString(
      React.createElement(
        SiteDataProvider,
        {
          initialData: {
            ...initialData,
            records: Array.from({ length: count }, (_, index) => ({
              id: index + 1,
              kind: "events",
              visible: true,
              sortOrder: index,
              updatedAt: "",
              data: {
                name: `Tournament ${index + 1}`,
                status: statuses[index] || "upcoming",
                descriptionUk: "Full event description",
                prize: "1000",
                currency: "EUR",
                bannerUrl: "/assets/test.png",
                startDate: "2027-01-01",
                startTime: "11:00",
                endDate: "2027-01-02",
                endTime: "11:00",
              },
            })),
          },
        },
        React.createElement(Home),
      ),
    );
  for (const count of [0, 1, 2, 3]) {
    const home = renderEvents(count);
    assert.ok(!home.includes("01 / "), "Section headings have no decorative numbering");
    assert.ok(!home.includes('id="about"'), "Organization information belongs on the About page");
    assert.ok(
      home.indexOf('id="team"') > home.indexOf('id="pantheon"'),
      "The team remains at the bottom of the homepage",
    );
    assert.equal(
      (home.match(/class="content-event-card content-event-card-compact"/g) || []).length,
      Math.min(2, count),
    );
    assert.equal(
      (home.match(/class="content-empty event-placeholder(?: event-placeholder-wide)?"/g) || [])
        .length,
      count < 2 ? 1 : 0,
    );
    if (count === 0) {
      assert.ok(home.includes('class="content-empty event-placeholder event-placeholder-wide"'));
      assert.ok(home.includes("No events yet"));
    }
    if (count === 1) assert.ok(home.includes("We’re working on new events"));
    if (count) {
      assert.ok(home.includes("1000 EUR"));
      assert.ok(!home.includes("Kyiv time"));
      assert.ok(!home.includes("02 January 2027"), "Cards show the start date only");
      assert.ok(home.includes('class="event-banner-frame"'));
      assert.ok(home.includes('class="primary-btn event-details-link"'));
      assert.ok(
        home.includes(`href="/events/${count}"`),
        "The event button opens a dedicated page",
      );
      assert.ok(
        !home.includes("Full event description"),
        "The description belongs on the event page",
      );
    }
  }

  const latestEvents = renderEvents(4, ["live", "registration", "finished", "upcoming"]);
  assert.ok(latestEvents.includes('href="/events/4"'));
  assert.ok(latestEvents.includes('href="/events/3"'), "All includes completed events");
  assert.ok(!latestEvents.includes('href="/events/2"'), "All shows only the two newest events");
  assert.ok(!latestEvents.includes('href="/events/1"'));
  assert.ok(latestEvents.indexOf('href="/events/4"') < latestEvents.indexOf('href="/events/3"'));
  assert.match(latestEvents, /<button class="active">All/);

  const { EventCard } = load("app/lib/cms/content-views.tsx");
  const cardData = {
    name: "Test event",
    eventType: "pubstomp",
    status: "registration",
    startDate: "2027-01-01",
    startTime: "11:00",
    bannerUrl: "/assets/test.png",
  };
  function findEventDetailsLink(node) {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) return node.map(findEventDetailsLink).find(Boolean);
    if (node.props?.className === "primary-btn event-details-link") return node;
    return findEventDetailsLink(node.props?.children);
  }
  for (const compact of [false, true]) {
    const link = findEventDetailsLink(EventCard({ id: 1, data: cardData, lang: "en", compact }));
    assert.ok(link, "Both card layouts provide an event details link");
    assert.equal(link.props.href, "/events/1");
    assert.equal(link.props.scroll, false, "Next.js must not scroll to a footer sibling");
    assert.equal(link.props.prefetch, true, "Prepare the event route before navigation");
    assert.equal(
      link.props.onNavigate,
      undefined,
      "Do not flash the outgoing page's top before the event opens",
    );
  }
  const taggedCard = renderToString(
    React.createElement(EventCard, { id: 1, data: cardData, lang: "en", compact: true }),
  );
  assert.ok(taggedCard.includes("Pubstomp"), "The card tag uses the event type from the editor");
  assert.ok(taggedCard.includes("left to register"), "Registration countdown follows the date");
  const untaggedCard = renderToString(
    React.createElement(EventCard, {
      id: 1,
      data: { ...cardData, showTypeTag: false },
      lang: "en",
      compact: true,
    }),
  );
  assert.ok(untaggedCard.includes("Pubstomp"), "The type tag is always visible");
  const undatedCard = renderToString(
    React.createElement(EventCard, {
      id: 1,
      data: { ...cardData, dateMode: "soon" },
      lang: "en",
      compact: true,
    }),
  );
  assert.ok(undatedCard.includes("Coming soon"));
  assert.ok(
    !undatedCard.includes("left to register"),
    "Undated events have no fabricated deadline",
  );

  const detailRecord = {
    ...localEvent,
    id: 8,
    data: {
      ...localEvent.data,
      eventType: "tournament",
      bannerUrl: "/assets/test.png",
      descriptionUk: "Event description <script>unsafe()</script>",
      roadmapUk: "Реєстрація | 20 листопада\nФінал | 21 листопада",
      regulationsUk: "**Чесна гра**\n\nПовний регламент турніру.",
    },
  };
  const { EventDetailContent, default: EventDetailClient } = load(
    "app/events/event-detail-client.tsx",
  );
  const { readEventWinners, pantheonRecords, eventWinnerData, latestTournamentWinners } = load(
    "app/lib/cms/event-winners.ts",
  );
  const winnersData = {
    name: "Champion team",
    tournamentUk: "Test cup",
    titleUk: "Champions",
    rosterJson: "[]",
    imageUrl: "/assets/test.png",
    groupPhotoUrl: "/assets/group.png",
  };
  const photoLessPlayers = Array.from({ length: 5 }, (_, index) => ({
    id: `player-${index + 1}`,
    firstName: "First",
    nickname: "Player",
    lastName: "Last",
    imageUrl: "",
  }));
  const winnersWithoutPhotos = renderToString(
    React.createElement(load("app/lib/cms/content-views.tsx").PantheonCard, {
      id: 1,
      lang: "en",
      data: { ...winnersData, rosterJson: JSON.stringify(photoLessPlayers) },
    }),
  );
  assert.equal((winnersWithoutPhotos.match(/class="person-photo-placeholder"/g) || []).length, 5);
  assert.ok(winnersWithoutPhotos.includes("/pantheon/1/player-1?from=pantheon"));
  const homeWinnerLinks = renderToString(
    React.createElement(load("app/lib/cms/content-views.tsx").PantheonCard, {
      id: 8,
      lang: "en",
      memberOrigin: "home",
      data: { ...winnersData, eventId: 8, rosterJson: JSON.stringify(photoLessPlayers) },
    }),
  );
  assert.ok(homeWinnerLinks.includes("/pantheon/event-8/player-1?from=home"));
  const profileRoute = loader(
    React,
    {},
    {
      "../../../lib/cms/published-record": {
        publishedRecord: async () => ({
          ...detailRecord,
          id: 8,
          data: {
            ...detailRecord.data,
            winnersJson: JSON.stringify({
              visible: true,
              data: { ...winnersData, rosterJson: JSON.stringify(photoLessPlayers) },
            }),
          },
        }),
      },
    },
  )("app/pantheon/[id]/[memberId]/page.tsx").default;
  for (const [from, expected] of [
    ["home", "/"],
    ["pantheon", "/pantheon"],
    ["event", "/events/8"],
    [undefined, "/events/8"],
    ["https://evil.example", "/events/8"],
  ]) {
    const profile = await profileRoute({
      params: Promise.resolve({ id: "event-8", memberId: "player-1" }),
      searchParams: Promise.resolve({ from }),
    });
    assert.equal(
      profile.props.back,
      expected,
      "Biography return links follow the originating page, using only known destinations",
    );
  }
  const MemberPageClient = loader(
    React,
    {},
    { "../site-chrome": { SiteFooter: () => null } },
  )("app/team/member-page-client.tsx").default;
  for (const [back, label] of [
    ["/", "Back to home"],
    ["/pantheon", "Back to the pantheon"],
    ["/events/8", "Back to event"],
  ]) {
    const markup = renderToString(
      React.createElement(MemberPageClient, { member: photoLessPlayers[0], back }),
    );
    assert.ok(markup.includes(label));
    assert.ok(markup.includes(`href="${back}"`));
  }
  for (const imageUrl of ["", "   "]) {
    const withoutLogo = renderToString(
      React.createElement(load("app/lib/cms/content-views.tsx").PantheonCard, {
        id: 1,
        lang: "uk",
        data: { ...winnersData, imageUrl, rosterJson: JSON.stringify(photoLessPlayers) },
      }),
    );
    assert.ok(withoutLogo.includes('class="pantheon-team-logo pantheon-team-logo-placeholder"'));
    assert.ok(withoutLogo.includes('aria-label="Dota 2"'));
    assert.equal((withoutLogo.match(/class="person-photo-placeholder"/g) || []).length, 5);
  }
  assert.ok(winnersWithoutPhotos.includes('src="/assets/test.png"'));
  assert.ok(!winnersWithoutPhotos.includes("pantheon-team-logo-placeholder"));
  const withWinners = {
    ...detailRecord,
    visible: true,
    data: {
      ...detailRecord.data,
      eventType: "tournament",
      winnersJson: JSON.stringify({ visible: true, data: winnersData, legacyId: 73 }),
    },
  };
  assert.equal(readEventWinners("{broken"), null);
  assert.equal(eventWinnerData(withWinners).name, "Champion team");
  assert.equal(
    eventWinnerData({ ...withWinners, data: { ...withWinners.data, name: "Renamed Cup" } })
      .tournamentUk,
    "Renamed Cup",
    "Winners always use the current tournament name",
  );
  assert.equal(
    eventWinnerData({ ...withWinners, data: { ...withWinners.data, eventType: "pubstomp" } }),
    null,
  );
  const winnerCards = pantheonRecords([
    withWinners,
    { ...detailRecord, id: 73, kind: "pantheon", visible: true, data: winnersData },
  ]);
  assert.equal(winnerCards.length, 1, "Imported winners appear once on the homepage");
  assert.equal(winnerCards[0].data.eventId, withWinners.id);
  const completedWinner = (id, date, team) => ({
    ...withWinners,
    id,
    data: {
      ...withWinners.data,
      status: "finished",
      stageFinalDate: date,
      stageFinalTime: "18:00",
      winnersJson: JSON.stringify({ visible: true, data: { ...winnersData, name: team } }),
    },
  });
  const olderWinner = completedWinner(900, "2026-10-01", "Previous champions");
  const newerWinner = completedWinner(100, "2026-11-01", "Latest champions");
  olderWinner.updatedAt = "2026-12-01T12:00:00Z";
  for (const records of [
    [olderWinner, newerWinner],
    [newerWinner, olderWinner],
  ])
    assert.equal(latestTournamentWinners(records).data.name, "Latest champions");
  const unpublishedWinner = { ...newerWinner, visible: false };
  const liveWinner = { ...newerWinner, data: { ...newerWinner.data, status: "live" } };
  const unannouncedWinner = {
    ...newerWinner,
    data: { ...newerWinner.data, winnersJson: "" },
  };
  for (const candidate of [unpublishedWinner, liveWinner, unannouncedWinner]) {
    assert.equal(latestTournamentWinners([candidate]), undefined);
    assert.equal(latestTournamentWinners([olderWinner, candidate]).id, olderWinner.id);
  }
  const renderHomePantheon = (records) => {
    const home = renderToString(
      React.createElement(
        SiteDataProvider,
        { initialData: { ...initialData, records } },
        React.createElement(Home),
      ),
    );
    return home.slice(home.indexOf('id="pantheon"'), home.indexOf('id="team"'));
  };
  assert.ok(renderHomePantheon([olderWinner]).includes("Previous champions"));
  const latestHomePantheon = renderHomePantheon([olderWinner, newerWinner]);
  assert.ok(latestHomePantheon.includes("Latest champions"));
  assert.ok(!latestHomePantheon.includes("Previous champions"));
  assert.equal(
    (latestHomePantheon.match(/class="content-pantheon-card"/g) || []).length,
    1,
    "New champions replace the previous team on the homepage",
  );
  const winnersHtml = renderToString(
    React.createElement(EventDetailContent, { record: withWinners, lang: "en" }),
  );
  assert.ok(
    winnersHtml.indexOf('class="event-winners"') < winnersHtml.indexOf('class="event-roadmap"'),
  );
  assert.ok(winnersHtml.includes("Champion team"));
  assert.ok(winnersHtml.includes('class="pantheon-title">Tournament Champions</strong>'));
  assert.ok(winnersHtml.includes("/assets/group.png"));
  const hiddenWinners = {
    ...withWinners,
    data: {
      ...withWinners.data,
      winnersJson: JSON.stringify({ visible: false, data: winnersData, legacyId: 73 }),
    },
  };
  assert.equal(pantheonRecords([hiddenWinners]).length, 0);
  const PantheonPage = load("app/pantheon/page.tsx").default;
  const renderPantheon = (records) =>
    renderToString(
      React.createElement(
        SiteDataProvider,
        { initialData: { ...initialData, records } },
        React.createElement(PantheonPage),
      ),
    );
  assert.equal(
    (renderPantheon([olderWinner, newerWinner]).match(/class="content-pantheon-card"/g) || [])
      .length,
    2,
    "The full Pantheon page retains previous champions",
  );
  const pantheonHtml = renderPantheon([
    withWinners,
    { ...detailRecord, id: 73, kind: "pantheon", visible: true, data: winnersData },
  ]);
  assert.equal(
    (pantheonHtml.match(/class="content-pantheon-card"/g) || []).length,
    1,
    "The Pantheon page displays tournament winners once, including imported entries",
  );
  assert.ok(pantheonHtml.includes("Champion team"));
  assert.ok(pantheonHtml.includes("/assets/group.png"));
  assert.ok(!pantheonHtml.includes("history-timeline-empty"));
  for (const records of [[], [hiddenWinners], [{ ...withWinners, visible: false }]]) {
    const emptyPantheon = renderPantheon(records);
    assert.ok(emptyPantheon.includes("history-timeline-empty"));
    assert.ok(!emptyPantheon.includes('class="content-pantheon-card"'));
  }
  assert.ok(
    !renderToString(
      React.createElement(EventDetailContent, { record: hiddenWinners, lang: "en" }),
    ).includes('class="event-winners"'),
  );
  const { canManageSection } = load("app/lib/access.ts");
  for (const role of ["guest", "user", "editor", "admin", "owner"]) {
    const allowed = role !== "guest" && canManageSection(role, "events");
    const eventWithSession = renderToString(
      React.createElement(
        SiteDataProvider,
        {
          initialData: {
            ...initialData,
            session: {
              authenticated: role !== "guest",
              canAccessAdmin: allowed,
              canManageEvents: allowed,
            },
          },
        },
        React.createElement(EventDetailClient, {
          id: detailRecord.id,
          initialRecord: detailRecord,
        }),
      ),
    );
    assert.equal(
      eventWithSession.includes('href="/admin/events/8/edit?from=event"'),
      allowed,
      `Event edit link for ${role}`,
    );
  }
  const restrictedAdminEvent = renderToString(
    React.createElement(
      SiteDataProvider,
      {
        initialData: {
          ...initialData,
          session: { authenticated: true, canAccessAdmin: true, canManageEvents: false },
        },
      },
      React.createElement(EventDetailClient, { id: detailRecord.id, initialRecord: detailRecord }),
    ),
  );
  assert.ok(
    !restrictedAdminEvent.includes('class="primary-btn event-edit-link"'),
    "Admin console access alone does not grant event editing",
  );
  const adminEntryEnvironment = { NODE_ENV: "development", ADMIN_PREVIEW: "true" };
  let entryRole = "admin";
  const loginReturnPaths = [];
  const adminEntryPage = loader(
    React,
    { process: { env: adminEntryEnvironment } },
    {
      "../admin-client": () => null,
      "../advertising-client": () => null,
      "../../lib/auth": {
        requireUser: async (returnTo) => {
          loginReturnPaths.push(returnTo);
          return { email: "admin@example.com", role: entryRole };
        },
      },
      "next/navigation": {
        notFound: () => {
          throw Error("not found");
        },
        redirect: (path) => {
          throw Error(`redirect:${path}`);
        },
      },
    },
  )("app/admin/[...segments]/page.tsx").default;
  for (const [segments, from, expected] of [
    [["events", "8", "edit"], "event", true],
    [["events", "-106", "edit"], "event", true],
    [["events", "8", "edit"], undefined, false],
    [["events", "8", "edit"], "https://foreign.test", false],
    [["events", "8", "edit"], ["event", "other"], false],
    [["events", "new"], "event", false],
    [["news", "8", "edit"], "event", false],
  ]) {
    const entry = await adminEntryPage({
      params: Promise.resolve({ segments }),
      searchParams: Promise.resolve({ from }),
    });
    assert.equal(entry.props.returnToEvent, expected);
  }
  adminEntryEnvironment.NODE_ENV = "production";
  const productionEntry = await adminEntryPage({
    params: Promise.resolve({ segments: ["events", "8", "edit"] }),
    searchParams: Promise.resolve({ from: "event" }),
  });
  assert.equal(productionEntry.props.returnToEvent, true);
  assert.equal(productionEntry.props.preview, undefined);
  assert.equal(loginReturnPaths.at(-1), "/admin/events/8/edit?from=event");
  entryRole = "user";
  await assert.rejects(
    () =>
      adminEntryPage({
        params: Promise.resolve({ segments: ["events", "8", "edit"] }),
        searchParams: Promise.resolve({ from: "event" }),
      }),
    /redirect:\/profile/,
  );
  const previewDetail = renderToString(
    React.createElement(
      SiteDataProvider,
      { initialData: { ...initialData, records: [detailRecord] } },
      React.createElement(EventDetailClient, { id: detailRecord.id, localPreview: true }),
    ),
  );
  assert.ok(
    previewDetail.includes("event-detail-heading"),
    "Preview navigation uses the already loaded event immediately",
  );
  assert.ok(
    !previewDetail.includes("event-detail-unavailable"),
    "Do not flash a loading or unavailable page between the card and the event",
  );
  const unverifiedDetail = renderToString(
    React.createElement(
      SiteDataProvider,
      { initialData: { ...initialData, records: [detailRecord] } },
      React.createElement(EventDetailClient, { id: detailRecord.id }),
    ),
  );
  assert.ok(
    unverifiedDetail.includes("event-detail-unavailable"),
    "Production still requires a server-verified event record",
  );
  const detail = renderToString(
    React.createElement(EventDetailContent, { record: detailRecord, lang: "uk" }),
  );
  assert.ok(detail.includes("Реєстрація"));
  assert.ok(detail.includes("20 листопада"));
  assert.ok(detail.includes('src="/assets/test.png"'));
  assert.ok(detail.includes("event-tab-participants"));
  const eventPartnerRecords = [
    { id: 101, kind: "sponsors", visible: true, sortOrder: 2, data: { name: "Shared partner B" } },
    {
      id: 102,
      kind: "sponsors",
      visible: true,
      sortOrder: 1,
      data: { name: "Shared partner A", partnerPage: true },
    },
    {
      id: 103,
      kind: "sponsors",
      visible: false,
      sortOrder: 0,
      data: { name: "Unpublished partner" },
    },
    {
      id: 104,
      kind: "sponsors",
      visible: true,
      sortOrder: 0,
      data: { name: "Hidden page partner", partnerPage: false },
    },
  ];
  const eventPartnersMarkup = renderToString(
    React.createElement(EventDetailContent, {
      record: detailRecord,
      lang: "en",
      partners: eventPartnerRecords,
      initialTab: "partners",
    }),
  );
  assert.ok(eventPartnersMarkup.includes("Shared partner A"));
  assert.ok(eventPartnersMarkup.includes("Shared partner B"));
  assert.ok(!eventPartnersMarkup.includes("Unpublished partner"));
  assert.ok(!eventPartnersMarkup.includes("Hidden page partner"));
  assert.ok(
    eventPartnersMarkup.indexOf("Shared partner A") <
      eventPartnersMarkup.indexOf("Shared partner B"),
  );
  assert.ok(detail.includes("event-tab-bracket"));
  assert.ok(detail.includes("event-tab-regulations"));
  const regulationsTab = renderToString(
    React.createElement(EventDetailContent, {
      record: detailRecord,
      lang: "uk",
      initialTab: "regulations",
    }),
  );
  assert.ok(regulationsTab.includes('id="event-panel-regulations"'));
  assert.ok(regulationsTab.includes("Повний регламент турніру."));
  assert.ok(!detail.includes("event-tab-conditions"));
  assert.ok(detail.includes('class="event-participation-block"'));
  assert.ok(
    detail.indexOf('class="event-participation-block"') >
      detail.indexOf('class="event-about-grid"'),
  );
  assert.ok(detail.includes("Players aged 14") || detail.includes("гравців віком від 14 років"));
  const rulePage = renderToString(
    React.createElement(EventDetailContent, { record: detailRecord, lang: "uk", rulesOnly: true }),
  );
  assert.ok(rulePage.includes("Повний регламент турніру."));
  assert.ok(!detail.includes("<script>"), "Event text must not execute HTML");
  const regularEvent = renderToString(
    React.createElement(EventDetailContent, {
      record: { ...detailRecord, data: { ...detailRecord.data, eventType: "pubstomp" } },
      lang: "uk",
    }),
  );
  assert.ok(
    !regularEvent.includes('id="event-regulations"'),
    "Regular events have no tournament rules section",
  );
  assert.ok(!regularEvent.includes("event-tab-bracket"), "Pubstomps have no tournament bracket");
  const { eventRoadmap, eventGameLogo, eventConditions } = load("app/events/event-detail-model.ts");
  const { currentEventStage, withStageSchedule, allEventStages } = load(
    "app/lib/events/event-stages.ts",
  );
  for (const eventType of ["tournament", "pubstomp"]) {
    for (const stage of allEventStages) {
      const pending = {
        eventType,
        dateMode: "soon",
        currentStage: stage.key,
        stageAnnouncementDate: "2027-01-01",
      };
      assert.equal(currentEventStage(pending), "announcement");
      assert.equal(withStageSchedule(pending).currentStage, "announcement");
      const pendingRoadmap = eventRoadmap(pending, "en");
      assert.equal(pendingRoadmap[0].current, true);
      assert.equal(pendingRoadmap.filter((step) => step.current).length, 1);
    }
  }
  const pubstompRoadmap = eventRoadmap(
    {
      eventType: "pubstomp",
      currentStage: "grand-final",
      stageMainDate: "2027-01-20",
      stageMainTime: "18:00",
    },
    "uk",
  );
  assert.equal(pubstompRoadmap.length, 4);
  assert.equal(pubstompRoadmap.at(-1).label, "Головна подія");
  assert.equal(pubstompRoadmap.at(-1).current, true);
  assert.ok(pubstompRoadmap.at(-1).caption.includes("18:00"));
  assert.ok(!pubstompRoadmap.some((stage) => /Плей-офф|Гранд фінал/.test(stage.label)));
  for (const lang of ["uk", "en"]) {
    const pubstomp = renderToString(
      React.createElement(EventDetailContent, {
        record: {
          ...detailRecord,
          data: {
            ...detailRecord.data,
            eventType: "pubstomp",
            location: "Lviv, Victoria Gardens Multiplex",
            tournamentName: "The International 2027",
          },
        },
        lang,
      }),
    );
    assert.ok(pubstomp.includes("Lviv, Victoria Gardens Multiplex"));
    assert.ok(pubstomp.includes("The International 2027"));
    assert.ok(pubstomp.includes(`<dt>${lang === "uk" ? "Турнір" : "Tournament"}</dt>`));
    assert.ok(pubstomp.includes(lang === "uk" ? "Локація" : "Location"));
    assert.equal((pubstomp.match(/class="event-detail-banner"/g) || []).length, 1);
    assert.ok(
      /class="event-about-media"[\s\S]*class="event-detail-banner"[\s\S]*class="event-tournament-facts"[\s\S]*class="event-about-copy"/.test(
        pubstomp,
      ),
    );
    for (const text of [
      "Призовий фонд",
      "Prize pool",
      "Формат турніру",
      "Tournament format",
      "Формат сітки",
      "Bracket format",
      "event-participation-block",
      "event-registration-cta",
    ])
      assert.ok(!pubstomp.includes(text), `Pubstomps exclude ${text}`);
  }
  const { eventRegulations } = load("app/lib/events/event-regulations.ts");
  const rulesData = {
    ...detailRecord.data,
    name: "Amaterasu Community Cup",
    regulationsUk: "",
    regulationsEn: "",
    dateMode: "soon",
    discipline: "dota2",
    prize: "250",
    currency: "EUR",
    bracketFormat: "double",
  };
  for (const lang of ["uk", "en"]) {
    const rules = eventRegulations(rulesData, lang);
    assert.equal((rules.match(/^### /gm) || []).length, 12);
    assert.ok(rules.includes("Amaterasu Community Cup"));
    assert.ok(rules.includes("250 EUR"));
    assert.ok(rules.includes("Captains Mode"));
    assert.ok(rules.includes(lang === "uk" ? "Незабаром" : "Coming soon"));
    assert.ok(!/UESF|Федерація Кіберспорту України|100000|Саперне поле|Logitech/.test(rules));
    const csRules = eventRegulations({ ...rulesData, discipline: "cs2" }, lang);
    assert.ok(csRules.includes("Counter-Strike 2"));
    assert.ok(!csRules.includes("Captains Mode") && !csRules.includes("Ancient"));
    const defaultRulesPage = renderToString(
      React.createElement(EventDetailContent, {
        record: { ...detailRecord, data: rulesData },
        lang,
        initialTab: "regulations",
      }),
    );
    assert.equal((defaultRulesPage.match(/<h3>/g) || []).length, 12);
    assert.ok(!defaultRulesPage.includes("???"));
  }
  assert.equal(
    eventRegulations({ ...rulesData, regulationsUk: "Власний регламент події" }, "uk"),
    "Власний регламент події",
  );
  assert.equal(eventRegulations({ eventType: "pubstomp" }, "uk"), "");
  const participationCopy = eventConditions(
    { eventType: "tournament", conditionsUk: "Додаткові умови події" },
    "uk",
  );
  for (const fragment of [
    "від 14 років",
    "18 років",
    "згода батьків",
    "Росії та Білорусі",
    "проживають",
    "російськими компаніями",
    "російських команд",
    "Додаткові умови події",
  ])
    assert.ok(participationCopy.includes(fragment));
  assert.equal(
    eventConditions({ eventType: "pubstomp", conditionsUk: "Окремі умови" }, "uk"),
    "Окремі умови",
  );
  const { EventRegistrationDate } = load("app/events/event-countdown.tsx");
  const registrationDateCopy = renderToString(
    React.createElement(EventRegistrationDate, { data: {}, lang: "uk" }),
  );
  assert.ok(registrationDateCopy.includes("Реєстрація"));
  assert.ok(registrationDateCopy.includes("Незабаром"));
  assert.ok(!registrationDateCopy.includes("???"));
  const registrationRangeCopy = renderToString(
    React.createElement(EventRegistrationDate, {
      data: { stageRegistrationDate: "2026-11-21", stageRegistrationCloseDate: "2026-11-25" },
      lang: "uk",
    }),
  );
  assert.ok(registrationRangeCopy.includes("21 листопада - 25 листопада"));
  assert.equal(
    eventGameLogo({ eventType: "tournament", discipline: "dota2" }),
    "/assets/games/dota2.svg",
  );
  assert.equal(
    eventGameLogo({ eventType: "tournament", discipline: "cs2", gameLogoUrl: "/old.png" }),
    "/assets/games/cs2.svg",
  );
  assert.equal(
    eventGameLogo({ eventType: "pubstomp", discipline: "dota2" }),
    "/assets/games/dota2.svg",
  );
  const fallbackRoadmap = eventRoadmap(
    { startDate: "2027-01-01", endDate: "2027-01-02", status: "live" },
    "en",
  );
  assert.equal(fallbackRoadmap.length, 5);
  assert.equal(fallbackRoadmap[3].caption, "01 January, 2027");
  assert.equal(fallbackRoadmap[3].current, true);
  const stagedData = {
    ...detailRecord.data,
    status: "live",
    currentStage: "registration",
    stageAnnouncementDate: "2027-01-01",
    stageRegistrationDate: "2027-01-05",
    stageRegistrationCloseDate: "2027-01-10",
    stagePlayoffsDate: "",
    stageFinalDate: "2027-01-20",
  };
  const stagedRoadmap = eventRoadmap(stagedData, "en");
  assert.equal(stagedRoadmap.length, 5, "Configured stages replace legacy roadmap text");
  assert.equal(stagedRoadmap.filter((step) => step.current).length, 1);
  assert.equal(stagedRoadmap[1].current, true, "Manual selection overrides status");
  assert.equal(stagedRoadmap[1].caption, "05 January, 2027");
  assert.equal(stagedRoadmap[2].caption, "10 January, 2027");
  assert.equal(stagedRoadmap[3].caption, "Date to be announced", "Cleared dates stay empty");
  for (const [currentStage, completed] of [
    ["announcement", 0],
    ["registration-closed", 2],
    ["grand-final", 4],
  ]) {
    const progressMarkup = renderToString(
      React.createElement(EventDetailContent, {
        record: { ...detailRecord, data: { ...stagedData, currentStage } },
        lang: "en",
      }),
    );
    assert.equal((progressMarkup.match(/data-complete="true"/g) || []).length, completed);
    assert.ok(progressMarkup.includes(`--roadmap-progress:${completed / 4}`));
    assert.equal((progressMarkup.match(/aria-current="step"/g) || []).length, 1);
  }
  const timedRoadmap = eventRoadmap({ ...stagedData, stageRegistrationTime: "14:30" }, "en");
  assert.equal(timedRoadmap[1].caption, "05 January, 2027 · 14:30");
  assert.equal(
    timedRoadmap[2].caption,
    "10 January, 2027",
    "Optional times do not show midnight placeholders",
  );
  const timedRegistrationCopy = renderToString(
    React.createElement(EventRegistrationDate, {
      data: {
        stageRegistrationDate: "2027-01-05",
        stageRegistrationTime: "14:30",
        stageRegistrationCloseDate: "2027-01-10",
        stageRegistrationCloseTime: "18:00",
      },
      lang: "en",
    }),
  );
  assert.ok(timedRegistrationCopy.includes("5 January, 14:30 - 10 January, 18:00"));
  for (const lang of ["uk", "en"]) {
    const label = lang === "uk" ? "Незабаром" : "Coming soon";
    assert.ok(
      eventRoadmap({ ...stagedData, dateMode: "soon" }, lang).every(
        (step) => step.caption === label,
      ),
    );
    assert.ok(
      eventRoadmap(
        {
          dateMode: "soon",
          roadmapUk: "Анонс | 21 листопада",
          roadmapEn: "Announcement | 21 November",
        },
        lang,
      ).every((step) => step.caption === label),
    );
    const soonRegistration = renderToString(
      React.createElement(EventRegistrationDate, {
        data: { ...stagedData, dateMode: "soon" },
        lang,
      }),
    );
    assert.ok(soonRegistration.includes(label));
    assert.ok(!soonRegistration.includes("January") && !soonRegistration.includes("січня"));
  }
  const stagedMarkup = renderToString(
    React.createElement(EventDetailContent, {
      record: { ...detailRecord, data: stagedData },
      lang: "en",
    }),
  );
  assert.equal((stagedMarkup.match(/aria-current="step"/g) || []).length, 1);
  assert.ok(
    stagedMarkup.indexOf('class="event-about-media"') <
      stagedMarkup.indexOf('class="event-detail-banner"'),
  );
  assert.ok(
    stagedMarkup.indexOf('class="event-tournament-facts"') <
      stagedMarkup.indexOf('class="event-registration-cta"'),
  );
  assert.ok(!stagedMarkup.includes('class="event-registration-section"'));
  assert.ok(
    /class="event-about-media"[\s\S]*class="event-registration-date"[\s\S]*class="event-about-copy"[\s\S]*class="event-registration-cta"/.test(
      stagedMarkup,
    ),
  );
  const { recordIssues } = load("app/lib/cms/content-model.ts");
  assert.ok(
    recordIssues({ ...detailRecord, data: { ...stagedData, stageFinalDate: "2027-01-02" } }).some(
      (issue) => issue.includes("хронологічному"),
    ),
  );
  assert.ok(
    recordIssues({ ...detailRecord, data: { ...stagedData, stageFinalDate: "2027-02-30" } }).some(
      (issue) => issue.includes("Некоректна дата"),
    ),
  );
  assert.ok(
    recordIssues({
      ...detailRecord,
      data: { ...detailRecord.data, roadmapUk: Array(9).fill("Stage").join("\n") },
    }).every((issue) => issue !== "У roadmap може бути до 8 етапів."),
  );

  const eventEnvironment = { NODE_ENV: "production", ADMIN_PREVIEW: "true" };
  let publishedLookups = 0;
  const eventRoute = loader(
    React,
    { process: { env: eventEnvironment } },
    {
      "next/navigation": {
        notFound: () => {
          throw new Error("EVENT_NOT_FOUND");
        },
      },
      "../../lib/cms/published-record": {
        publishedRecord: async (kind, id) => {
          publishedLookups++;
          return kind === "events" && id === "8"
            ? { ...detailRecord, updatedAt: new Date("2026-11-14T00:00:00Z") }
            : null;
        },
      },
    },
  )("app/events/[id]/page.tsx").default;
  const publicDetail = await eventRoute({ params: Promise.resolve({ id: "8" }) });
  assert.equal(publicDetail.props.initialRecord.id, 8);
  assert.equal(
    publicDetail.props.localPreview,
    undefined,
    "Production never enables local preview",
  );
  await assert.rejects(
    () => eventRoute({ params: Promise.resolve({ id: "9" }) }),
    /EVENT_NOT_FOUND/,
  );
  await assert.rejects(
    () => eventRoute({ params: Promise.resolve({ id: "invalid" }) }),
    /EVENT_NOT_FOUND/,
  );
  eventEnvironment.NODE_ENV = "development";
  const beforeLocalLookup = publishedLookups;
  const localDetail = await eventRoute({ params: Promise.resolve({ id: "-101" }) });
  assert.equal(localDetail.props.localPreview, true);
  assert.equal(localDetail.props.id, -101);
  assert.equal(publishedLookups, beforeLocalLookup, "Local event pages work without a database");

  const PartnersPage = load("app/partners/page.tsx").default;
  const renderPartners = (partners) =>
    renderToString(
      React.createElement(
        SiteDataProvider,
        { initialData: { ...initialData, records: partners } },
        React.createElement(PartnersPage),
      ),
    );
  const emptyPartners = renderPartners([]);
  assert.equal((emptyPartners.match(/class="partner-placeholder"/g) || []).length, 1);
  assert.equal((emptyPartners.match(/class="partner-collab"/g) || []).length, 1);
  assert.ok(!emptyPartners.includes("01 /"));
  assert.ok(!emptyPartners.includes("02 /"));
  const partner = (id, name, overrides = {}) => ({
    id,
    kind: "sponsors",
    visible: true,
    sortOrder: id,
    updatedAt: "",
    data: {
      name,
      status: "official",
      imageUrl: "/assets/test.png",
      url: "https://example.com",
      descriptionUk: "About " + name,
      partnerPage: true,
    },
    ...overrides,
  });
  const populatedPartners = renderPartners([
    partner(1, "First partner"),
    partner(2, "Second partner"),
    partner(3, "Hidden partner", { visible: false }),
    partner(4, "Slider only", { data: { name: "Slider only", partnerPage: false } }),
  ]);
  assert.equal(
    (
      populatedPartners.match(
        /class="partner-slot-section partner-published-section(?: partner-published-section-reversed)?"/g,
      ) || []
    ).length,
    2,
  );
  assert.ok(!populatedPartners.includes('class="partner-placeholder"'));
  assert.ok(!populatedPartners.includes("Hidden partner"));
  assert.ok(!populatedPartners.includes("Slider only"));
  assert.equal((populatedPartners.match(/class="partner-collab"/g) || []).length, 1);
  assert.ok(
    populatedPartners.indexOf("Second partner") <
      populatedPartners.indexOf('class="partner-collab"'),
  );

  let copyHandler, copyCleanup;
  let selectionText = "Selected <text>\nOnly this paragraph";
  const clipboard = new Map();
  const copyLocation = {
    pathname: "/news/story",
    href: "https://example.com/news/story?tracking=1",
  };
  class CopyTarget {
    constructor(editable = false) {
      this.editable = editable;
    }
    closest() {
      return this.editable ? this : null;
    }
  }
  const copyModule = loader(
    {
      ...React,
      useEffect: (callback) => {
        copyCleanup = callback();
      },
    },
    {
      Element: CopyTarget,
      URL,
      window: { location: copyLocation, getSelection: () => ({ toString: () => selectionText }) },
      document: {
        activeElement: null,
        addEventListener: (name, handler) => {
          assert.equal(name, "copy");
          copyHandler = handler;
        },
        removeEventListener: (name, handler) => {
          assert.equal(name, "copy");
          assert.equal(handler, copyHandler);
        },
      },
    },
  )("app/copy-attribution.tsx");
  copyModule.CopyAttribution();
  let prevented = false;
  const copyEvent = {
    target: new CopyTarget(),
    defaultPrevented: false,
    clipboardData: { setData: (type, value) => clipboard.set(type, value) },
    preventDefault: () => {
      prevented = true;
    },
  };
  copyHandler(copyEvent);
  assert.equal(
    clipboard.get("text/plain"),
    `${selectionText}\n\nhttps://example.com/news/story\n© Amaterasu Esports. All rights reserved.`,
  );
  assert.ok(clipboard.get("text/html").includes("Selected &lt;text&gt;<br>Only this paragraph"));
  assert.ok(!clipboard.get("text/html").includes("tracking=1"));
  assert.equal(prevented, true);
  for (const context of ["editable", "admin", "empty", "handled"]) {
    clipboard.clear();
    prevented = false;
    selectionText = context === "empty" ? "" : "Selected text";
    copyLocation.pathname = context === "admin" ? "/admin/news" : "/news/story";
    copyHandler({
      ...copyEvent,
      target: new CopyTarget(context === "editable"),
      defaultPrevented: context === "handled",
    });
    assert.equal(clipboard.size, 0, `${context}: preserve the normal clipboard behavior`);
    assert.equal(prevented, false);
  }
  copyCleanup();
  const localizedCopy = load("app/lib/copy-attribution.ts").attributedCopy(
    "Виділений текст",
    "https://example.com/",
    "uk",
  );
  assert.equal(
    localizedCopy.text,
    "Виділений текст\n\nhttps://example.com/\n© Amaterasu Esports. Всі права захищені.",
  );

  // Navigation and failed revalidation must not clear the already visible snapshot.
  let state,
    effect,
    fetches = 0;
  const listeners = new Map();
  const pending = [];
  const mockReact = {
    createContext: () => ({ Provider: "provider" }),
    useContext: () => state,
    useState: (initial) => {
      state ??= initial;
      return [
        state,
        (update) => {
          state = update(state);
        },
      ];
    },
    useEffect: (callback) => {
      effect = callback;
    },
  };
  const isolated = loader(mockReact, {
    fetch: (_url, options) => {
      fetches++;
      return new Promise((resolve) => pending.push({ resolve, signal: options.signal }));
    },
    window: {
      addEventListener: (name, listener) => listeners.set(name, listener),
      removeEventListener: (name) => listeners.delete(name),
    },
  });
  const provider = isolated("app/site-data.tsx").SiteDataProvider;
  provider({ initialData, children: null });
  const cleanup = effect();
  assert.equal(fetches, 2, "One shared pair of requests, regardless of consumer count");
  assert.equal(state, initialData);
  pending[0].resolve({ ok: false });
  pending[1].resolve({ ok: false });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.news, initialData.news, "Failed refresh preserves published news");
  assert.equal(state.records, initialData.records, "Failed refresh preserves published content");
  assert.equal(state.newsUnavailable, true);
  assert.equal(state.contentUnavailable, true);
  const failedSnapshot = state;
  cleanup();
  assert.equal(listeners.size, 0);
  assert.ok(pending.every((request) => request.signal.aborted));
  provider({ initialData, children: null });
  const secondCleanup = effect();
  secondCleanup();
  pending[2].resolve({ ok: true, json: async () => ({ records: [] }) });
  pending[3].resolve({ ok: true, json: async () => ({ posts: [] }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state, failedSnapshot, "Late responses cannot erase content after navigation");
  provider({ initialData, children: null });
  const retryCleanup = effect();
  listeners.get("amaterasu-preview-content")();
  pending[6].resolve({ ok: true, json: async () => ({ records: initialData.records }) });
  pending[7].resolve({ ok: true, json: async () => ({ posts: initialData.news }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.newsUnavailable, false, "Successful retry clears the news failure");
  assert.equal(state.contentUnavailable, false, "Successful retry clears the content failure");
  pending[4].resolve({ ok: false });
  pending[5].resolve({ ok: false });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(
    state.newsUnavailable,
    false,
    "An older failed response cannot undo a successful retry",
  );
  assert.equal(state.contentUnavailable, false);
  retryCleanup();
  let previewEnabled = true;
  let previewRecords = localRecords;
  const previewProvider = loader(
    mockReact,
    {
      fetch: async (url) => ({
        ok: true,
        json: async () =>
          url === "/api/content"
            ? { records: [], preview: previewEnabled }
            : { posts: [], preview: previewEnabled },
      }),
      window: {
        addEventListener: (name, listener) => listeners.set(name, listener),
        removeEventListener: (name) => listeners.delete(name),
      },
    },
    {
      "./admin/draft-session": { readPreviewPublishedRecords: async () => previewRecords },
    },
  )("app/site-data.tsx").SiteDataProvider;
  previewProvider({ initialData, children: null });
  const previewCleanup = effect();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.news[0].titleUk, "Local news", "Shared preview loads saved local news");
  previewRecords = [];
  listeners.get("amaterasu-preview-content")();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.news.length, 0, "Deleting or hiding a local story refreshes the news feed");
  previewEnabled = false;
  previewRecords = localRecords;
  listeners.get("amaterasu-preview-content")();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.news.length, 0, "Production responses never expose browser-only news");
  previewCleanup();
  console.log(
    "PASS: published copy, news and account state in initial server HTML; shared snapshot, failed refresh retention and navigation cleanup.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
