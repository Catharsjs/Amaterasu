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
const location = { pathname: "/", hash: "" };
const history = {
  scrollRestoration: "auto",
  get state() {
    return entries[index].state;
  },
  replaceState(state) {
    entries[index].state = state;
  },
};
const window = {
  history,
  location,
  scrollY: 0,
  scrollX: 0,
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
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("app/navigation-scroll-reset.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  {
    exports: testModule.exports,
    module: testModule,
    require: (name) => (name === "react" ? react : { usePathname: () => pathname }),
    window,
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
  location.pathname = url;
  assert.equal(scrolls.length, before, "Do not scroll the outgoing page before the route commits");
  pathname = url;
  render();
}
function traverse(delta) {
  index += delta;
  location.pathname = entries[index].url;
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
  ["/pantheon", "/pantheon/event-32/player-1"],
  ["/events/32", "/pantheon/event-32/player-1"],
]) {
  navigate(source);
  userScroll(1800);
  navigate(profile);
  assert.equal(window.scrollY, 0, "Player profiles open at the top");
  assert.equal(scrolls.at(-1).behavior, "instant");
  traverse(-1);
  assert.equal(window.scrollY, 1800, "Back restores the player's card position");
  assert.equal(scrolls.at(-1).behavior, "instant", "Back must not animate downward");
}
for (const hook of hooks) hook?.cleanup?.();
assert.equal(history.scrollRestoration, "auto");
assert.equal(frames.size, 0);
assert.ok([...listeners.values()].every((handlers) => handlers.size === 0));
console.log(
  "PASS: news/event navigation, per-entry back/forward restoration, delayed layout and user interruption.",
);
