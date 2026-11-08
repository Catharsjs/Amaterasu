import { notFound } from "next/navigation";
import { publishedRecord } from "../../../lib/cms/published-record";
import { readRoster } from "../../../lib/cms/content-model";
import MemberPageClient from "../../../team/member-page-client";
export const dynamic = "force-dynamic";
export default async function PantheonMemberPage({
  params,
}: {
  params: Promise<{ id: string; memberId: string }>;
}) {
  const { id, memberId } = await params;
  const record = await publishedRecord("pantheon", id);
  if (!record) notFound();
  const member = readRoster(record.data.rosterJson).find((row) => row.id === memberId);
  if (!member) notFound();
  return (
    <MemberPageClient member={member} context={String(record.data.name || "")} back="/pantheon" />
  );
}
