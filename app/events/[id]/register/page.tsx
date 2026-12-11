import { notFound } from "next/navigation";
import { publishedRecord } from "../../../lib/cms/published-record";
import EventRegistrationClient from "../../event-registration-client";
import { noIndex } from "../../../lib/seo";

export const metadata = { ...noIndex, title: "Реєстрація на подію — Amaterasu Esports" };
export const dynamic = "force-dynamic";
export default async function RegistrationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^-?[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();
  if (process.env.NODE_ENV === "development" && process.env.ADMIN_PREVIEW === "true")
    return <EventRegistrationClient key={id} id={Number(id)} localPreview />;
  const record = await publishedRecord("events", id);
  if (!record) notFound();
  return (
    <EventRegistrationClient
      key={id}
      id={record.id}
      initialRecord={{ ...record, updatedAt: record.updatedAt.toISOString() }}
    />
  );
}
