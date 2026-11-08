// Only static SVG geometry is accepted: no scripts, styles, links or embedded content.
const tags = new Set([
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "defs",
  "clipPath",
  "title",
  "desc",
]);
const attributes = new Set([
  "xmlns",
  "viewBox",
  "width",
  "height",
  "x",
  "y",
  "x1",
  "x2",
  "y1",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "fill",
  "fill-rule",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-opacity",
  "opacity",
  "transform",
  "id",
  "clip-path",
  "clip-rule",
  "preserveAspectRatio",
  "version",
  "role",
  "aria-label",
  "aria-hidden",
]);
export function validateSocialSvg(source: string): string {
  const svg = source
    .replace(/^\uFEFF/, "")
    .replace(/^\s*<\?xml\s[^?]*\?>/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
  const fail = () => {
    throw new Error("Оберіть статичний SVG без скриптів, стилів і зовнішніх ресурсів.");
  };
  if (!svg || svg.length > 5 * 1024 * 1024 || /<!|<\?|&(?!amp;|lt;|gt;|quot;|apos;)/i.test(svg))
    return fail();
  const stack: string[] = [];
  let position = 0,
    root = false;
  const tokens = /<\/?([A-Za-z][A-Za-z0-9]*)\b([^<>]*?)>/g;
  let match: RegExpExecArray | null;
  while ((match = tokens.exec(svg))) {
    const text = svg.slice(position, match.index);
    if (text.trim() && !["title", "desc"].includes(stack.at(-1) || "")) return fail();
    const tag = match[1];
    if (!tags.has(tag)) return fail();
    const closing = match[0].startsWith("</"),
      selfClosing = /\/\s*>$/.test(match[0]);
    if (closing) {
      if (match[2].trim() || stack.pop() !== tag) return fail();
    } else {
      if (!stack.length) {
        if (root || tag !== "svg") return fail();
        root = true;
      }
      let rest = match[2].replace(/\/\s*$/, "");
      const seen = new Set<string>();
      while (rest.trim()) {
        const attr = /^\s+([A-Za-z][A-Za-z0-9:-]*)\s*=\s*(["'])([\s\S]*?)\2/.exec(rest);
        if (!attr || !attributes.has(attr[1]) || seen.has(attr[1])) return fail();
        const value = attr[3];
        if (
          /[<>&\\]/.test(value) ||
          (/url\s*\(/i.test(value) && !/^url\(#[A-Za-z0-9_-]+\)$/.test(value))
        )
          return fail();
        if (attr[1] === "xmlns" && value !== "http://www.w3.org/2000/svg") return fail();
        seen.add(attr[1]);
        rest = rest.slice(attr[0].length);
      }
      if (!selfClosing) stack.push(tag);
    }
    position = tokens.lastIndex;
  }
  if (!root || stack.length || svg.slice(position).trim()) return fail();
  return svg;
}
export function socialSvgSource(value: string, allowPreview = false) {
  if (allowPreview && /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/.test(value)) return true;
  try {
    const url = new URL(value, "https://local.invalid");
    return /\.svg$/i.test(url.pathname) && /^(https?:\/\/|\/(?!\/))/.test(value);
  } catch {
    return false;
  }
}
