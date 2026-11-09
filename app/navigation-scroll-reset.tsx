"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

export function NavigationScrollReset() {
  const pathname = usePathname();

  useLayoutEffect(() => {
    // Preserve explicit in-page anchors, but start each new page at the top.
    if (!window.location.hash) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}
