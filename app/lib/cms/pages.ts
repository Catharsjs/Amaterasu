import defaults from "./page-defaults.json";
import { collections, type Field } from "./config";
export function flatten(value: unknown, prefix = "", result: Record<string, string> = {}) {
  if (typeof value === "string") result[prefix] = value;
  else if (value && typeof value === "object")
    for (const [key, child] of Object.entries(value))
      flatten(child, prefix ? `${prefix}.${key}` : key, result);
  return result;
}
export const pageDefaults: Record<string, Record<string, string>> = {};
// Keep page translations in the same collection model as other editable content.
for (const [page, languages] of Object.entries(defaults))
  for (const [lang, copy] of Object.entries(languages)) {
    const kind = `page-${page}-${lang}`;
    pageDefaults[kind] = flatten(copy);
    collections[kind] = {
      label: `${({ home: "Головна", events: "Події", partners: "Партнери", about: "Про нас", pantheon: "Пантеон" } as Record<string, string>)[page]} / ${lang.toUpperCase()}`,
      fields: Object.keys(pageDefaults[kind]).map(
        (key) => ({ key, label: key, type: "textarea" }) as Field,
      ),
    };
  }
export { collections };
