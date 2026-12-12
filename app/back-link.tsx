"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLanguage } from "./use-language";
import {
  internalReturnPath,
  navigationChanged,
  navigationReturnKey,
  returnLabel,
} from "./lib/navigation-history";

function subscribe(listener: () => void) {
  window.addEventListener(navigationChanged, listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener(navigationChanged, listener);
    window.removeEventListener("popstate", listener);
  };
}
const snapshot = () => internalReturnPath(window.history.state?.[navigationReturnKey]?.href);
const serverSnapshot = () => "";

export function BackLink({
  fallback,
  className,
  label,
}: {
  fallback: string;
  className?: string;
  label?: string;
}) {
  const { lang } = useLanguage();
  const router = useRouter();
  const previous = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const href = previous || internalReturnPath(fallback) || "/";
  return (
    <Link
      className={className}
      href={href}
      scroll={false}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        // Browser back restores the originating list, its filters and scroll position.
        if (
          previous &&
          snapshot() === previous &&
          window.history.state?.[navigationReturnKey]?.key
        ) {
          event.preventDefault();
          router.back();
        }
      }}
    >
      ← {label ?? returnLabel(href, lang)}
    </Link>
  );
}
