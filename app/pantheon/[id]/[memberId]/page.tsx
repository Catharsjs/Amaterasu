import { notFound } from "next/navigation";
import { publishedRecord } from "../../../lib/cms/published-record";
import { readRoster } from "../../../lib/cms/content-model";
import MemberPageClient from "../../../team/member-page-client";
import { eventWinnerData } from "../../../lib/cms/event-winners";
export const dynamic = "force-dynamic";
export default async function PantheonMemberPage({
  params,
}: {
  params: Promise<{ id: string; memberId: string }>;
}) {
  const { id, memberId } = await params;
  const fromEvent = id.startsWith("event-");
  const record = await publishedRecord(
    fromEvent ? "events" : "pantheon",
    fromEvent ? id.slice(6) : id,
  );
  if (!record) notFound();
  const data = fromEvent
    ? eventWinnerData({ ...record, updatedAt: String(record.updatedAt) })
    : record.data;
  if (!data) notFound();
  const member = readRoster(data.rosterJson).find((row) => row.id === memberId);
  if (!member) notFound();
  return (
    <MemberPageClient
      member={member}
      context={String(data.name || "")}
      back={fromEvent ? `/events/${record.id}` : "/pantheon"}
    />
  );
}
