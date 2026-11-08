import type { ContentRecord } from "./config";
// The same links shipped in the original database seed.
export const socialDefaults: ContentRecord[] = [
  ["Discord", "https://discord.gg/Xgzv2ChtQt"],
  ["Telegram", "https://t.me/tgamaterasu"],
  ["YouTube", "https://www.youtube.com/@Catharsis_Dota"],
  ["TikTok", "https://www.tiktok.com/@catharsis_dota"],
  ["Twitch", "https://www.twitch.tv/catharsis_dota"],
  ["Contact", "mailto:dmytro.tarnavskyi.pro@gmail.com"],
].map(([name, url], index) => ({
  id: -100 - index,
  kind: "settings",
  data: { name, url },
  visible: true,
  sortOrder: index,
  updatedAt: "",
}));
