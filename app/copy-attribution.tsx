"use client";

import { useEffect } from "react";
import { useLanguage } from "./use-language";
import { attributedCopy } from "./lib/copy-attribution";

export function CopyAttribution() {
  const { lang } = useLanguage();
  useEffect(() => {
    const copy = (event: ClipboardEvent) => {
      if (
        event.defaultPrevented ||
        !event.clipboardData ||
        window.location.pathname.startsWith("/admin")
      )
        return;
      const target = event.target instanceof Element ? event.target : document.activeElement;
      if (target?.closest('input, textarea, [contenteditable]:not([contenteditable="false"])'))
        return;
      const selection = window.getSelection();
      const selectedText = selection?.toString() || "";
      if (!selectedText.trim()) return;
      const source = new URL(window.location.href);
      source.search = "";
      const content = attributedCopy(selectedText, source.href, lang);
      event.clipboardData.setData("text/plain", content.text);
      event.clipboardData.setData("text/html", content.html);
      event.preventDefault();
    };
    document.addEventListener("copy", copy);
    return () => document.removeEventListener("copy", copy);
  }, [lang]);
  return null;
}
