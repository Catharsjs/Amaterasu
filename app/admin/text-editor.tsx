"use client";
import { useAdminTranslation } from "./admin-i18n";
import { useEffect, useRef, useState } from "react";
import { safeUrl } from "../lib/cms/config";
import { markdownToEditorHtml, editorToMarkdown } from "./rich-text-codec";

type Action = "bold" | "italic" | "heading" | "list" | "ordered" | "quote" | "link";
const inactiveTools: Record<Action, boolean> = {
  bold: false,
  italic: false,
  heading: false,
  list: false,
  ordered: false,
  quote: false,
  link: false,
};
export function selectedTools(field: HTMLElement, range: Range): Record<Action, boolean> {
  const document = field.ownerDocument;
  const ancestor = (node: Node, selector: string) => {
    const element = node.nodeType === 1 ? (node as Element) : node.parentElement;
    const match = element?.closest(selector);
    return match && field.contains(match) ? match : null;
  };
  const nodes: Node[] = [];
  if (range.collapsed) nodes.push(range.startContainer);
  else {
    const walker = document.createTreeWalker(field, 4);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (!node.textContent?.length || !range.intersectsNode(node)) continue;
      if (node === range.endContainer && range.endOffset === 0) continue;
      if (node === range.startContainer && range.startOffset >= node.textContent.length) continue;
      nodes.push(node);
    }
  }
  const all = (selector: string) =>
    nodes.length > 0 && nodes.every((node) => Boolean(ancestor(node, selector)));
  const anchor = nodes.length ? ancestor(nodes[0], "a") : null;
  return {
    bold: document.queryCommandState("bold"),
    italic: document.queryCommandState("italic"),
    list: document.queryCommandState("insertUnorderedList"),
    ordered: document.queryCommandState("insertOrderedList"),
    heading: all("h2"),
    quote: all("blockquote"),
    link: Boolean(anchor && nodes.every((node) => ancestor(node, "a") === anchor)),
  };
}
export function blockToggleCommand(action: "heading" | "quote", active: Record<Action, boolean>) {
  if (action === "heading") return { name: "formatBlock", argument: active.heading ? "p" : "h2" };
  return active.quote
    ? { name: "outdent", argument: undefined }
    : { name: "formatBlock", argument: "blockquote" };
}
export function formatSelection(
  text: string,
  start: number,
  end: number,
  action: Action,
  url = "",
  linkText = "",
) {
  const selected = text.slice(start, end);
  if (action === "bold" || action === "italic") {
    const marker = action === "bold" ? "**" : "*";
    const hasMarker = (left: number, right: number) =>
      marker.length === 2 ? left >= 2 && right >= 2 : left % 2 === 1 && right % 2 === 1;
    const before = text.slice(0, start).match(/\*+$/)?.[0].length || 0,
      after = text.slice(end).match(/^\*+/)?.[0].length || 0;
    if (hasMarker(before, after)) {
      return {
        text: text.slice(0, start - marker.length) + selected + text.slice(end + marker.length),
        start: start - marker.length,
        end: end - marker.length,
      };
    }
    if (
      hasMarker(selected.match(/^\*+/)?.[0].length || 0, selected.match(/\*+$/)?.[0].length || 0) &&
      selected.length > marker.length * 2
    ) {
      const content = selected.slice(marker.length, -marker.length);
      return {
        text: text.slice(0, start) + content + text.slice(end),
        start,
        end: start + content.length,
      };
    }
    const content = selected || "текст";
    return {
      text: text.slice(0, start) + marker + content + marker + text.slice(end),
      start: start + marker.length,
      end: start + marker.length + content.length,
    };
  }
  if (action === "link") {
    const content = linkText || selected || "посилання";
    const insert = `[${content}](${url})`;
    return {
      text: text.slice(0, start) + insert + text.slice(end),
      start: start + 1,
      end: start + 1 + content.length,
    };
  }
  const lineStart = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = text.indexOf("\n", Math.max(start, end - 1)),
    lineEnd = nextBreak === -1 ? text.length : nextBreak;
  const lines = text.slice(lineStart, lineEnd).split("\n");
  const prefix = (index: number) =>
    action === "heading"
      ? "## "
      : action === "list"
        ? "- "
        : action === "ordered"
          ? `${index + 1}. `
          : "> ";
  const block = lines.map((line, index) => prefix(index) + (line || "текст")).join("\n");
  const before = text.slice(0, lineStart),
    after = text.slice(lineEnd);
  const leading = before && !before.endsWith("\n\n") ? "\n" : "",
    trailing = after && !after.startsWith("\n\n") ? "\n" : "";
  return {
    text: before + leading + block + trailing + after,
    start: lineStart + leading.length,
    end: lineStart + leading.length + block.length,
  };
}

