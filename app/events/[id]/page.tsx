import { notFound } from "next/navigation";
import { publishedRecord } from "../../lib/cms/published-record";
import EventDetailClient from "../event-detail-client";
import { eventMetadata } from "../../lib/content-seo";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return eventMetadata((await params).id);
}

export const dynamic = "force-dynamic";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const localPreview =
    process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true";
  if (!/^-?[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();
  if (localPreview) return <EventDetailClient key={id} id={Number(id)} localPreview />;
  const record = await publishedRecord("events", id);
  if (!record) notFound();
  return (
    <EventDetailClient
      key={id}
      id={record.id}
      initialRecord={{ ...record, updatedAt: record.updatedAt.toISOString() }}
    />
  );
}
