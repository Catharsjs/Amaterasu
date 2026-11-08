"use client";
import { useSiteData } from "../../site-data";

export function useContent() {
  return useSiteData().records;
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
