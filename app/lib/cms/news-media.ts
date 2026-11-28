import { safeUrl } from "./config";

export const newsImageTypes = ["image/jpeg", "image/png", "image/webp"];
export const newsVideoTypes = ["video/mp4", "video/webm"];
export const newsImageLimit = 5 * 1024 * 1024;
export const newsVideoLimit = 50 * 1024 * 1024;

export function newsMediaSource(value: string, video = false, preview = false) {
  if (preview && /^blob:https?:\/\/[^/]+\/[a-f0-9-]+$/i.test(value)) return value;
  if (/^(https?:\/\/|\/(?!\/))/.test(value) && safeUrl(value)) return value;
  const inline = video
    ? /^data:video\/(mp4|webm);base64,[A-Za-z0-9+/=]+$/
    : /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  return preview && inline.test(value) ? value : "";
}
