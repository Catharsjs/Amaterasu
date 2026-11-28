import { safeUrl } from "./config";

export const newsImageTypes = ["image/jpeg", "image/png", "image/webp"];
export const newsVideoTypes = ["video/mp4", "video/webm"];
export const newsImageLimit = 10 * 1024 * 1024;
export const newsVideoLimit = 50 * 1024 * 1024;

// Use a new cache key for existing uploads previously served without a length.
// External URLs and temporary previews must remain untouched.
export function newsVideoPlaybackUrl(value: string) {
  return /^\/api\/media\/[a-f0-9-]{36}\.(mp4|webm)$/.test(value) ? `${value}?delivery=2` : value;
}

export function newsMediaSource(value: string, video = false, preview = false) {
  if (preview && /^blob:https?:\/\/[^/]+\/[a-f0-9-]+$/i.test(value)) return value;
  if (/^(https?:\/\/|\/(?!\/))/.test(value) && safeUrl(value)) return value;
  const inline = video
    ? /^data:video\/(mp4|webm);base64,[A-Za-z0-9+/=]+$/
    : /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  return preview && inline.test(value) ? value : "";
}
