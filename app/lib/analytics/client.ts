import { visitorPattern } from "./model";

export function analyticsVisitor(): string | null {
  if (typeof window === "undefined" || navigator.doNotTrack === "1") return null;
  try {
    const key = "amaterasu-analytics-visitor";
    const stored = localStorage.getItem(key);
    if (stored && visitorPattern.test(stored)) return stored;
    const id = crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return null;
  }
}
