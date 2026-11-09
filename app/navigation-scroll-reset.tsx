"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

export function NavigationScrollReset() {
  const pathname = usePathname();

  useLayoutEffect(() => {
    // Preserve explicit in-page anchors, but start each new page at the top.
    if (window.location.hash) return;
    const reset = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    reset();
    // Admin sections can retain a focused sidebar button while the route commits.
    if (pathname.startsWith("/admin")) {
      const frame = requestAnimationFrame(reset);
      return () => cancelAnimationFrame(frame);
    }
  }, [pathname]);

  return null;
}
