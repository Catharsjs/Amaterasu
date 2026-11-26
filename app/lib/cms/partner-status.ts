const labels: Record<string, { uk: string; en: string }> = {
  general: { uk: "Генеральний партнер", en: "General partner" },
  official: { uk: "Офіційний партнер", en: "Official partner" },
  technical: { uk: "Технічний партнер", en: "Technical partner" },
  information: { uk: "Інформаційний партнер", en: "Media partner" },
  media: { uk: "Медіа партнер", en: "Media partner" },
};
export function partnerStatusLabel(status: unknown, language: "uk" | "en") {
  return typeof status === "string" && Object.hasOwn(labels, status)
    ? labels[status][language]
    : "";
}
