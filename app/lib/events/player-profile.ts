import type { RegistrationPlayer } from "../../../db/schema";
export type PlayerProfile = {
  firstName: string;
  lastName: string;
  nickname: string;
  email: string;
  photoUrl?: string;
  telegram?: string;
  discord?: string;
};
export function playerFromProfile(user: PlayerProfile): RegistrationPlayer {
  return {
    firstName: user.firstName,
    lastName: user.lastName,
    nickname: user.nickname,
    email: user.email.toLowerCase(),
    photoUrl: user.photoUrl || "",
    telegram: user.telegram || "",
    discord: user.discord || "",
  };
}
export const pendingPlayer = (email: string): RegistrationPlayer => ({
  firstName: "",
  lastName: "",
  nickname: "",
  email,
  photoUrl: "",
  telegram: "",
  discord: "",
});
export function firstJoined<
  T extends {
    member: { joinedAt: Date | null; createdAt: Date; id: number; status: string };
    account: unknown;
  },
>(rows: T[]) {
  return rows
    .filter((row) => row.member.status === "accepted" && row.account)
    .sort(
      (a, b) =>
        (a.member.joinedAt || a.member.createdAt).getTime() -
          (b.member.joinedAt || b.member.createdAt).getTime() || a.member.id - b.member.id,
    )[0];
}