export function NewsTitleField({
  label,
  value,
  onChange,
  required,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  required?: boolean;
}) {
  const { t } = useAdminTranslation();
  return (
    <div className="cms-text-block cms-field-wide">
      <label className="cms-field">
        <span className="cms-text-block-title">
          {t(label)}
          {required && <b> *</b>}
        </span>
        <input
          value={value}
          lang="uk"
          required={required}
          placeholder={t("Введіть заголовок новини")}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    </div>
  );
}

export function NewsDescriptionEditor({
  label,
  value,
  onChange,
  required,
  disabled = false,
  placeholder = "Введіть опис новини…",
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  const { t } = useAdminTranslation();
  const editor = useRef<HTMLDivElement>(null),
    root = useRef<HTMLDivElement>(null),
    editingLink = useRef<HTMLAnchorElement | null>(null),
    selection = useRef<Range | null>(null),
    lastValue = useRef<string | null>(null);
  const [link, setLink] = useState<{ text: string; url: string; editing?: boolean } | null>(null),
    [linkError, setLinkError] = useState("");
  const [activeTools, setActiveTools] = useState(inactiveTools);
  useEffect(() => {
    if (!link) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setLink(null);
        editingLink.current = null;
        setLinkError("");
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [link]);
  useEffect(() => {
    function update() {
      const field = editor.current,
        current = window.getSelection();
      if (!field) return;
      if (current?.rangeCount && field.contains(current.getRangeAt(0).commonAncestorContainer)) {
        const range = current.getRangeAt(0);
        selection.current = range.cloneRange();
        const next = selectedTools(field, range);
        setActiveTools((previous) =>
          Object.keys(next).every((key) => previous[key as Action] === next[key as Action])
            ? previous
            : next,
        );
      } else if (!field.parentElement?.contains(document.activeElement))
        setActiveTools((previous) =>
          Object.values(previous).some(Boolean) ? inactiveTools : previous,
        );
    }
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, []);
  useEffect(() => {
    if (editor.current && value !== lastValue.current) {
      editor.current.innerHTML = markdownToEditorHtml(value);
      lastValue.current = value;
      selection.current = null;
      editingLink.current = null;
      setLink(null);
      setLinkError("");
    }
  }, [value]);
  function rememberSelection() {
    const current = window.getSelection();
    if (
      current?.rangeCount &&
      editor.current?.contains(current.getRangeAt(0).commonAncestorContainer)
    ) {
      const range = current.getRangeAt(0);
      selection.current = range.cloneRange();
      setActiveTools(selectedTools(editor.current, range));
    }
  }
  function restoreSelection() {
    const field = editor.current;
    if (!field) return;
    field.focus();
    const current = window.getSelection();
    if (!current) return;
    const range = selection.current;
    if (range && field.contains(range.commonAncestorContainer)) {
      current.removeAllRanges();
      current.addRange(range);
    } else {
      const end = document.createRange();
      end.selectNodeContents(field);
      end.collapse(false);
      current.removeAllRanges();
      current.addRange(end);
    }
  }
  function sync() {
    if (!editor.current) return;
    const markdown = editorToMarkdown(editor.current);
    lastValue.current = markdown;
    onChange(markdown);
    rememberSelection();
  }
  function command(name: string, argument?: string) {
    if (disabled) return;
    restoreSelection();
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(name, false, argument);
    sync();
  }
  function format(action: Action) {
    if (action === "link") {
      rememberSelection();
      const range = selection.current;
      if (!range || range.collapsed) {
        setLinkError("Спочатку виділіть текст, який має стати посиланням.");
        return;
      }
      editingLink.current = null;
      setLink({ text: range.toString(), url: "" });
      setLinkError("");
      return;
    }
    setLinkError("");
    if (action === "bold" || action === "italic") command(action);
    else if (action === "list") command("insertUnorderedList");
    else if (action === "ordered") command("insertOrderedList");
    else {
      restoreSelection();
      const range = window.getSelection()?.getRangeAt(0),
        field = editor.current;
      if (!range || !field) return;
      const next = blockToggleCommand(action, selectedTools(field, range));
      command(next.name, next.argument);
    }
  }
  function insertLink() {
    if (!link || disabled) return;
    const url = link.url.trim();
    if (!url || !safeUrl(url) || /[\s()]/.test(url)) {
      setLinkError(
        "Вкажіть коректне посилання: https://…, mailto:… або /сторінка. Пробіли й дужки в URL потрібно закодувати.",
      );
      return;
    }
    const range = selection.current;
    if (!range || !editor.current?.contains(range.commonAncestorContainer)) {
      setLinkError("Виділіть текст посилання ще раз.");
      return;
    }
    const anchor = editingLink.current;
    if (anchor && editor.current?.contains(anchor)) {
      anchor.setAttribute("href", url);
    } else {
      restoreSelection();
      document.execCommand("createLink", false, url);
    }
    sync();
    setLink(null);
    editingLink.current = null;
    setLinkError("");
  }
  const tools: [Action, string, string][] = [
    ["bold", "B", "Жирний (Ctrl+B)"],
    ["italic", "I", "Курсив (Ctrl+I)"],
    ["link", "↗", "Гіперпосилання"],
    ["heading", "H2", "Підзаголовок"],
    ["list", "• ≡", "Маркований список"],
    ["ordered", "1. ≡", "Нумерований список"],
    ["quote", "❝", "Цитата"],
  ];
  return (
    <div ref={root} className="cms-text-block cms-field-wide">
      <div className="cms-description-heading">
        <span className="cms-text-block-title">
          {t(label)}
          {required && <b> *</b>}
        </span>
      </div>
      <div className="cms-text-toolbar" role="group" aria-label={t("Форматування опису")}>
        {tools.map(([action, icon, title]) => (
          <button
            key={action}
            type="button"
            title={t(title)}
            aria-label={t(title)}
            aria-pressed={activeTools[action]}
            className={`cms-text-tool cms-text-tool-${action}${activeTools[action] ? " is-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => format(action)}
          >
            {icon}
          </button>
        ))}
        <span className="cms-character-count">{t(`${value.length} символів`)}</span>
      </div>
      {link && (
        <div className="cms-link-editor">
          <label className="cms-field">
            <span>{t("Виділений текст")}</span>
            <input value={link.text} readOnly />
          </label>
          <label className="cms-field">
            <span>{t("Адреса посилання")}</span>
            <input
              autoFocus
              value={link.url}
              placeholder={t("Вставте https://…")}
              onChange={(event) => {
                setLink({ ...link, url: event.target.value });
                setLinkError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  insertLink();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setLink(null);
                  editingLink.current = null;
                  restoreSelection();
                }
              }}
            />
          </label>
          <button type="button" onClick={insertLink}>
            {t(link.editing ? "Оновити посилання" : "Додати посилання")}
          </button>
          <button
            type="button"
            onClick={() => {
              setLink(null);
              editingLink.current = null;
              restoreSelection();
            }}
          >
            {t("Скасувати")}
          </button>
        </div>
      )}
      {linkError && (
        <p className="cms-link-error" role="alert">
          {t(linkError)}
        </p>
      )}
      <div
        ref={editor}
        className="cms-description-input cms-visual-editor"
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        lang="uk"
        aria-label={t(label)}
        aria-multiline="true"
        aria-required={required}
        aria-disabled={disabled}
        data-placeholder={t(placeholder)}
        onInput={sync}
        onMouseUp={rememberSelection}
        onKeyUp={rememberSelection}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && ["b", "i"].includes(event.key.toLowerCase())) {
            event.preventDefault();
            format(event.key.toLowerCase() === "b" ? "bold" : "italic");
          }
        }}
        onPaste={(event) => {
          event.preventDefault();
          document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
          sync();
        }}
        onDrop={(event) => {
          event.preventDefault();
        }}
        onClick={(event) => {
          const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>("a");
          if (anchor) event.preventDefault();
          if (disabled) return;
          if (anchor && editor.current?.contains(anchor)) {
            const range = anchor.ownerDocument.createRange();
            range.selectNodeContents(anchor);
            selection.current = range;
            editingLink.current = anchor;
            setLink({
              text: anchor.textContent || "",
              url: anchor.getAttribute("href") || "",
              editing: true,
            });
            setLinkError("");
          } else {
            setLink(null);
            editingLink.current = null;
            setLinkError("");
          }
        }}
      />
    </div>
  );
}
