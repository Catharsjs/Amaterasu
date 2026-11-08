"use client";
import { useContent } from "./use-content";
import { useLanguage } from "../../use-language";
import { EventCard, PartnerCard, PantheonCard, TeamCard } from "./content-views";
import type { Member } from "./content-model";
export function ContentList({ kind }: { kind: string }) {
  const records = useContent().filter(
    (r) => r.kind === kind && (kind !== "sponsors" || r.data.partnerPage !== false),
  );
  const { lang } = useLanguage();
  if (!records.length) return null;
  return (
    <section className="section cms-public-list">
      <div className={kind === "pantheon" ? "content-pantheon-list" : "team-grid"}>
        {records.map((record) =>
          kind === "events" ? (
            <EventCard key={record.id} data={record.data} lang={lang} />
          ) : kind === "sponsors" ? (
            <PartnerCard key={record.id} data={record.data} lang={lang} />
          ) : kind === "pantheon" ? (
            <PantheonCard key={record.id} data={record.data} id={record.id} lang={lang} />
          ) : kind === "team" ? (
            <TeamCard
              key={record.id}
              member={record.data as Partial<Member>}
              href={`/team/${record.id}`}
              lang={lang}
            />
          ) : null,
        )}
      </div>
    </section>
  );
}
