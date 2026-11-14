import { and, eq, ilike, inArray, ne } from "drizzle-orm";
import { getDb } from "../../../../../db";
import { eventRegistrations, gameProfiles, users } from "../../../../../db/schema";
import { getCurrentUser } from "../../../../lib/auth";
import { publishedRecord } from "../../../../lib/cms/published-record";
import { registrationSettings } from "../../../../lib/events/registration-model";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
    const { id } = await params;
    const event = await publishedRecord("events", id);
    if (!event) return Response.json({ error: "Подію не знайдено." }, { status: 404 });
    const game = registrationSettings(event.data).discipline;
    const query = (new URL(request.url).searchParams.get("q") || "").trim();
    const numeric = /^#?[1-9]\d*$/.test(query) ? Number(query.replace("#", "")) : null;
    if (
      !game ||
      query.length > 60 ||
      (query.length < 2 && !numeric) ||
      (numeric !== null && !Number.isSafeInteger(numeric))
    )
      return Response.json({ players: [] });
    const db = getDb();
    const rows = await db
      .select({ id: users.id, nickname: users.nickname, gameNickname: gameProfiles.nickname })
      .from(users)
      .leftJoin(gameProfiles, and(eq(gameProfiles.userId, users.id), eq(gameProfiles.game, game)))
      .where(
        and(
          eq(users.emailVerified, true),
          ne(users.firstName, ""),
          ne(users.lastName, ""),
          ne(users.nickname, ""),
          numeric
            ? eq(users.id, numeric)
            : ilike(users.nickname, `%${query.replace(/[\\%_]/g, "\\$&")}%`),
        ),
      )
      .limit(12);
    const registered = rows.length
      ? await db
          .select({ userId: eventRegistrations.userId })
          .from(eventRegistrations)
          .where(
            and(
              eq(eventRegistrations.eventKey, Number(id)),
              inArray(
                eventRegistrations.userId,
                rows.map((row) => row.id),
              ),
            ),
          )
      : [];
    return Response.json(
      {
        players: rows.map((row) => ({
          ...row,
          gameNickname: row.gameNickname || "",
          registered: registered.some((entry) => entry.userId === row.id),
        })),
      },
      { headers: { "Cache-Control": "no-store", Vary: "Cookie" } },
    );
  } catch {
    return Response.json({ error: "Пошук тимчасово недоступний." }, { status: 503 });
  }
}
