"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export type Lang = "uk" | "en";
const STORAGE_KEY = "amaterasu-language";
type LanguageValue = { lang: Lang; setLang: (next: Lang) => void; toggleLanguage: () => void };
const LanguageContext = createContext<LanguageValue | null>(null);

function cookieLanguage(): Lang | null {
  const value = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${STORAGE_KEY}=`))
    ?.slice(STORAGE_KEY.length + 1);
  return value === "en" || value === "uk" ? value : null;
}
function savedLanguage(fallback: Lang): Lang {
  const cookie = cookieLanguage();
  if (cookie) return cookie;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (value === "en" || value === "uk") return value;
  } catch {
    /* The language cookie also works when storage is blocked. */
  }
  return fallback;
}
function writeCookie(lang: Lang) {
  document.cookie = `${STORAGE_KEY}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
}
function subscribe(notify: () => void) {
  const storage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    if (event.newValue === "uk" || event.newValue === "en") {
      writeCookie(event.newValue);
      document.documentElement.lang = event.newValue;
    }
    notify();
  };
  window.addEventListener("storage", storage);
  window.addEventListener("amaterasu-language", notify);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener("amaterasu-language", notify);
  };
}
function setLanguage(next: Lang) {
  writeCookie(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* Cookie remains the source of truth. */
  }
  document.documentElement.lang = next;
  window.dispatchEvent(new Event("amaterasu-language"));
}

export function LanguageProvider({
  initialLanguage,
  children,
}: {
  initialLanguage: Lang;
  children: ReactNode;
}) {
  const getSnapshot = useCallback(() => savedLanguage(initialLanguage), [initialLanguage]);
  const getServerSnapshot = useCallback(() => initialLanguage, [initialLanguage]);
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    // Migrate an existing localStorage preference so future full-page loads use it during SSR.
    const current = savedLanguage(initialLanguage);
    writeCookie(current);
    document.documentElement.lang = current;
  }, [initialLanguage]);
  return createElement(
    LanguageContext.Provider,
    {
      value: {
        lang,
        setLang: setLanguage,
        toggleLanguage: () => setLanguage(lang === "uk" ? "en" : "uk"),
      },
    },
    children,
  );
}

export function useLanguage(): LanguageValue {
  const language = useContext(LanguageContext);
  if (!language) throw new Error("useLanguage must be used within LanguageProvider");
  return language;
}
