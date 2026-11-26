import { sql, type SQL } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  users,
  siteContent,
  eventRegistrations,
  eventTeams,
  siteAnalytics,
  newsPosts,
} from "../../../db/schema";
import { withEventStageStatus } from "../../lib/cms/event-winners";
import { registrationSettings } from "../../lib/events/registration-model";
import type { AnalyticsPeriod, AnalyticsStats } from "../../lib/analytics/model";
export type { AnalyticsStats } from "../../lib/analytics/model";

async function query<T>(statement: SQL): Promise<T[]> {
  const result = await getDb().execute(statement);
  return (Array.isArray(result) ? result : (result as unknown as { rows: T[] }).rows) as T[];
}

export async function readAnalytics(
  period: AnalyticsPeriod = "30",
  now = new Date(),
): Promise<AnalyticsStats> {
  const since = new Date(
    period === "all" ? 0 : now.getTime() - Number(period) * 86400000,
  ).toISOString();
  const until = now.toISOString();
  const bucket = period === "all" ? "month" : "day";
  const [accounts, participation, teamCounts, traffic, trendRows, events, popular] =
    await Promise.all([
      query<{ registeredUsers: number; verifiedUsers: number; newUsers: number }>(sql`
      select count(*)::int as "registeredUsers",
        count(*) filter (where email_verified)::int as "verifiedUsers",
        count(*) filter (where created_at >= ${since}::timestamptz)::int as "newUsers"
      from ${users} where created_at <= ${until}::timestamptz`),
      query<{
        activeParticipants: number;
        newParticipants: number;
        returningParticipants: number;
        registrations: number;
      }>(sql`
      with people as (
        select user_id, min(accepted_at) as first_entry, count(distinct event_key) as events,
          bool_or(accepted_at >= ${since}::timestamptz) as active
        from ${eventRegistrations} where user_id is not null and accepted_at <= ${until}::timestamptz group by user_id
      ) select count(*) filter (where active)::int as "activeParticipants",
        count(*) filter (where active and first_entry >= ${since}::timestamptz)::int as "newParticipants",
        count(*) filter (where active and events >= 2)::int as "returningParticipants",
        (select count(*)::int from ${eventRegistrations} where accepted_at between ${since}::timestamptz and ${until}::timestamptz) as registrations
      from people`),
      query<{ teams: number }>(
        sql`select count(*)::int as teams from ${eventTeams} where created_at between ${since}::timestamptz and ${until}::timestamptz`,
      ),
      query<{
        visitors: number;
        views: number;
        eventVisitors: number;
        registrationVisitors: number;
        convertedVisitors: number;
        trackingSince: string | null;
      }>(sql`
      with selected as (select * from ${siteAnalytics} where created_at between ${since}::timestamptz and ${until}::timestamptz),
      viewers as (select visitor_id, path, min(created_at) as first_view from selected where kind = 'page_view' and path ~ '^/events/[1-9][0-9]*$' group by visitor_id, path)
      select (select count(distinct visitor_id)::int from selected where kind = 'page_view') as visitors,
        (select count(*)::int from selected where kind = 'page_view') as views,
        (select count(*)::int from viewers) as "eventVisitors",
        (select count(*)::int from viewers v where exists (select 1 from selected s where s.visitor_id = v.visitor_id and s.path = v.path || '/register' and s.kind = 'page_view' and s.created_at >= v.first_view)) as "registrationVisitors",
        (select count(*)::int from viewers v where exists (select 1 from selected s where s.visitor_id = v.visitor_id and s.path = v.path and s.kind = 'registration_success' and s.created_at >= v.first_view and exists (select 1 from selected f where f.visitor_id = v.visitor_id and f.path = v.path || '/register' and f.kind = 'page_view' and f.created_at between v.first_view and s.created_at))) as "convertedVisitors",
        (select min(created_at)::text from ${siteAnalytics} where kind = 'page_view') as "trackingSince"`),
      query<AnalyticsStats["trend"][number]>(sql`
      select date, sum(users)::int as users, sum(registrations)::int as registrations, sum(views)::int as views from (
        select to_char(date_trunc(${bucket}, created_at at time zone 'Europe/Kyiv'), 'YYYY-MM-DD') as date, count(*) as users, 0 as registrations, 0 as views from ${users} where created_at between ${since}::timestamptz and ${until}::timestamptz group by 1
        union all select to_char(date_trunc(${bucket}, accepted_at at time zone 'Europe/Kyiv'), 'YYYY-MM-DD'), 0, count(*), 0 from ${eventRegistrations} where accepted_at between ${since}::timestamptz and ${until}::timestamptz group by 1
        union all select to_char(date_trunc(${bucket}, created_at at time zone 'Europe/Kyiv'), 'YYYY-MM-DD'), 0, 0, count(*) from ${siteAnalytics} where kind = 'page_view' and created_at between ${since}::timestamptz and ${until}::timestamptz group by 1
      ) series group by date order by date`),
      query<{
        id: number;
        data: Record<string, string | number | boolean>;
        visible: boolean;
        players: number;
        occupied: number;
        teams: number;
        views: number;
      }>(sql`
      select e.id, e.data, e.visible,
        coalesce(r.players, 0)::int as players, coalesce(o.occupied, 0)::int as occupied, coalesce(t.teams, 0)::int as teams, coalesce(v.views, 0)::int as views
      from ${siteContent} e
      left join (select event_key, count(*) as occupied from ${eventRegistrations} group by event_key) o on o.event_key = e.id
      left join (select event_key, count(*) as players from ${eventRegistrations} where accepted_at between ${since}::timestamptz and ${until}::timestamptz group by event_key) r on r.event_key = e.id
      left join (select event_key, count(*) as teams from ${eventTeams} where created_at between ${since}::timestamptz and ${until}::timestamptz group by event_key) t on t.event_key = e.id
      left join (select path, count(*) as views from ${siteAnalytics} where kind = 'page_view' and created_at between ${since}::timestamptz and ${until}::timestamptz group by path) v on v.path = '/events/' || e.id
      where e.kind = 'events' order by players desc, e.id desc`),
      query<AnalyticsStats["popular"][number]>(sql`
      select a.path, coalesce(max(n.title_uk), max(e.data->>'name'), a.path) as title,
        count(*)::int as views, count(distinct a.visitor_id)::int as visitors
      from ${siteAnalytics} a
      left join ${newsPosts} n on a.path = '/news/' || n.slug
      left join ${siteContent} e on e.kind = 'events' and a.path = '/events/' || e.id
      where a.kind = 'page_view' and a.created_at between ${since}::timestamptz and ${until}::timestamptz
        and (a.path ~ '^/events/[1-9][0-9]*$' or a.path ~ '^/news/[a-zA-Z0-9_-]+$')
      group by a.path order by views desc, a.path limit 10`),
    ]);
  const day = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Kyiv",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  const end = day(now);
  const first =
    period === "all" ? (trendRows[0]?.date ?? end).slice(0, 7) + "-01" : day(new Date(since));
  const trend: AnalyticsStats["trend"] = [];
  const byDate = new Map(trendRows.map((row) => [row.date, row]));
  const cursor = new Date(`${first}T00:00:00Z`);
  while (cursor.toISOString().slice(0, 10) <= end) {
    const date = cursor.toISOString().slice(0, 10);
    trend.push(byDate.get(date) ?? { date, users: 0, registrations: 0, views: 0 });
    if (bucket === "month") cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return {
    period,
    ...accounts[0],
    ...participation[0],
    ...teamCounts[0],
    ...traffic[0],
    events: events.length,
    trend,
    popular,
    eventRows: events.map((event) => {
      const data = withEventStageStatus(event.data);
      return {
        id: event.id,
        name: String(data.name || `#${event.id}`),
        status: String(data.status || "upcoming"),
        visible: event.visible,
        players: event.players,
        occupied: event.occupied,
        teams: event.teams,
        capacity:
          data.eventType === "pubstomp" || data.eventType === "event"
            ? 0
            : registrationSettings(data).maxParticipants,
        views: event.views,
      };
    }),
  };
}
