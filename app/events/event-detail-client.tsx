"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SiteFooter } from "../site-chrome";
import { useLanguage } from "../use-language";
import { readPreviewPublishedRecords } from "../admin/draft-session";
import type { ContentRecord } from "../lib/cms/config";
import { EventDetailContent } from "./event-overview";
import { useContent } from "../lib/cms/use-content";
import { useSiteData } from "../site-data";
import "./event-detail.css";

export { EventDetailContent };

export default function EventDetailClient({
  id,
  initialRecord,
  localPreview = false,
  rulesOnly = false,
  initialTab = "home",
}: {
  id: number;
  initialRecord?: ContentRecord;
  localPreview?: boolean;
  rulesOnly?: boolean;
  initialTab?: string;
}) {
  const { lang } = useLanguage();
  const content = useContent();
  const { session } = useSiteData();
  const previewRecord = localPreview
    ? content.find((row) => row.kind === "events" && row.id === id && row.visible)
    : undefined;
  const [record, setRecord] = useState(initialRecord ?? previewRecord);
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
      {record ? (
        <EventDetailContent
          record={record}
          lang={lang}
          partners={content}
          rulesOnly={rulesOnly}
          initialTab={initialTab}
          canEdit={Boolean(session.canManageEvents)}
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
          <Link className="text-btn" href="/events">
            {lang === "uk" ? "До подій" : "Back to events"} ↗
          </Link>
        </main>
      )}
      <SiteFooter />
    </>
  );
}
