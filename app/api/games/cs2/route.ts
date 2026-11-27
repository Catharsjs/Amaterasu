import { readJsonBody, RequestBodyError } from "../../../lib/request-body";
import { getDb } from "../../../../db";
import { gameProfiles } from "../../../../db/schema";
import { getCurrentUser } from "../../../lib/auth";
import { hasValidRequestOrigin } from "../../../lib/request-origin";

type FaceitPlayer = {
  player_id: string;
  nickname: string;
  avatar?: string;
  games?: { cs2?: { skill_level?: number; faceit_elo?: number } };
};

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request))
    return Response.json({ error: "Некоректне джерело запиту." }, { status: 403 });
  try {
    const identity = await getCurrentUser();
    if (!identity) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
    const body = await readJsonBody(request, 8192);
    const nickname =
      typeof body?.identifier === "string" ? body.identifier.trim().slice(0, 40) : "";
    if (!nickname) return Response.json({ error: "Вкажіть нікнейм FACEIT." }, { status: 400 });
    const apiKey = process.env.FACEIT_API_KEY;
    if (!apiKey)
      return Response.json(
        {
          error:
            "Інтеграція FACEIT уже підготовлена, але власнику сайту ще потрібно активувати серверний API-ключ.",
        },
        { status: 503 },
      );

    const headers = { Authorization: `Bearer ${apiKey}`, accept: "application/json" };
    const playerResponse = await fetch(
      `https://open.faceit.com/data/v4/players?nickname=${encodeURIComponent(nickname)}&game=cs2`,
      { headers, signal: AbortSignal.timeout(10000) },
    );
    if (!playerResponse.ok)
      return Response.json({ error: "Гравця FACEIT не знайдено." }, { status: 404 });
    const player = (await playerResponse.json()) as FaceitPlayer;
    const statsResponse = await fetch(
      `https://open.faceit.com/data/v4/players/${player.player_id}/stats/cs2`,
      { headers, signal: AbortSignal.timeout(10000) },
    );
    const stats = statsResponse.ok
      ? ((await statsResponse.json()) as { lifetime?: Record<string, string> })
      : {};
    const lifetime = stats.lifetime || {};
    const matches = Number(lifetime.Matches || 0);
    const wins = Number(lifetime.Wins || 0);
    const now = new Date();
    const values = {
      userId: identity.id,
      game: "cs2" as const,
      externalId: player.player_id,
      nickname: player.nickname,
      avatarUrl: player.avatar || "",
      rankLabel: `FACEIT Level ${player.games?.cs2?.skill_level || "—"}`,
      rating: player.games?.cs2?.faceit_elo || null,
      matches,
      wins,
      losses: Math.max(0, matches - wins),
      extraJson: JSON.stringify({
        kd: lifetime["Average K/D Ratio"] || null,
        headshots: lifetime["Average Headshots %"] || null,
      }),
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
    return Response.json({ error: "Не вдалося отримати дані FACEIT." }, { status: 500 });
  }
}
