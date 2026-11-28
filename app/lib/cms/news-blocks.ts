import { newsMediaSource } from "./news-media";

export const newsBlockTypes = ["image", "image-text-right", "image-text-left", "text"] as const;
export type NewsBlockType = (typeof newsBlockTypes)[number];
export type NewsBlock = {
  id: string;
  type: NewsBlockType;
  text: string;
  imageUrl: string;
  mediaType?: "image" | "video";
  allowSeeking?: boolean;
  mediaTitle?: string;
  mediaCaption?: string;
  alt: string;
  width: number;
  height: number;
};
export type NewsDocument = { intro: string; blocks: NewsBlock[] };
const prefix = "<!-- amaterasu-news:v1 -->\n";

export function readNewsDocument(value: string): NewsDocument {
  if (!value.startsWith(prefix)) return { intro: value, blocks: [] };
  try {
    const data = JSON.parse(value.slice(prefix.length));
    if (typeof data.intro === "string" && Array.isArray(data.blocks)) return data;
  } catch {
    /* Malformed documents are rejected when saving. */
  }
  return { intro: "", blocks: [] };
}
export function writeNewsDocument(document: NewsDocument) {
  return document.blocks.length ? prefix + JSON.stringify(document) : document.intro;
}
export function newsDocumentText(value: string) {
  const document = readNewsDocument(value);
  return [
    document.intro,
    ...document.blocks
      .filter((block) => block && typeof block.text === "string")
      .map((block) => block.text),
  ]
    .filter(Boolean)
    .join("\n\n");
}
export function validNewsImageSize(width: number, height: number) {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width >= 320 &&
    height >= 320 &&
    width <= 3840 &&
    height <= 3840 &&
    width / height >= 1 / 3 &&
    width / height <= 3
  );
}
export function validNewsVideoSize(width: number, height: number) {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    Math.min(width, height) >= 720 &&
    Math.max(width, height) >= 1280 &&
    Math.min(width, height) <= 2160 &&
    Math.max(width, height) <= 3840 &&
    width / height >= 1 / 3 &&
    width / height <= 3
  );
}
export function validNewsMediaSize(width: number, height: number, video = false) {
  return video ? validNewsVideoSize(width, height) : validNewsImageSize(width, height);
}
export function newsDocumentIssues(value: string, preview = false): string[] {
  if (!value.startsWith(prefix)) return [];
  const document = readNewsDocument(value);
  if (!document.intro.trim() || document.blocks.length > 20)
    return ["Додайте опис новини. Максимум — 20 додаткових блоків."];
  const ids = new Set<string>();
  for (const block of document.blocks) {
    if (
      !block ||
      typeof block !== "object" ||
      !newsBlockTypes.includes(block.type) ||
      typeof block.id !== "string" ||
      !block.id ||
      ids.has(block.id) ||
      typeof block.text !== "string" ||
      typeof block.alt !== "string" ||
      block.alt.length > 300 ||
      (block.mediaType !== undefined && !["image", "video"].includes(block.mediaType)) ||
      (block.allowSeeking !== undefined && typeof block.allowSeeking !== "boolean")
    )
      return ["Перевірте блоки новини."];
    ids.add(block.id);
    for (const [key, limit] of [
      ["mediaTitle", 200],
      ["mediaCaption", 500],
    ] as const) {
      const text = block[key];
      if (text !== undefined && (typeof text !== "string" || text.length > limit))
        return [
          key === "mediaTitle"
            ? "Заголовок зображення/відео: максимум 200 символів."
            : "Підпис зображення/відео: максимум 500 символів.",
        ];
    }
    if (block.type !== "image" && !block.text.trim())
      return ["Заповніть текст у кожному текстовому блоці."];
    if (
      block.type !== "text" &&
      (!validNewsMediaSize(block.width, block.height, block.mediaType === "video") ||
        typeof block.imageUrl !== "string" ||
        !block.imageUrl ||
        !newsMediaSource(block.imageUrl, block.mediaType === "video", preview))
    )
      return [
        "Додайте зображення або відео до кожного блоку. Допустимі пропорції — від 1:3 до 3:1.",
      ];
  }
  return [];
}
