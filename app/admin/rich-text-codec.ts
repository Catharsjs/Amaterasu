import { safeUrl } from "../lib/cms/config";
const escape = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
function inline(text: string, depth = 0): string {
  if (depth > 8) return escape(text);
  return text
    .split(/(\[[^\]\n]+\]\([^\s()]+\)|\*\*\*[^*\n]+\*\*\*|\*\*[^\n]+?\*\*|\*[^*\n]+\*)/g)
    .map((part) => {
      const link = part.match(/^\[([^\]]+)\]\(([^\s()]+)\)$/);
      if (link && safeUrl(link[2]))
        return `<a href="${escape(link[2])}">${inline(link[1], depth + 1)}</a>`;
      if (part.startsWith("***") && part.endsWith("***"))
        return `<strong><em>${escape(part.slice(3, -3))}</em></strong>`;
      if (part.startsWith("**") && part.endsWith("**"))
        return `<strong>${inline(part.slice(2, -2), depth + 1)}</strong>`;
      if (part.startsWith("*") && part.endsWith("*"))
        return `<em>${escape(part.slice(1, -1))}</em>`;
      return escape(part);
    })
    .join("");
}
export function markdownToEditorHtml(text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n"),
    blocks: string[] = [];
  const starts = (line: string) => /^(#{2,3} |[-*] |\d+\. |> )/.test(line);
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) {
      i++;
      continue;
    }
    const heading = lines[i].match(/^(#{2,3}) (.*)$/);
    if (heading) {
      const tag = heading[1].length === 2 ? "h2" : "h3";
      blocks.push(`<${tag}>${inline(heading[2])}</${tag}>`);
      i++;
      continue;
    }
    if (/^([-*] |\d+\. )/.test(lines[i])) {
      const ordered = /^\d+\. /.test(lines[i]),
        pattern = ordered ? /^\d+\. / : /^[-*] /,
        items: string[] = [];
      while (i < lines.length && pattern.test(lines[i])) {
        items.push(`<li>${inline(lines[i].replace(pattern, ""))}</li>`);
        i++;
      }
      const tag = ordered ? "ol" : "ul";
      blocks.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }
    if (lines[i].startsWith("> ")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        quote.push(inline(lines[i].slice(2)));
        i++;
      }
      blocks.push(`<blockquote>${quote.join("<br>")}</blockquote>`);
      continue;
    }
    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() && !starts(lines[i])) {
      paragraph.push(inline(lines[i]));
      i++;
    }
    blocks.push(`<p>${paragraph.join("<br>")}</p>`);
  }
  return blocks.join("");
}
export function editorToMarkdown(root: HTMLElement): string {
  function children(parent: Node): string {
    let result = "";
    for (const child of Array.from(parent.childNodes)) {
      if (
        child.nodeType === 1 &&
        /^(P|DIV|H2|H3|UL|OL|BLOCKQUOTE)$/.test((child as HTMLElement).tagName) &&
        result &&
        !result.endsWith("\n")
      )
        result += "\n\n";
      result += walk(child);
    }
    return result;
  }
  function walk(node: Node): string {
    if (node.nodeType === 3) return node.textContent || "";
    if (node.nodeType !== 1) return "";
    const element = node as HTMLElement,
      tag = element.tagName;
    if (["SCRIPT", "STYLE", "IFRAME", "OBJECT"].includes(tag)) return "";
    const content = children(element);
    if (tag === "BR") return "\n";
    if (tag === "B" || tag === "STRONG") return content.trim() ? `**${content}**` : content;
    if (tag === "I" || tag === "EM") return content.trim() ? `*${content}*` : content;
    if (tag === "A") {
      const url = element.getAttribute("href") || "";
      return safeUrl(url) && url ? `[${content}](${url})` : content;
    }
    if (tag === "H2" || tag === "H3") return `${tag === "H2" ? "##" : "###"} ${content.trim()}\n\n`;
    if (tag === "UL" || tag === "OL")
      return (
        Array.from(element.children)
          .filter((child) => child.tagName === "LI")
          .map(
            (child, index) =>
              `${tag === "UL" ? "-" : `${index + 1}.`} ${Array.from(child.childNodes).map(walk).join("").trim()}`,
          )
          .join("\n") + "\n\n"
      );
    if (tag === "BLOCKQUOTE")
      return (
        content
          .trim()
          .split("\n")
          .map((line) => "> " + line)
          .join("\n") + "\n\n"
      );
    if (tag === "P" || tag === "DIV") return content + "\n\n";
    return content;
  }
  return children(root)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
