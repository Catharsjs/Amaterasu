import { notFound } from "next/navigation";
import { publishedRecord } from "../../../lib/cms/published-record";
import EventDetailClient from "../../event-detail-client";
import { eventMetadata } from "../../../lib/content-seo";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return eventMetadata((await params).id, true);
}
export const dynamic = "force-dynamic";
export default async function RegulationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^-?[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();
  if (process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true")
    return <EventDetailClient key={id} id={Number(id)} localPreview initialTab="regulations" />;
  const record = await publishedRecord("events", id);
  if (!record) notFound();
  return (
    <EventDetailClient
      key={id}
      id={record.id}
      initialRecord={{ ...record, updatedAt: record.updatedAt.toISOString() }}
      initialTab="regulations"
    />
  );
}
