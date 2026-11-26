import { imageSource } from "./content-model";
import { safeUrl, type ContentRecord } from "./config";
import { sliderGeometry } from "./partner-slider";
export const sliderLayoutKind = "partner-slider";
export type SliderSlot =
  | { type: "auto" }
  | { type: "empty" }
  | { type: "partner"; partnerId: number }
  | { type: "custom"; imageUrl: string; name: string; url: string };
export type SliderItem = { key: string; name: string; imageUrl: string; url: string };
export type SliderEditPreview = {
  slots: SliderSlot[];
  records: ContentRecord[];
  selected: number;
  hidden?: boolean;
};
export function publishedSliderSlots(data: ContentRecord["data"] | undefined): SliderSlot[] {
  if (!data) return defaultSliderSlots();
  return readSliderSlots(
    data.publishedSlotsJson ?? (data.publish === undefined ? data.slotsJson : undefined),
  );
}
export function publicSliderRecord(record: ContentRecord): ContentRecord {
  return record.kind === sliderLayoutKind
    ? { ...record, data: { slotsJson: JSON.stringify(publishedSliderSlots(record.data)) } }
    : record;
}
export function defaultSliderSlots(): SliderSlot[] {
  return Array.from({ length: sliderGeometry.slots }, () => ({ type: "auto" }));
}
export function sliderPartners(records: ContentRecord[]) {
  return records
    .filter(
      (row) =>
        row.kind === "sponsors" &&
        row.visible &&
        row.data.header === true &&
        imageSource(String(row.data.sliderImageUrl || "")),
    )
    .sort((a, b) => a.sortOrder - b.sortOrder || Math.abs(a.id) - Math.abs(b.id));
}
export function validateSliderSlots(
  value: unknown,
  partners: ContentRecord[],
  preview = false,
): SliderSlot[] {
  if (!Array.isArray(value) || value.length !== sliderGeometry.slots)
    throw new Error("Слайдер має містити 6 слотів.");
  const eligible = sliderPartners(partners);
  return value.map((slot, index) => {
    if (!slot || typeof slot !== "object") throw new Error(`Перевірте слот №${index + 1}.`);
    if (slot.type === "auto" || slot.type === "empty") return { type: slot.type };
    if (slot.type === "partner") {
      if (
        !Number.isSafeInteger(slot.partnerId) ||
        !eligible.some((row) => row.id === slot.partnerId)
      )
        throw new Error(`Слот №${index + 1}: оберіть загальнодоступного партнера зі слайдером.`);
      return { type: "partner", partnerId: slot.partnerId };
    }
    if (
      slot.type !== "custom" ||
      typeof slot.imageUrl !== "string" ||
      !imageSource(slot.imageUrl) ||
      (!preview && !safeUrl(slot.imageUrl)) ||
      slot.imageUrl.length > (preview ? 7000000 : 2000)
    )
      throw new Error(`Слот №${index + 1}: оберіть коректне зображення.`);
    if (typeof slot.name !== "string" || !slot.name.trim() || slot.name.length > 100)
      throw new Error(`Слот №${index + 1}: вкажіть підпис зображення до 100 символів.`);
    if (
      typeof slot.url !== "string" ||
      slot.url.length > 2000 ||
      (slot.url && !/^(https?:\/\/|\/(?!\/))/.test(slot.url)) ||
      !safeUrl(slot.url)
    )
      throw new Error(`Слот №${index + 1}: перевірте посилання.`);
    return {
      type: "custom",
      imageUrl: slot.imageUrl,
      name: slot.name.trim(),
      url: slot.url.trim(),
    };
  });
}
export function readSliderSlots(value: unknown): SliderSlot[] {
  try {
    const slots = JSON.parse(typeof value === "string" ? value : "[]");
    if (!Array.isArray(slots) || slots.length !== sliderGeometry.slots) return defaultSliderSlots();
    return slots.map((slot) => {
      if (slot?.type === "auto" || slot?.type === "empty") return { type: slot.type };
      if (slot?.type === "partner" && Number.isSafeInteger(slot.partnerId))
        return { type: "partner", partnerId: slot.partnerId };
      if (
        slot?.type === "custom" &&
        [slot.name, slot.imageUrl, slot.url].every((value) => typeof value === "string")
      )
        return { type: "custom", name: slot.name, imageUrl: slot.imageUrl, url: slot.url };
      return { type: "auto" };
    });
  } catch {
    return defaultSliderSlots();
  }
}
export function resolveSliderItems(
  slots: SliderSlot[],
  records: ContentRecord[],
): (SliderItem | null)[] {
  const partners = sliderPartners(records);
  const item = (partner: ContentRecord): SliderItem => ({
    key: `partner:${partner.id}`,
    name: String(partner.data.name || ""),
    imageUrl: String(partner.data.sliderImageUrl),
    url: String(partner.data.url || ""),
  });
  return slots.map((slot, index) => {
    if (slot.type === "auto")
      return partners.length ? item(partners[index % partners.length]) : null;
    if (slot.type === "partner") {
      const partner = partners.find((row) => row.id === slot.partnerId);
      return partner ? item(partner) : null;
    }
    if (slot.type === "custom" && imageSource(slot.imageUrl))
      return {
        key: `custom:${index}`,
        name: String(slot.name || ""),
        imageUrl: slot.imageUrl,
        url: safeUrl(slot.url) ? slot.url : "",
      };
    return null;
  });
}
export function sliderSequence(slots: SliderSlot[], records: ContentRecord[]) {
  return resolveSliderItems(slots.slice(0, sliderGeometry.slots), records);
}
