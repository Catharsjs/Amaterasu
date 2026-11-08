"use client";
import { useEffect, useState } from "react";
import type { ContentRecord } from "./config";
import { readPreviewPublishedRecords } from "../../admin/draft-session";
export function useContent() {
  const [records, setRecords] = useState<ContentRecord[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      fetch("/api/content", { cache: "no-store", signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then(async (data) => {
          if (!data) return;
          const saved = data.preview ? await readPreviewPublishedRecords() : [];
          if (!controller.signal.aborted)
            setRecords([
              ...data.records.filter(
                (row: ContentRecord) =>
                  !saved.some((item) => item.kind === row.kind && item.id === row.id),
              ),
              ...saved,
            ]);
        })
        .catch(() => undefined);
    };
    load();
    window.addEventListener("amaterasu-preview-content", load);
    return () => {
      controller.abort();
      window.removeEventListener("amaterasu-preview-content", load);
    };
  }, []);
  return records;
}
export function usePageCopy<T extends object>(page: string, fallback: T, lang: string): T {
  const records = useContent();
  const override = records.find((r) => r.kind === `page-${page}-${lang}`);
  if (!override) return fallback;
  const result = structuredClone(fallback);
  for (const [path, value] of Object.entries(override.data)) {
    const keys = path.split(".");
    let target = result as Record<string, unknown>;
    for (const key of keys.slice(0, -1)) target = target[key] as Record<string, unknown>;
    if (target && typeof value === "string") target[keys[keys.length - 1]] = value;
  }
  return result;
}
