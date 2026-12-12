/* eslint-disable @typescript-eslint/no-require-imports -- Exercise history and layout effects without a browser. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const listeners = new Map(),
  frames = new Map(),
  storage = new Map();
const hooks = [],
  effects = [],
  scrolls = [];
let cursor = 0,
  frameId = 0,
  entryId = 0,
  index = 0,
  pathname = "/",
  maxScroll = 8000;
const entries = [
  { url: "/", state: { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: { route: "/" } } },
];
const emit = (name, event = {}) =>
  [...(listeners.get(name) || [])].forEach((handler) => handler(event));
const location = {
  pathname: "/",
  search: "",
  hash: "",
  get href() {
    return "https://local.invalid" + this.pathname + this.search + this.hash;
  },
};
const history = {
  scrollRestoration: "auto",
  get state() {
    return entries[index].state;
  },
  replaceState(state, _title, url) {
    if (url) {
      assert.ok(!state?.__NA && !state?._N, "URL changes must notify Next.js navigation hooks");
      state = { ...state, __NA: entries[index].state.__NA };
    }
    entries[index].state = state;
    if (url) {
      const destination = new URL(url, location.href);
      entries[index].url = destination.pathname + destination.search + destination.hash;
      Object.assign(location, {
        pathname: destination.pathname,
        search: destination.search,
        hash: destination.hash,
      });
    }
  },
};
const window = {
  history,
  location,
  scrollY: 0,
  scrollX: 0,
  dispatchEvent(event) {
    emit(event.type, event);
    return true;
  },
  addEventListener(name, handler) {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(handler);
  },
  removeEventListener(name, handler) {
    listeners.get(name)?.delete(handler);
  },
  scrollTo(position) {
    scrolls.push({ pathname, ...position });
    window.scrollY = Math.min(position.top, maxScroll);
    window.scrollX = position.left;
  },
};
const react = {
  useRef(initial) {
    const i = cursor++;
    hooks[i] ??= { current: initial };
    return hooks[i];
  },
  useLayoutEffect(callback, dependencies) {
    const i = cursor++;
    const previous = hooks[i];
    if (!previous || dependencies.some((value, n) => value !== previous.dependencies[n])) {
      effects.push(() => {
        previous?.cleanup?.();
        hooks[i] = { dependencies, cleanup: callback() };
      });
    }
  },
};
const testModule = { exports: {} };
const historyModule = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("app/lib/navigation-history.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { module: historyModule, exports: historyModule.exports, URL },
);
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("app/navigation-scroll-reset.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  {
    exports: testModule.exports,
    module: testModule,
    require: (name) =>
      name === "react"
        ? react
        : name.endsWith("navigation-history")
          ? historyModule.exports
          : { usePathname: () => pathname },
    window,
    Event,
    crypto: { randomUUID: () => `entry-${++entryId}` },
    sessionStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
    },
    requestAnimationFrame: (callback) => {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  },
);
function render() {
  cursor = 0;
  testModule.exports.NavigationScrollReset();
  while (effects.length) effects.shift()();
}
function userScroll(top, left = 0) {
  window.scrollY = top;
  window.scrollX = left;
  emit("scroll");
}
function navigate(url) {
  const before = scrolls.length;
  emit("click");
  entries.splice(index + 1);
  entries.push({ url, state: { __NA: true } });
  index++;
  Object.assign(location, {
    pathname: new URL(url, "https://local.invalid").pathname,
    search: new URL(url, "https://local.invalid").search,
    hash: new URL(url, "https://local.invalid").hash,
  });
  assert.equal(scrolls.length, before, "Do not scroll the outgoing page before the route commits");
  pathname = location.pathname;
  render();
}
function traverse(delta) {
  index += delta;
  const destination = new URL(entries[index].url, "https://local.invalid");
  Object.assign(location, {
    pathname: destination.pathname,
    search: destination.search,
    hash: destination.hash,
  });
  emit("popstate", { state: history.state });
  pathname = location.pathname;
  render();
}
function nextFrame() {
  const callbacks = [...frames.values()];
  frames.clear();
  callbacks.forEach((callback) => callback());
}

render();
assert.equal(history.scrollRestoration, "manual");
assert.equal(history.state.__NA, true);
assert.equal(history.state.__PRIVATE_NEXTJS_INTERNALS_TREE.route, "/");
userScroll(4000, 7);
navigate("/news");
assert.equal(window.scrollY, 0);
userScroll(600);
traverse(-1);
assert.equal(window.scrollY, 4000);
assert.equal(window.scrollX, 7);
traverse(1);
assert.equal(window.scrollY, 600);
navigate("/events/7");
assert.equal(window.scrollY, 0);
userScroll(300);
traverse(-1);
assert.equal(window.scrollY, 600);
traverse(-1);
assert.equal(window.scrollY, 4000);

// Separate visits to the homepage must retain separate positions.
navigate("/news");
userScroll(600);
navigate("/");
assert.equal(window.scrollY, 0);
userScroll(900);
navigate("/events/8");
userScroll(200);
traverse(-1);
assert.equal(window.scrollY, 900);
traverse(-1);
assert.equal(window.scrollY, 600);
maxScroll = 1000;
traverse(-1);
assert.ok(frames.size > 0, "Wait for the returning page to regain its height");
maxScroll = 8000;
nextFrame();
assert.equal(window.scrollY, 4000);
assert.equal(frames.size, 0);

navigate("/events/9");
userScroll(100);
maxScroll = 1000;
traverse(-1);
emit("wheel");
maxScroll = 8000;
nextFrame();
assert.equal(window.scrollY, 1000, "User input cancels pending scroll restoration");
navigate("/news");
for (const [source, profile] of [
  ["/", "/team/5"],
  ["/", "/pantheon/event-32/player-1?from=home"],
  ["/events/32", "/pantheon/event-32/player-1?from=event"],
  ["/events/32", "/pantheon/event-32/player-1"],
]) {
  navigate("/news");
  navigate(source);
  userScroll(1800);
  navigate(profile);
  assert.equal(window.scrollY, 0, "Player profiles open at the top");
  assert.equal(scrolls.at(-1).behavior, "instant");
  traverse(-1);
  assert.equal(window.scrollY, 1800, "Back restores the player's card position");
  assert.equal(scrolls.at(-1).behavior, "instant", "Back must not animate downward");
}

const linkModule = { exports: {} };
let backCalls = 0;
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("app/back-link.tsx", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  {
    module: linkModule,
    exports: linkModule.exports,
    window,
    require: (name) => {
      if (name === "react")
        return { useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot() };
      if (name === "next/link") return "a";
      if (name === "next/navigation")
        return {
          useRouter: () => ({
            back: () => {
              backCalls++;
              traverse(-1);
            },
          }),
        };
      if (name.endsWith("use-language")) return { useLanguage: () => ({ lang: "uk" }) };
      if (name.endsWith("navigation-history")) return historyModule.exports;
      return require(name);
    },
  },
);
const backLink = (fallback) => linkModule.exports.BackLink({ fallback });
const clickBack = (fallback) => {
  const link = backLink(fallback);
  let prevented = false;
  link.props.onClick({
    button: 0,
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
};
navigate("/");
userScroll(1500);
navigate("/events/32");
assert.equal(backLink("/events").props.href, "/");
assert.ok(backLink("/events").props.children.join("").includes("Повернутися на головну"));
userScroll(900);
navigate("/pantheon/event-32/player-1");
assert.equal(backLink("/events/32").props.href, "/events/32");
clickBack("/events/32");
assert.equal(pathname, "/events/32");
assert.equal(window.scrollY, 900);
assert.equal(
  backLink("/events").props.href,
  "/",
  "Returning from a biography preserves the event's own origin",
);
clickBack("/events");
assert.equal(pathname, "/");
assert.equal(window.scrollY, 1500);
navigate("/events?category=dota2#calendar");
userScroll(700);
navigate("/events/33");
assert.equal(backLink("/events").props.href, "/events?category=dota2#calendar");
clickBack("/events");
assert.equal(location.search, "?category=dota2");
assert.equal(location.hash, "#calendar");
assert.equal(window.scrollY, 700);
navigate("/");
navigate("/news/article");
assert.equal(backLink("/news").props.href, "/");
const modifiedLink = backLink("/news");
const callsBefore = backCalls;
modifiedLink.props.onClick({
  button: 0,
  ctrlKey: true,
  preventDefault: () => {
    throw Error("Modified clicks must remain normal links");
  },
});
assert.equal(backCalls, callsBefore);

const newsModule = { exports: {} };
const news = Array.from({ length: 70 }, (_, i) => ({
  id: i + 1,
  slug: `story-${i + 1}`,
  category: i < 35 ? "dota2" : "cs2",
  title: `Story ${i + 1}`,
}));
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("app/news/news-client.tsx", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  {
    module: newsModule,
    exports: newsModule.exports,
    window,
    URL,
    require: (name) => {
      if (name === "react") return { useMemo: (compute) => compute() };
      if (name === "next/navigation")
        return { useSearchParams: () => new URLSearchParams(location.search) };
      if (name.endsWith("site-data")) return { useSiteData: () => ({ news }) };
      if (name.endsWith("use-language")) return { useLanguage: () => ({ lang: "uk" }) };
      if (name.endsWith("news-data")) return { newsLabels: { uk: {} } };
      if (name.endsWith("news-localization"))
        return { newsText: (post) => ({ title: post.title, excerpt: "" }), newsId: String };
      if (name.endsWith("member-list"))
        return { memberPages: (_page, pages) => Array.from({ length: pages }, (_, i) => i + 1) };
      if (name.endsWith("news-card")) return { NewsCard: "news-card" };
      if (name === "react/jsx-runtime") return require(name);
      return {};
    },
  },
);
function findNewsNodes(node, predicate) {
  if (Array.isArray(node)) return node.flatMap((child) => findNewsNodes(child, predicate));
  if (!node || typeof node !== "object") return [];
  return [...(predicate(node) ? [node] : []), ...findNewsNodes(node.props?.children, predicate)];
}
const newsNodes = (predicate) => findNewsNodes(newsModule.exports.default(), predicate);
const newsButton = (value) =>
  newsNodes((node) => node.type === "button" && node.props.children === value)[0];
const newsCards = () => newsNodes((node) => node.type === "news-card");

for (const filtered of [false, true]) {
  navigate("/");
  navigate("/news");
  if (filtered) newsNodes((node) => node.type === "button")[1].props.onClick();
  newsButton(3).props.onClick();
  const expectedUrl = filtered ? "/news?category=dota2&page=3" : "/news?page=3";
  assert.equal(entries[index].url, expectedUrl);
  assert.equal(newsCards()[0].props.post.id, 21);
  userScroll(2100);
  navigate("/news/story-21");
  assert.equal(
    backLink("/news").props.href,
    expectedUrl,
    "Return URL includes the current filters",
  );
  clickBack("/news");
  assert.equal(window.scrollY, 2100, "Article Back restores the list's exact scroll position");
  assert.equal(newsCards()[0].props.post.id, 21, "Page 3 survives remounting the list");
  assert.equal(newsCards().length, 10);
  if (filtered) assert.ok(newsCards().every((node) => node.props.post.category === "dota2"));
  traverse(1);
  traverse(-1);
  assert.equal(window.scrollY, 2100, "Browser Back restores the same position too");
  assert.equal(newsCards()[0].props.post.id, 21);
}
newsNodes((node) => node.type === "input")[0].props.onChange({ target: { value: "Story 2" } });
assert.equal(location.search, "?category=dota2&q=Story+2");
userScroll(800);
navigate("/news/story-2");
clickBack("/news");
assert.equal(newsNodes((node) => node.type === "input")[0].props.value, "Story 2");
assert.equal(window.scrollY, 800);
assert.equal(newsCards()[0].props.post.id, 2);

history.replaceState({ ...history.state, amaterasuReturnTo: null });
assert.equal(backLink("/news").props.href, "/news", "Direct visits use a meaningful fallback");
history.replaceState({
  ...history.state,
  amaterasuReturnTo: { key: "untrusted", href: "https://evil.example" },
});
assert.equal(backLink("/news").props.href, "/news", "Return links cannot leave the site");
for (const unsafe of [
  "javascript:alert(1)",
  "//evil.example",
  "/\\evil.example",
  "/\n/evil.example",
])
  assert.equal(historyModule.exports.internalReturnPath(unsafe), "");
for (const hook of hooks) hook?.cleanup?.();
assert.equal(history.scrollRestoration, "auto");
assert.equal(frames.size, 0);
assert.ok([...listeners.values()].every((handlers) => handlers.size === 0));
console.log(
  "PASS: news/event navigation, per-entry back/forward restoration, delayed layout and user interruption.",
);
