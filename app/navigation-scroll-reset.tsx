"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  navigationEntryKey,
  navigationReturnKey,
  navigationChanged,
} from "./lib/navigation-history";

type Position = { top: number; left: number };
const historyKey = navigationEntryKey;

export function NavigationScrollReset() {
  const pathname = usePathname();
  const positions = useRef(new Map<string, Position>());
  const entry = useRef<{ key: string; pathname: string; href: string } | null>(null);
  const pending = useRef<{ key: string | undefined; position: Position } | null>(null);
  const restoring = useRef(false);

  useLayoutEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    const remember = () => {
      if (!entry.current || restoring.current) return;
      // Filters can replace the URL without changing the pathname or history entry.
      if (window.location.pathname === entry.current.pathname)
        entry.current.href =
          window.location.pathname + (window.location.search || "") + window.location.hash;
      const position = { top: window.scrollY, left: window.scrollX };
      positions.current.set(entry.current.key, position);
      try {
        sessionStorage.setItem(`amaterasu-scroll:${entry.current.key}`, JSON.stringify(position));
      } catch {
        /* Scroll history still works in memory when storage is unavailable. */
      }
    };
    const onPopState = (event: PopStateEvent) => {
      remember();
      const key = event.state?.[historyKey];
      let position = positions.current.get(key);
      if (!position && key) {
        try {
          const stored = JSON.parse(sessionStorage.getItem(`amaterasu-scroll:${key}`) || "null");
          if (stored && Number.isFinite(stored.top) && Number.isFinite(stored.left))
            position = stored;
        } catch {
          /* Missing or invalid stored positions start at the top. */
        }
      }
      pending.current = { key, position: position || { top: 0, left: 0 } };
    };
    window.addEventListener("scroll", remember, { passive: true });
    window.addEventListener("click", remember, true);
    window.addEventListener("pagehide", remember);
    window.addEventListener("popstate", onPopState);
    return () => {
      remember();
      window.history.scrollRestoration = previousRestoration;
      window.removeEventListener("scroll", remember);
      window.removeEventListener("click", remember, true);
      window.removeEventListener("pagehide", remember);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  useLayoutEffect(() => {
    let key = window.history.state?.[historyKey];
    const previous = entry.current;
    const back = pending.current;
    if (
      typeof key !== "string" ||
      (!back && previous?.key === key && previous.pathname !== pathname)
    ) {
      key = crypto.randomUUID();
      // Preserve Next.js metadata while identifying this specific history entry.
      window.history.replaceState(
        {
          ...window.history.state,
          [historyKey]: key,
          [navigationReturnKey]: previous ? { key: previous.key, href: previous.href } : null,
        },
        "",
      );
    }
    entry.current = {
      key,
      pathname,
      href: pathname + (window.location.search || "") + window.location.hash,
    };
    pending.current = null;
    window.dispatchEvent(new Event(navigationChanged));
    if (window.location.hash && !back) return;
    const position = back && back.key === key ? back.position : { top: 0, left: 0 };
    restoring.current = true;
    let frame = 0;
    let attempts = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      restoring.current = false;
    };
    const apply = () => {
      window.scrollTo({ ...position, behavior: "instant" });
      // A cached route can regain its full height after the initial commit.
      if (back && Math.abs(window.scrollY - position.top) > 1 && ++attempts < 120)
        frame = requestAnimationFrame(apply);
      else restoring.current = false;
    };
    apply();
    if (!back && pathname.startsWith("/admin")) frame = requestAnimationFrame(apply);
    for (const event of ["wheel", "touchstart", "pointerdown", "keydown"])
      window.addEventListener(event, stop, { passive: true });
    return () => {
      stop();
      for (const event of ["wheel", "touchstart", "pointerdown", "keydown"])
        window.removeEventListener(event, stop);
    };
  }, [pathname]);

  return null;
}
