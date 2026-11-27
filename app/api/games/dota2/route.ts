import { readJsonBody, RequestBodyError } from "../../../lib/request-body";
import { getDb } from "../../../../db";
import { gameProfiles } from "../../../../db/schema";
import { getCurrentUser } from "../../../lib/auth";
import { hasValidRequestOrigin } from "../../../lib/request-origin";

function rankName(rankTier: number | null) {
  if (!rankTier) return "Без рейтингу";
  const medal = Math.floor(rankTier / 10);
  const star = rankTier % 10;
  const names: Record<number, string> = {
    1: "Herald",
    2: "Guardian",
    3: "Crusader",
    4: "Archon",
    5: "Legend",
    6: "Ancient",
    7: "Divine",
    8: "Immortal",
  };
  return medal === 8 ? "Immortal" : `${names[medal] || "Rank"} ${star || 1}`;
}

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Некоректне джерело запиту." }, { status: 403 });
  try {
    const identity = await getCurrentUser();
    if (!identity) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
    const body = await readJsonBody(request, 8192);
    const accountId = typeof body?.identifier === "string" ? body.identifier.trim() : "";
    if (!/^\d{5,12}$/.test(accountId))
      return Response.json({ error: "Вкажіть числовий OpenDota Account ID." }, { status: 400 });

    const [playerResponse, wlResponse] = await Promise.all([
      fetch(`https://api.opendota.com/api/players/${accountId}`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      }),
      fetch(`https://api.opendota.com/api/players/${accountId}/wl`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      }),
    ]);
    if (!playerResponse.ok || !wlResponse.ok)
      return Response.json(
        { error: "OpenDota не знайшла цей профіль або він закритий." },
        { status: 404 },
      );
    const player = (await playerResponse.json()) as {
      profile?: { personaname?: string; avatarfull?: string };
      rank_tier?: number;
      leaderboard_rank?: number;
    };
    const wl = (await wlResponse.json()) as { win?: number; lose?: number };
    if (!player.profile)
      return Response.json({ error: "Профіль Dota 2 не знайдено." }, { status: 404 });

    const now = new Date();
    const values = {
      userId: identity.id,
      game: "dota2" as const,
      externalId: accountId,
      nickname: player.profile.personaname || `Player ${accountId}`,
      avatarUrl: player.profile.avatarfull || "",
      rankLabel: rankName(player.rank_tier ?? null),
      rating: player.leaderboard_rank ?? null,
      matches: (wl.win || 0) + (wl.lose || 0),
      wins: wl.win || 0,
      losses: wl.lose || 0,
      extraJson: JSON.stringify({ rankTier: player.rank_tier || null }),
      syncedAt: now,
    };
    const db = await getDb();
    await db
      .insert(gameProfiles)
      .values(values)
      .onConflictDoUpdate({ target: [gameProfiles.userId, gameProfiles.game], set: values });
    return Response.json({ game: values });
  } catch (error) {
    if (error instanceof RequestBodyError) return error.response();
    return Response.json({ error: "Не вдалося отримати дані OpenDota." }, { status: 500 });
  }
}
