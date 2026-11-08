import { notFound } from "next/navigation";
import { publishedRecord } from "../../lib/cms/published-record";
import MemberPageClient from "../member-page-client";
export const dynamic = "force-dynamic";
export default async function TeamMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = await publishedRecord("team", id);
  if (!record) notFound();
  const member = Object.fromEntries(
    Object.entries(record.data).filter(([, value]) => typeof value === "string"),
  ) as Record<string, string>;
  return <MemberPageClient member={member} />;
}
