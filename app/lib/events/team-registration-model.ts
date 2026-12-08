import type { RegistrationPlayer } from "../../../db/schema";
import {
  emailPattern,
  namePattern,
  nicknamePattern,
  normalizeEmail,
  normalizeName,
} from "../auth-validation";
import { RegistrationError } from "./registration-model";
export function teamDraftInput(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new RegistrationError("invalid");
  const body = value as Record<string, unknown>;
  const teamName = typeof body.teamName === "string" ? body.teamName.trim() : "";
  if (teamName.length < 2 || teamName.length > 60 || /[\u0000-\u001f\u007f]/.test(teamName))
    throw new RegistrationError("invalid");
  const logoUrl = registrationImageUrl(body.logoUrl);
  if (!logoUrl) throw new RegistrationError("logo");
  if (!Array.isArray(body.invitations) || body.invitations.length > 6)
    throw new RegistrationError("invalid");
  const invitations = body.invitations.map((value) => {
    if (!value || typeof value !== "object") throw new RegistrationError("invalid");
    const entry = value as Record<string, unknown>;
    const email = typeof entry.email === "string" ? normalizeEmail(entry.email) : "";
    if (
      email.length > 254 ||
      !emailPattern.test(email) ||
      !Number.isSafeInteger(entry.slot) ||
      Number(entry.slot) < 0 ||
      Number(entry.slot) > 6
    )
      throw new RegistrationError("invalid");
    return { email, slot: Number(entry.slot) };
  });
  if (new Set(invitations.map((row) => row.email)).size !== invitations.length)
    throw new RegistrationError("duplicateEmail");
  if (new Set(invitations.map((row) => row.slot)).size !== invitations.length)
    throw new RegistrationError("invalid");
  return { teamName, logoUrl, invitations };
}

export type TeamRegistrationInput = {
  action: "team" | "solo";
  teamName: string;
  logoUrl: string;
  sourceTeamId?: number;
  players: RegistrationPlayer[];
  acceptedRules: boolean;
  lockedConsent?: boolean;
  rulesHash?: string;
};
export const emptyRegistrationPlayer = (): RegistrationPlayer => ({
  firstName: "",
  nickname: "",
  lastName: "",
  email: "",
  discord: "",
  telegram: "",
  photoUrl: "",
});
export const registrationPlayerHasData = (player: RegistrationPlayer) =>
  Object.values(player).some((value) => value.trim() !== "");
export function registrationImageUrl(value: unknown): string {
  if (value === "" || value === undefined) return "";
  if (typeof value !== "string" || value.length > 2048) throw new RegistrationError("invalid");
  if (/^\/api\/media\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(value)) return value;
  // Only display external images; never fetch submitted URLs on the server.
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    /* Invalid URL. */
  }
  throw new RegistrationError("invalid");
}
export function registrationPlayer(value: unknown): RegistrationPlayer {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new RegistrationError("invalid");
  const input = value as Record<string, unknown>;
  const text = (key: string, max: number) => {
    const value = input[key];
    if (
      typeof value !== "string" ||
      value.trim().length > max ||
      /[\u0000-\u001f\u007f]/.test(value)
    )
      throw new RegistrationError("invalid");
    return value.trim();
  };
  const firstName = normalizeName(text("firstName", 30));
  const lastName = normalizeName(text("lastName", 30));
  const nickname = text("nickname", 24);
  const email = normalizeEmail(text("email", 254));
  const discord = text("discord", 100);
  const telegram = text("telegram", 100);
  if (
    !namePattern.test(firstName) ||
    !namePattern.test(lastName) ||
    !nicknamePattern.test(nickname) ||
    !emailPattern.test(email) ||
    discord.length < 2 ||
    telegram.length < 2
  )
    throw new RegistrationError("invalid");
  return {
    firstName,
    nickname,
    lastName,
    email,
    discord,
    telegram,
    photoUrl: registrationImageUrl(input.photoUrl),
  };
}
export function teamRegistrationInput(value: unknown): TeamRegistrationInput {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new RegistrationError("invalid");
  const body = value as Record<string, unknown>;
  if (
    body.action === "team" &&
    body.acceptedRules === true &&
    Number.isSafeInteger(body.sourceTeamId) &&
    Number(body.sourceTeamId) > 0 &&
    body.players === undefined
  )
    return {
      action: "team",
      sourceTeamId: Number(body.sourceTeamId),
      acceptedRules: true,
      lockedConsent: body.lockedConsent === true,
      rulesHash: typeof body.rulesHash === "string" ? body.rulesHash : undefined,
      teamName: "",
      logoUrl: "",
      players: [],
    };

  if (
    body.acceptedRules !== true ||
    !["team", "solo"].includes(String(body.action)) ||
    !Array.isArray(body.players)
  )
    throw new RegistrationError("invalid");
  const action = body.action as "team" | "solo";
  if (
    action === "team"
      ? body.players.length < 5 || body.players.length > 7
      : body.players.length !== 1
  )
    throw new RegistrationError("invalid");
  const players = body.players.map(registrationPlayer);
  if (
    new Set(players.map((p) => p.email)).size !== players.length ||
    new Set(players.map((p) => p.nickname.toLowerCase())).size !== players.length
  )
    throw new RegistrationError("invalid");
  const teamName = typeof body.teamName === "string" ? body.teamName.trim() : "";
  const logoUrl = registrationImageUrl(body.logoUrl);
  if (action === "team" && !logoUrl) throw new RegistrationError("logo");
  if (
    action === "team" &&
    (teamName.length < 2 || teamName.length > 60 || /[\u0000-\u001f\u007f]/.test(teamName))
  )
    throw new RegistrationError("invalid");
  if (
    body.sourceTeamId !== undefined &&
    (!Number.isSafeInteger(body.sourceTeamId) || Number(body.sourceTeamId) < 1)
  )
    throw new RegistrationError("invalid");
  return {
    action,
    teamName,
    logoUrl,
    players,
    acceptedRules: true,
    ...(body.sourceTeamId ? { sourceTeamId: Number(body.sourceTeamId) } : {}),
  };
}
