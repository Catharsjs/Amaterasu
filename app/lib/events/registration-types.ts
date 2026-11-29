import type { EventPlayerSnapshot } from "../../../db/schema";
export type PublicEventPlayer = {
  id: number;
  nickname: string;
  gameNickname: string;
  playerRole: string;
};
export type PublicEventTeam = {
  id: number;
  name: string;
  rosterSize: number;
  members: PublicEventPlayer[];
};
export type PublicEventRegistrations = {
  solo: PublicEventPlayer[];
  teams: PublicEventTeam[];
  mine: {
    id: number;
    mode: "solo" | "team";
    teamId: number | null;
    captain: boolean;
    snapshot: EventPlayerSnapshot;
  } | null;
  viewer: { id: number; publicId: string; nickname: string; profileReady: boolean } | null;
};
