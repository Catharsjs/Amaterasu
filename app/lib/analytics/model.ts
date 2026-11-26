export type AnalyticsPeriod = "30" | "90" | "all";
export const analyticsPeriod = (value: unknown): AnalyticsPeriod | null =>
  value === "30" || value === "90" || value === "all" ? value : null;
export const visitorPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function analyticsPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 240) return null;
  return /^(?:\/|\/(?:news|events|partners|about|pantheon)|\/events\/[1-9]\d*(?:\/register)?|\/news\/[a-zA-Z0-9_-]+|\/(?:pantheon|team)\/[a-zA-Z0-9_-]+)$/.test(
    value,
  )
    ? value
    : null;
}
export type AnalyticsStats = {
  period: AnalyticsPeriod;
  registeredUsers: number;
  verifiedUsers: number;
  newUsers: number;
  events: number;
  activeParticipants: number;
  newParticipants: number;
  returningParticipants: number;
  registrations: number;
  teams: number;
  visitors: number;
  views: number;
  eventVisitors: number;
  registrationVisitors: number;
  convertedVisitors: number;
  trackingSince: string | null;
  trend: { date: string; users: number; registrations: number; views: number }[];
  eventRows: {
    id: number;
    name: string;
    status: string;
    visible: boolean;
    players: number;
    occupied: number;
    teams: number;
    capacity: number;
    views: number;
  }[];
  popular: { path: string; title: string; views: number; visitors: number }[];
};
export const percentage = (part: number, total: number) =>
  total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
