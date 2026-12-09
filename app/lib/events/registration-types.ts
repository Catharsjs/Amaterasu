import type { EventPlayerSnapshot } from "../../../db/schema";
export type PublicEventPlayer = {
  id: number;
  nickname: string;
  gameNickname: string;
  playerRole: string;
  reserve?: boolean;
  photoUrl?: string;
};
export type PublicEventTeam = {
  id: number;
  name: string;
  logoUrl?: string;
  rosterSize: number;
  members: PublicEventPlayer[];
};
export type PublicEventRegistrations = {
  nextCursor?: string | null;
  rulesHash?: string;
  solo: PublicEventPlayer[];
  teams: PublicEventTeam[];
  mine: {
    id: number;
    mode: "solo" | "team";
    teamId: number | null;
    captain: boolean;
    snapshot: EventPlayerSnapshot;
  } | null;
  application?: { id: number; name: string; status: string } | null;
  viewer: {
    id: number;
    publicId: string;
    nickname: string;
    firstName: string;
    lastName: string;
    email: string;
    profileReady: boolean;
  } | null;
};
