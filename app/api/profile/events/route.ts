import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { eventRegistrations, eventTeams, siteContent } from "../../../../db/schema";
import { getCurrentUser } from "../../../lib/auth";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ error: "Потрібно увійти." }, { status: 401 });
    const rows = await getDb()
      .select({ entry: eventRegistrations, teamName: eventTeams.name, current: siteContent })
      .from(eventRegistrations)
      .leftJoin(eventTeams, eq(eventTeams.id, eventRegistrations.teamId))
      .leftJoin(siteContent, eq(siteContent.id, eventRegistrations.eventId))
      .where(eq(eventRegistrations.userId, user.id))
      .orderBy(desc(eventRegistrations.acceptedAt));
    return Response.json(
      {
        events: rows.map(({ entry, teamName, current }) => ({
          id: entry.id,
          eventKey: entry.eventKey,
          name: String(entry.eventSnapshot.name || ""),
          nameEn: String(entry.eventSnapshot.nameEn || entry.eventSnapshot.name || ""),
          startDate: String(entry.eventSnapshot.startDate || ""),
          dateMode: String(entry.eventSnapshot.dateMode || "scheduled"),
          mode: entry.mode,
          teamName,
          submittedBy: entry.playerSnapshot.submittedBy,
          acceptedAt: entry.acceptedAt,
          status: String(current?.data.status || entry.eventSnapshot.status || ""),
          public: Boolean(current?.visible),
        })),
      },
      { headers: { "Cache-Control": "no-store", Vary: "Cookie" } },
    );
  } catch {
    return Response.json({ error: "Історія турнірів тимчасово недоступна." }, { status: 503 });
  }
}
