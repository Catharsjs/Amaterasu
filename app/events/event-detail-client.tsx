"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { useLanguage } from "../use-language";
import { readPreviewPublishedRecords } from "../admin/draft-session";
import type { ContentRecord } from "../lib/cms/config";
import { EventDetailContent } from "./event-overview";
import { useContent } from "../lib/cms/use-content";
import "./event-detail.css";

export { EventDetailContent };

export default function EventDetailClient({
  id,
  initialRecord,
  localPreview = false,
  rulesOnly = false,
}: {
  id: number;
  initialRecord?: ContentRecord;
  localPreview?: boolean;
  rulesOnly?: boolean;
}) {
  const { lang } = useLanguage();
  const content = useContent();
  const [record, setRecord] = useState(initialRecord);
  const [loading, setLoading] = useState(localPreview);
  useEffect(() => {
    if (!localPreview) return;
    let active = true;
    readPreviewPublishedRecords()
      .then((records) => {
        if (active) setRecord(records.find((row) => row.kind === "events" && row.id === id));
      })
      .catch(() => {
        if (active) setRecord(undefined);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, localPreview]);
  return (
    <>
      <SiteHeader />
      {record ? (
        <EventDetailContent
          record={record}
          lang={lang}
          partners={content}
          contactUrl={String(
            content.find((row) => row.kind === "settings" && row.data.name === "Discord")?.data
              .url || "https://discord.gg/Xgzv2ChtQt",
          )}
          rulesOnly={rulesOnly}
        />
      ) : (
        <main className="event-detail-page event-detail-unavailable">
          <h1>
            {loading
              ? lang === "uk"
                ? "Завантаження…"
                : "Loading…"
              : lang === "uk"
                ? "Подію не знайдено"
                : "Event not found"}
          </h1>
          <Link className="text-btn" href="/#events">
            {lang === "uk" ? "До подій" : "Back to events"} ↗
          </Link>
        </main>
      )}
      <SiteFooter />
    </>
  );
}
