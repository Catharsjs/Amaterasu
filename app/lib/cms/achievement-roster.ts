import type { Member } from "./content-model";
import { safeUrl } from "./config";
import { namePattern, normalizeName } from "../auth-validation";

export function parseAchievementName(value: string) {
  const match = /^\s*(.*?)\s*["“«](.*?)["”»]\s*(.*?)\s*$/.exec(value);
  if (match)
    return { firstName: match[1].trim(), nickname: match[2].trim(), lastName: match[3].trim() };
  const parts = value.trim().split(/\s+/);
  if (parts.length >= 3 && !/["“”«»]/.test(value))
    return {
      firstName: parts[0],
      nickname: parts.slice(1, -1).join(" "),
      lastName: parts.at(-1)!,
    };
  return { firstName: value.trim(), nickname: "", lastName: "" };
}

function emptyMember(index: number): Member {
  return {
    id: `player-${index + 1}`,
    firstName: "",
    nickname: "",
    lastName: "",
    imageUrl: "",
    bioUk: "",
    bioEn: "",
    roleUk: "Гравець",
    roleEn: "Player",
  };
}
export function achievementPlayers(members: Member[]): Member[] {
  return members
    .filter(
      (row) =>
        row.id !== "coach" &&
        !/coach/i.test(String(row.roleEn || "")) &&
        !/тренер/i.test(String(row.roleUk || "")),
    )
    .slice(0, 5);
}
export function achievementSlots(value: unknown): Member[] {
  let members: Member[] = [];
  try {
    const parsed = JSON.parse(typeof value === "string" ? value : "[]");
    if (Array.isArray(parsed))
      members = parsed.filter(
        (row) => row && typeof row === "object" && typeof row.id === "string",
      );
  } catch {}
  const players = achievementPlayers(members);
  const usedIds = new Set(members.map((member) => member.id));
  return Array.from({ length: 5 }, (_, index) => {
    const existing = players[index],
      fallback = emptyMember(index);
    if (!existing) {
      while (usedIds.has(fallback.id)) fallback.id += "-new";
      usedIds.add(fallback.id);
    }
    return { ...fallback, ...existing, roleUk: "Гравець", roleEn: "Player" };
  });
}
export function missingMemberFields(member: Member, allowPreviewImages = false) {
  const missing: string[] = [];
  if (!namePattern.test(normalizeName(member.firstName))) missing.push("ім’я");
  if (!String(member.nickname || "").trim()) missing.push("нікнейм");
  if (!namePattern.test(normalizeName(member.lastName))) missing.push("прізвище");
  const image = String(member.imageUrl || "");
  const validImage = /^data:image\/(png|jpeg|webp);base64,/.test(image)
    ? allowPreviewImages
    : /^(https?:\/\/|\/(?!\/))/.test(image) && safeUrl(image);
  if (image && !validImage) missing.push("фотографію");
  return missing;
}
export function achievementRosterValue(slots: Member[]) {
  return JSON.stringify(achievementPlayers(slots));
}
export function achievementRosterIssues(value: unknown, allowPreviewImages = false) {
  return achievementSlots(value).flatMap((member, index) => {
    const missing = missingMemberFields(member, allowPreviewImages);
    if (!missing.length) return [];
    return [`Заповніть картку гравця №${index + 1}: ${missing.join(", ")}.`];
  });
}
