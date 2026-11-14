"use client";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../site-chrome";
import { useLanguage } from "../../use-language";
import { AdminSidebar } from "../admin-sidebar";
import { EventRegistrationsAdmin } from "../event-registrations";
import type { EffectiveRole } from "../../lib/access";
export default function EventHistoryClient({
  role,
  preview = false,
}: {
  role: EffectiveRole;
  preview?: boolean;
}) {
  const { lang } = useLanguage();
  return (
    <>
      <SiteHeader />
      <main className="cms">
        <div className="cms-layout">
          <AdminSidebar section="events" role={role} />
          <section className="cms-workspace">
            <div className="cms-section-heading">
              <h1>{lang === "uk" ? "Історія участі" : "Participation history"}</h1>
            </div>
            <Link href="/admin/events">← {lang === "uk" ? "До подій" : "Back to events"}</Link>
            <EventRegistrationsAdmin preview={preview} />
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
