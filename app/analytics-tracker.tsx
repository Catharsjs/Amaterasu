"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { analyticsVisitor } from "./lib/analytics/client";
import { analyticsPath } from "./lib/analytics/model";

export function AnalyticsTracker() {
  const pathname = usePathname();
  useEffect(() => {
    const path = analyticsPath(pathname);
    if (!path) return;
    // Deferring also prevents duplicate events during Strict Mode effect replay.
    const timer = setTimeout(() => {
      const visitorId = analyticsVisitor();
      if (!visitorId || document.visibilityState === "hidden") return;
      void fetch("/api/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: crypto.randomUUID(), visitorId, path }),
        keepalive: true,
      }).catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [pathname]);
  return null;
}
