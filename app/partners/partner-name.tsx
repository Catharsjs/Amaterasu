"use client";

import { useLayoutEffect, useRef } from "react";

export function PartnerName({ name }: { name: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const heading = headingRef.current;
    const text = textRef.current;
    const container = heading?.parentElement;
    if (!heading || !text || !container) return;
    let disposed = false;
    let previousWidth = -1;

    const fit = () => {
      if (disposed) return;
      // Restore the responsive CSS size before measuring, so names can grow again.
      heading.style.removeProperty("font-size");
      const fontSize = parseFloat(getComputedStyle(heading).fontSize);
      const available = heading.clientWidth;
      const natural = text.getBoundingClientRect().width;
      if (available > 0 && natural > available)
        heading.style.fontSize = `${fontSize * (available / natural) * 0.99}px`;
    };

    fit();
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === previousWidth) return;
      previousWidth = entry.contentRect.width;
      fit();
    });
    observer.observe(container);
    window.addEventListener("resize", fit);
    void document.fonts.ready.then(fit);
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [name]);

  return (
    <h2 className="partner-name" ref={headingRef}>
      <span ref={textRef}>{name}</span>
    </h2>
  );
}
