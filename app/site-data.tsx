"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { ContentRecord } from "./lib/cms/config";
import type { NewsPost } from "./news/news-data";
import { previewNews } from "./lib/cms/preview-news";

export type SiteSession = {
  authenticated: boolean;
  canAccessAdmin: boolean;
  canManageEvents?: boolean;
  adminHref?: string;
};
export type SiteData = { records: ContentRecord[]; news: NewsPost[]; session: SiteSession };
const SiteDataContext = createContext<SiteData | null>(null);

export function SiteDataProvider({
  initialData,
  children,
}: {
  initialData: SiteData;
  children: ReactNode;
}) {
  const [data, setData] = useState(initialData);
  const pathname = usePathname();
  useEffect(() => {
    const controller = new AbortController();
    // Revalidate a shared snapshot without clearing the server-rendered content.
    const loadContent = async () => {
      try {
        const response = await fetch("/api/content", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = await response.json();
        if (!Array.isArray(payload.records)) return;
        const saved = payload.preview
          ? await (await import("./admin/draft-session")).readPreviewPublishedRecords()
          : [];
        if (!controller.signal.aborted)
          setData((current) => ({
            ...current,
            records: [
              ...payload.records.filter(
                (row: ContentRecord) =>
                  !saved.some((item) => item.kind === row.kind && item.id === row.id),
              ),
              ...saved,
            ],
          }));
      } catch {
        /* Keep the existing snapshot on network errors. */
      }
    };
    const loadNews = async () => {
      try {
        const response = await fetch("/api/news", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const payload = await response.json();
        if (!Array.isArray(payload.posts)) return;
        const saved = payload.preview
          ? previewNews(await (await import("./admin/draft-session")).readPreviewPublishedRecords())
          : [];
        if (!controller.signal.aborted)
          setData((current) => ({
            ...current,
            news: [
              ...saved,
              ...payload.posts.filter(
                (post: NewsPost) => !saved.some((item) => item.id === post.id),
              ),
            ],
          }));
      } catch {
        /* Keep the existing snapshot on network errors. */
      }
    };
    void loadContent();
    void loadNews();
    const refreshPreview = () => {
      void loadContent();
      void loadNews();
    };
    window.addEventListener("amaterasu-preview-content", refreshPreview);
    return () => {
      controller.abort();
      window.removeEventListener("amaterasu-preview-content", refreshPreview);
    };
  }, [pathname]);
  return <SiteDataContext.Provider value={data}>{children}</SiteDataContext.Provider>;
}

export function useSiteData() {
  const data = useContext(SiteDataContext);
  if (!data) throw new Error("useSiteData must be used within SiteDataProvider");
  return data;
}
