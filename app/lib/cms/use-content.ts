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
    if (keys.some((key) => ["__proto__", "prototype", "constructor"].includes(key))) continue;
    let target: Record<string, unknown> | undefined = result as Record<string, unknown>;
    for (const key of keys.slice(0, -1)) {
      if (!target || typeof target !== "object" || !Object.hasOwn(target, key)) {
        target = undefined;
        break;
      }
      target = target[key] as Record<string, unknown>;
    }
    const leaf = keys[keys.length - 1];
    if (
      target &&
      typeof target === "object" &&
      Object.hasOwn(target, leaf) &&
      typeof value === "string"
    )
      target[leaf] = value;
  }
  return result;
}
