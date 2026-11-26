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
    let previous = "";
    const update = () => {
      frame = 0;
      const distance =
        toolbar.getBoundingClientRect().bottom - content.getBoundingClientRect().top + 20;
      const opacity = Math.min(1, Math.max(0, distance / 96)).toFixed(3);
      if (opacity !== previous) {
        toolbar.style.setProperty("--cms-toolbar-opacity", opacity);
        previous = opacity;
      }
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
      toolbar.style.removeProperty("--cms-toolbar-opacity");
    };
  }, [toolbarRef, contentRef, enabled, editorKey]);
}
