"use client";

import { useEffect, type RefObject } from "react";

export function useEditorToolbar(
  toolbarRef: RefObject<HTMLDivElement | null>,
  contentRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  editorKey: string,
) {
  useEffect(() => {
    const toolbar = toolbarRef.current;
    const content = contentRef.current;
    if (!enabled || !toolbar || !content) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const overlap = Math.max(
        0,
        toolbar.getBoundingClientRect().bottom - content.getBoundingClientRect().top,
      );
      content.dataset.faded = String(overlap > 0);
      content.style.setProperty("--cms-editor-fade-end", `${overlap}px`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(toolbar);
    observer.observe(content);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      observer.disconnect();
      delete content.dataset.faded;
      content.style.removeProperty("--cms-editor-fade-end");
    };
  }, [toolbarRef, contentRef, enabled, editorKey]);
}
